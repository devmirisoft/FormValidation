"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/src/generated/prisma/client";
import { db } from "@/src/lib/db";
import { notify, sendEmails, type PendingEmail } from "@/src/lib/notify";
import { formatINR, gstCodeFor } from "@/src/modules/customers/options";
import { addDays, todayIst } from "@/src/modules/reports/dates";
import {
  ActionError,
  accountsSession,
  attempt,
  audit,
  customerUserIds,
  fail,
  fromZod,
  inTx,
  isInternal,
  issueProformaInTx,
  lockProject,
  refresh,
  scopedProject,
  ymdOf,
  type ActionResult,
  type Ctx,
  type Fail,
  type ScopedProject,
  type Tx,
} from "./access";
import { computeTotals, placeOfSupply, taxTypeFor } from "./gst";
import { nextDocumentNumber } from "./numbering";
import { decisionSchema, quotationSchema, reasonSchema, type QuotationLineInput } from "./schema";

const NOT_FOUND = "This quotation doesn't exist or isn't in your scope.";
const STAFF_ONLY = "Only Omsons staff can prepare quotations.";
const NO_SETTINGS = "An admin needs to fill in the company settings before quotations can be made.";

const href = (projectId: string, id: string) => `/projects/${projectId}/accounts/quotation/${id}`;
const label = (q: { number: string; version: number }) => `${q.number} v${q.version}`;
const day = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

/** Why this project can't be quoted yet, or null. */
function quoteBlocker(p: ScopedProject): string | null {
  if (p.stage === "LOCKED" || p.stage === "CANCELLED") return "This project is closed for changes.";
  if (!p.requestForm?.signedAt || p.requestForm.status === "CANCELLED") return "Quotations can be made once the request is signed.";
  return null;
}

/** Lines and totals, computed here from the inputs and the current settings: the browser's figures are never trusted. */
async function priced(project: ScopedProject, lines: QuotationLineInput[]) {
  const settings = await db.companySettings.findUnique({ where: { id: 1 } });
  if (!settings) throw new ActionError(NO_SETTINGS);
  const taxType = taxTypeFor(project.customer, settings.state);
  const t = computeTotals(lines, taxType, settings.gstRate);
  return {
    settings,
    fields: {
      placeOfSupply: placeOfSupply(project.customer, gstCodeFor(project.customer.state)),
      taxType,
      gstRate: settings.gstRate,
      subtotal: t.subtotal,
      discountTotal: t.discountTotal,
      taxableValue: t.taxableValue,
      cgst: t.cgst,
      sgst: t.sgst,
      igst: t.igst,
      roundOff: t.roundOff,
      total: t.total,
      amountInWords: t.amountInWords,
    },
    lines: lines.map((l, i) => ({
      sortOrder: i + 1,
      description: l.description,
      study: l.study,
      filterSize: l.filterSize,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      discountPct: l.discountPct,
      lineTotal: t.lines[i].lineTotal,
    })),
  };
}

/** Outstanding + this quotation over the credit limit → a warning (never a block). Advance customers have no credit. */
async function creditWarning(project: ScopedProject, total: Prisma.Decimal): Promise<string | undefined> {
  const { paymentTerms, creditLimit, id } = project.customer;
  if (paymentTerms !== "CREDIT" || !creditLimit) return undefined;
  const sums = await db.ledgerEntry.aggregate({ where: { customerId: id }, _sum: { debit: true, credit: true } });
  const outstanding = new Prisma.Decimal(sums._sum.debit ?? 0).minus(sums._sum.credit ?? 0);
  if (outstanding.plus(total).lte(creditLimit)) return undefined;
  return `Outstanding ${formatINR(outstanding.toString())} plus this quotation ${formatINR(total.toString())} is over the ${formatINR(creditLimit.toString())} credit limit.`;
}

/** DRAFT → SENT; the first quotation sent moves the project to Quoted. Returns the customer's notices. */
async function sendInTx(tx: Tx, ctx: Ctx, quotationId: string, project: ScopedProject, stage: string): Promise<PendingEmail[]> {
  const q = await tx.quotation.findUniqueOrThrow({ where: { id: quotationId }, select: { status: true, number: true, version: true, total: true, validUntil: true } });
  if (q.status !== "DRAFT") throw new ActionError("Only a draft can be sent.");
  if (ymdOf(q.validUntil) < todayIst()) throw new ActionError("The validity date has passed. Edit the draft and choose a later date.");
  const { count } = await tx.quotation.updateMany({ where: { id: quotationId, status: "DRAFT" }, data: { status: "SENT", sentAt: new Date() } });
  if (count !== 1) throw new ActionError("This quotation changed. Reload the page and try again.");
  await audit(tx, ctx, "QUOTATION_SENT", "Quotation", quotationId, { projectId: project.id, before: { status: "DRAFT" }, after: { status: "SENT" } });
  if (stage === "REQUEST") {
    await tx.project.update({ where: { id: project.id }, data: { stage: "QUOTED" } });
    await audit(tx, ctx, "PROJECT_STAGE_CHANGED", "Project", project.id, { before: { stage }, after: { stage: "QUOTED" }, cause: label(q) });
  }
  return notify(tx, await customerUserIds(tx, project.customer.id), {
    title: `Quotation ${label(q)} is ready for your review`,
    body: `${project.number}${project.testProductName ? ` · ${project.testProductName}` : ""} · ${formatINR(q.total.toString())}`,
    href: href(project.id, quotationId),
  });
}

/** Create or update a draft, optionally sending it. Totals are recomputed on the server. */
export async function saveQuotation(raw: unknown, send: boolean): Promise<{ ok: true; id: string; message: string; warning?: string } | Fail> {
  const { user, ctx } = await accountsSession("edit");
  if (!isInternal(user)) return fail(STAFF_ONLY);
  const input = quotationSchema.safeParse(raw);
  if (!input.success) return fromZod(input.error);
  const q = input.data;
  const project = await scopedProject(user, q.projectId);
  if (!project) return fail("This project doesn't exist or isn't in your scope.");
  const blocked = quoteBlocker(project);
  if (blocked) return fail(blocked);
  if (q.validUntil < todayIst()) return { ok: false, fieldErrors: { validUntil: "Choose today or a later date." } };

  let emails: PendingEmail[] = [];
  const result = await attempt(async () => {
    const p = await priced(project, q.lines);
    const doc = { ...p.fields, validUntil: day(q.validUntil), terms: q.terms, internalNote: q.internalNote };
    const id = await inTx(async (tx) => {
      const { stage } = await lockProject(tx, project.id);
      let id: string;
      if (q.quotationId) {
        const existing = await tx.quotation.findFirst({ where: { id: q.quotationId, projectId: project.id }, select: { id: true, status: true } });
        if (!existing) throw new ActionError(NOT_FOUND);
        if (existing.status !== "DRAFT") throw new ActionError("This quotation was already sent, so it can't be edited. Revise it instead.");
        // Only a draft's lines are ever replaced; a sent quotation is fixed and revised into a new version.
        await tx.quotationLine.deleteMany({ where: { quotationId: existing.id } });
        await tx.quotation.update({ where: { id: existing.id }, data: { ...doc, lines: { create: p.lines } } });
        await audit(tx, ctx, "QUOTATION_DRAFT_SAVED", "Quotation", existing.id, { projectId: project.id, total: p.fields.total.toString() });
        id = existing.id;
      } else {
        const open = await tx.quotation.findFirst({ where: { projectId: project.id, status: { notIn: ["CANCELLED", "SUPERSEDED"] } }, select: { status: true } });
        if (open) throw new ActionError(open.status === "DRAFT" ? "A draft quotation already exists for this project. Open it to continue." : "This project already has a quotation. Revise it instead.");
        const number = await nextDocumentNumber(tx, "QT");
        const created = await tx.quotation.create({
          data: { ...doc, number, version: 1, projectId: project.id, customerId: project.customer.id, createdById: user.id, lines: { create: p.lines } },
        });
        await audit(tx, ctx, "QUOTATION_CREATED", "Quotation", created.id, {
          projectId: project.id, before: null, after: { status: "DRAFT", number, version: 1, total: p.fields.total.toString() },
        });
        id = created.id;
      }
      if (send) emails = await sendInTx(tx, ctx, id, project, stage);
      return id;
    });
    return { ok: true as const, id, total: p.fields.total };
  });
  if (!result.ok) return result;
  await sendEmails(emails);
  refresh(project.id);
  const warning = send ? await creditWarning(project, result.total) : undefined;
  return { ok: true, id: result.id, message: send ? "Quotation sent to the customer." : "Draft saved.", warning };
}

/** A quotation `user` may act on, with its project, or null. Customers never see drafts. */
async function scopedQuotation(user: Awaited<ReturnType<typeof accountsSession>>["user"], quotationId: string) {
  const q = await db.quotation.findFirst({
    where: { id: quotationId, ...(isInternal(user) ? {} : { sentAt: { not: null } }) },
    select: { id: true, projectId: true, status: true, number: true, version: true, validUntil: true, total: true, createdById: true },
  });
  const project = q && (await scopedProject(user, q.projectId));
  return q && project ? { q, project } : null;
}

const idInput = z.object({ quotationId: z.string().min(1).max(64) });

export async function sendQuotation(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("edit");
  if (!isInternal(user)) return fail(STAFF_ONLY);
  const input = idInput.safeParse(raw);
  const found = input.success ? await scopedQuotation(user, input.data.quotationId) : null;
  if (!found) return fail(NOT_FOUND);
  const blocked = quoteBlocker(found.project);
  if (blocked) return fail(blocked);
  let emails: PendingEmail[] = [];
  const result = await attempt(() =>
    inTx(async (tx) => {
      const { stage } = await lockProject(tx, found.project.id);
      emails = await sendInTx(tx, ctx, found.q.id, found.project, stage);
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  await sendEmails(emails);
  refresh(found.project.id);
  const warning = await creditWarning(found.project, found.q.total);
  return { ok: true, message: warning ? `Quotation sent. Note: ${warning}` : "Quotation sent to the customer." };
}

/** Sent, rejected or revision requested → a new draft version with the same number; the old one is superseded. */
export async function reviseQuotation(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("edit");
  if (!isInternal(user)) return fail(STAFF_ONLY);
  const input = idInput.safeParse(raw);
  const found = input.success ? await scopedQuotation(user, input.data.quotationId) : null;
  if (!found) return fail(NOT_FOUND);
  const { q, project } = found;
  if (!["SENT", "REJECTED", "REVISION_REQUESTED"].includes(q.status)) return fail("Only a sent, rejected or revision-requested quotation can be revised.");
  const blocked = quoteBlocker(project);
  if (blocked) return fail(blocked);

  const result = await attempt(async () => {
    const old = await db.quotation.findUniqueOrThrow({ where: { id: q.id }, include: { lines: { orderBy: { sortOrder: "asc" } } } });
    const lines = old.lines.map((l) => ({
      description: l.description, study: l.study, filterSize: l.filterSize,
      quantity: l.quantity.toString(), unitPrice: l.unitPrice.toString(), discountPct: l.discountPct?.toString() ?? null,
    }));
    const p = await priced(project, lines);
    const validUntil = addDays(todayIst(), p.settings.quotationValidityDays);
    const id = await inTx(async (tx) => {
      await lockProject(tx, project.id);
      const { count } = await tx.quotation.updateMany({
        where: { id: q.id, status: { in: ["SENT", "REJECTED", "REVISION_REQUESTED"] } },
        data: { status: "SUPERSEDED" },
      });
      if (count !== 1) throw new ActionError("This quotation changed. Reload the page and try again.");
      await audit(tx, ctx, "QUOTATION_SUPERSEDED", "Quotation", q.id, { projectId: project.id, before: { status: q.status }, after: { status: "SUPERSEDED" } });
      const next = await tx.quotation.create({
        data: {
          ...p.fields, number: q.number, version: q.version + 1, projectId: project.id, customerId: project.customer.id,
          validUntil: day(validUntil), terms: old.terms, internalNote: old.internalNote, createdById: user.id, lines: { create: p.lines },
        },
      });
      await audit(tx, ctx, "QUOTATION_REVISED", "Quotation", next.id, {
        projectId: project.id, before: null, after: { status: "DRAFT", number: q.number, version: next.version }, from: q.id,
      });
      return next.id;
    });
    return { ok: true as const, id };
  });
  if (!result.ok) return result;
  refresh(project.id);
  redirect(`${href(project.id, result.id)}/edit`);
}

/** Withdraw a quotation that isn't accepted. Nothing is deleted: it stays viewable, marked cancelled. */
export async function cancelQuotation(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("edit");
  if (!isInternal(user)) return fail(STAFF_ONLY);
  const input = idInput.extend({ reason: reasonSchema }).safeParse(raw);
  if (!input.success) return fromZod(input.error);
  const found = await scopedQuotation(user, input.data.quotationId);
  if (!found) return fail(NOT_FOUND);
  const { q, project } = found;
  const cancellable = ["DRAFT", "SENT", "REJECTED", "REVISION_REQUESTED"] as const;
  if (!(cancellable as readonly string[]).includes(q.status)) return fail("An accepted, superseded or cancelled quotation can't be cancelled.");

  let emails: PendingEmail[] = [];
  const result = await attempt(() =>
    inTx(async (tx) => {
      await lockProject(tx, project.id);
      const { count } = await tx.quotation.updateMany({
        where: { id: q.id, status: { in: [...cancellable] } },
        data: { status: "CANCELLED", cancelledReason: input.data.reason },
      });
      if (count !== 1) throw new ActionError("This quotation changed. Reload the page and try again.");
      await audit(tx, ctx, "QUOTATION_CANCELLED", "Quotation", q.id, {
        projectId: project.id, before: { status: q.status }, after: { status: "CANCELLED" }, reason: input.data.reason,
      });
      if (q.status !== "DRAFT") {
        emails = await notify(tx, await customerUserIds(tx, project.customer.id), {
          title: `Quotation ${label(q)} was withdrawn`,
          body: input.data.reason,
          href: href(project.id, q.id),
        });
      }
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  await sendEmails(emails);
  refresh(project.id);
  return { ok: true, message: "Quotation cancelled." };
}

/** The customer's answer: accept (issues the proforma), reject, or ask for a revision (comment required for both). */
export async function decideQuotation(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("edit");
  if (user.role !== "CUSTOMER") return fail("Only the customer can accept or reject a quotation.");
  const input = decisionSchema.safeParse(raw);
  if (!input.success) return fromZod(input.error);
  const { quotationId, decision, comment } = input.data;
  const found = await scopedQuotation(user, quotationId);
  if (!found) return fail(NOT_FOUND);
  const { q, project } = found;
  if (q.status !== "SENT") return fail("This quotation is no longer waiting for your decision.");
  if (decision === "ACCEPT" && ymdOf(q.validUntil) < todayIst()) {
    return fail("This quotation has expired. Ask for a revision to get an updated one.");
  }
  const status = decision === "ACCEPT" ? "ACCEPTED" : decision === "REJECT" ? "REJECTED" : "REVISION_REQUESTED";

  let emails: PendingEmail[] = [];
  const result = await attempt(() =>
    inTx(async (tx) => {
      await lockProject(tx, project.id);
      const { count } = await tx.quotation.updateMany({
        where: { id: q.id, status: "SENT" },
        data: { status, customerComment: comment, decidedAt: new Date(), decidedById: user.id },
      });
      if (count !== 1) throw new ActionError("This quotation is no longer waiting for your decision.");
      await audit(tx, ctx, `QUOTATION_${status}`, "Quotation", q.id, {
        projectId: project.id, before: { status: "SENT" }, after: { status }, comment,
      });
      const pi = decision === "ACCEPT" ? await issueProformaInTx(tx, ctx, q.id) : null;
      const verb = { ACCEPT: "accepted", REJECT: "rejected", REVISION: "needs a revision" }[decision];
      emails = await notify(tx, [project.customer.assignedStaffId, q.createdById], {
        title: `${project.customer.name}: quotation ${label(q)} ${verb}`,
        body: pi ? `Proforma invoice ${pi.number} was issued.` : comment,
        href: href(project.id, q.id),
      });
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  await sendEmails(emails);
  refresh(project.id);
  return {
    ok: true,
    message: { ACCEPT: "Quotation accepted. Your proforma invoice is ready.", REJECT: "Quotation rejected. Omsons has been told why.", REVISION: "Revision requested. Omsons will send an updated quotation." }[decision],
  };
}

"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { Prisma } from "@/src/generated/prisma/client";
import type { AgreementStatus, UniversalAgreementStatus } from "@/src/generated/prisma/enums";
import { log, requestContext } from "@/src/lib/audit";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { notify } from "@/src/lib/notify";
import { can } from "@/src/lib/permissions";
import {
  contentIntact,
  currentTurn,
  parseSignatureImage,
  proves,
  recordSignatureFile,
  sha256,
  storeSignatureImage,
} from "@/src/lib/signatures";
import type { ActionResult } from "@/src/modules/customers/actions";
import { inTx } from "@/src/modules/request-form/signing";
import { renderAgreementHtml, sanitizeAgreementHtml, unknownFields, type MergeValues } from "./html";
import {
  defaultSignatories,
  draftFromUniversal,
  getAgreementCustomer,
  getCurrentAgreement,
  getMergeValues,
  isAgreementAdmin,
  nextAgreementNumber,
  readDraftSignatories,
  toDraftSignatories,
  universalOmsonsSigner,
} from "./queries";
import { UNIVERSAL_FIELDS, UNIVERSAL_STARTER, universalDraftSchema } from "./universal";
import {
  SUPERSEDED_REASON,
  changeRequestSchema,
  createSchema,
  draftSchema,
  reasonSchema,
  signSchema,
  starterBody,
  type DraftSignatory,
} from "./schema";

type SessionUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
type Tx = Prisma.TransactionClient;
type Ctx = { userId: string; ip: string | null; userAgent: string | null };
type Draft = z.output<typeof draftSchema>;

/** Thrown inside a transaction to roll it back and show the message. */
class ActionError extends Error {}
/** The frozen text no longer matches its hash: refuse and alert the admins. */
class IntegrityError extends Error {}

const NOT_FOUND = "This agreement doesn't exist or isn't available to you.";
const STALE = "This agreement changed since you opened it. Reload the page to see its current state.";
const fail = (error: string): ActionResult => ({ ok: false, error });

function fromZod(error: z.ZodError): ActionResult {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) fieldErrors[issue.path.join(".")] ??= issue.message;
  return { ok: false, error: error.issues[0]?.message ?? "Check the form and try again.", fieldErrors };
}

/** Reject has one field; show the message under it. */
function reasonError(error: z.ZodError): ActionResult {
  const message = error.issues[0]?.message ?? "Enter a reason.";
  return { ok: false, error: message, fieldErrors: { reason: message } };
}

async function attempt(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ActionError) return fail(e.message);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fail(STALE);
    throw e;
  }
}

async function session(): Promise<{ user: SessionUser; ctx: Ctx }> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in"); // the proxy normally stops this first
  return { user, ctx: { userId: user.id, ...requestContext(await headers()) } };
}

function audit(tx: Tx, ctx: Ctx, action: string, agreementId: string, meta: Prisma.InputJsonObject = {}) {
  return tx.auditLog.create({
    data: { userId: ctx.userId, action, entity: "Agreement", entityId: agreementId, meta, ip: ctx.ip, userAgent: ctx.userAgent },
  });
}

const href = (customerId: string, id: string) => `/customers/${customerId}/agreements/${id}`;
const refresh = (customerId: string) => {
  revalidatePath(`/customers/${customerId}`, "layout");
  revalidatePath("/dashboard");
};

/** Row lock until the transaction ends, so send, sign, replace and approve never interleave. Returns the status. */
async function lockAgreement(tx: Tx, id: string): Promise<AgreementStatus | null> {
  const [row] = await tx.$queryRaw<{ status: AgreementStatus }[]>`SELECT status FROM "Agreement" WHERE id = ${id} FOR UPDATE`;
  return row?.status ?? null;
}

/** The agreement if `user` can see it (permission + customer scope; customers only once sent), else null. */
async function findAgreement(user: SessionUser, id: string) {
  const a = await db.agreement.findUnique({
    where: { id },
    include: { customer: { select: { name: true, assignedStaffId: true, status: true } }, nextVersion: { select: { version: true } } },
  });
  if (!a || !(await getAgreementCustomer(user, a.customerId))) return null;
  if (user.role === "CUSTOMER" && !a.sentAt) return null;
  return a;
}
type Found = NonNullable<Awaited<ReturnType<typeof findAgreement>>>;

const label = (a: { number: string; version: number; title: string }) => `${a.number} v${a.version} · ${a.title}`;
const adminIds = async () => (await db.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } })).map((u) => u.id);

// ─── Create and edit (ADMIN) ─────────────────────────────────────────────────

/** Starts the customer's one agreement. Later changes are new versions of it, never a second agreement. */
export async function createAgreement(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (!isAgreementAdmin(user)) return fail(NOT_FOUND);
  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  const { customerId } = d;
  const customer = await getAgreementCustomer(user, customerId);
  if (!customer) return fail(NOT_FOUND);
  if (customer.status !== "ACTIVE") return fail("Reactivate this customer before creating an agreement.");
  const signatories = d.type === "PERSONALISED" ? await defaultSignatories(customerId, user.id) : [];
  let id = null as string | null; // set inside the transaction callback
  const result = await attempt(async () => {
    id = await inTx(async (tx) => {
      // Row lock on the customer: two admins starting at once can't both pass the check below.
      await tx.$queryRaw`SELECT id FROM "Customer" WHERE id = ${customerId} FOR UPDATE`;
      const existing = await getCurrentAgreement(tx, customerId);
      if (existing) throw new ActionError(`This customer already has an agreement (${existing.number}). Reload the page to open it.`);
      if (d.type === "UNIVERSAL") {
        const draftId = await draftFromUniversal(tx, ctx, customerId);
        if (!draftId) throw new ActionError("No universal agreement is published yet. Publish it first, or start a personalised agreement.");
        return draftId;
      }
      const { title } = d;
      const number = await nextAgreementNumber(tx);
      const a = await tx.agreement.create({
        data: { number, customerId, title, bodyHtml: sanitizeAgreementHtml(starterBody(title)).html, draftSignatories: signatories, createdById: user.id },
        select: { id: true },
      });
      await audit(tx, ctx, "AGREEMENT_CREATED", a.id, { number, version: 1, title, customerId });
      return a.id;
    });
    refresh(customerId);
    return { ok: true };
  });
  if (id) redirect(`${href(customerId, id)}/edit`);
  return result;
}

/** Saves a draft inside the caller's transaction. Audits before/after only when something changed. */
async function writeDraft(tx: Tx, ctx: Ctx, d: Draft) {
  if ((await lockAgreement(tx, d.agreementId)) !== "DRAFT") throw new ActionError("This agreement is no longer a draft, so it can't be edited. Reload to see it.");
  const before = await tx.agreement.findUniqueOrThrow({
    where: { id: d.agreementId },
    select: { title: true, bodyHtml: true, draftSignatories: true },
  });
  const after = { title: d.title, bodyHtml: sanitizeAgreementHtml(d.source).html, draftSignatories: d.signatories };
  const beforeSigs = readDraftSignatories(before.draftSignatories);
  const changed =
    before.title !== after.title || before.bodyHtml !== after.bodyHtml ||
    JSON.stringify(beforeSigs) !== JSON.stringify(after.draftSignatories);
  if (changed) {
    await tx.agreement.update({ where: { id: d.agreementId }, data: after });
    await audit(tx, ctx, "AGREEMENT_DRAFT_SAVED", d.agreementId, {
      before: { ...before, draftSignatories: beforeSigs },
      after,
    } as Prisma.InputJsonObject);
  }
  return { changed, bodyHtml: after.bodyHtml };
}

export async function saveAgreementDraft(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (!isAgreementAdmin(user)) return fail(NOT_FOUND);
  const parsed = draftSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const a = await findAgreement(user, parsed.data.agreementId);
  if (!a) return fail(NOT_FOUND);
  return attempt(async () => {
    const { changed } = await inTx((tx) => writeDraft(tx, ctx, parsed.data));
    if (changed) refresh(a.customerId);
    return { ok: true, message: changed ? "Draft saved." : "No changes to save." };
  });
}

/** Everything that blocks sending, in the words shown to the admin. */
async function sendProblems(a: Found, d: Draft): Promise<string[]> {
  const problems: string[] = [];
  const body = sanitizeAgreementHtml(d.source).html;
  if (!body.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim()) problems.push("Write the agreement text.");
  const unknown = unknownFields(body);
  if (unknown.length) problems.push(`Replace the unknown ${unknown.length === 1 ? "field" : "fields"} ${unknown.map((k) => `{{${k}}}`).join(", ")}.`);
  const s = d.signatories;
  if (!s.some((x) => x.party === "CUSTOMER")) problems.push("Add a customer signatory.");
  if (!s.some((x) => x.party === "OMSONS")) problems.push("Add an Omsons signatory.");
  if (s.some((x) => !x.name)) problems.push("Enter a name for every signatory.");
  if (s.some((x) => !x.userId)) problems.push("Choose who signs each block. Customer signers need portal access.");
  const ids = s.flatMap((x) => (x.userId ? [x.userId] : []));
  if (new Set(ids).size !== ids.length) problems.push("Each person can sign only once.");
  const users = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, role: true, status: true, customerId: true, name: true } });
  for (const x of s) {
    const u = users.find((y) => y.id === x.userId);
    if (!x.userId) continue;
    const fits = x.party === "OMSONS" ? u?.role === "ADMIN" : u?.role === "CUSTOMER" && u.customerId === a.customerId;
    if (!u || !fits) problems.push(`${x.name || "A signatory"} can't sign for ${x.party === "OMSONS" ? "Omsons" : "this customer"}. Choose another signer.`);
    else if (u.status !== "ACTIVE") problems.push(`${u.name}'s login isn't active yet. They must accept their invite before you send.`);
  }
  return problems;
}

export async function sendAgreement(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (!isAgreementAdmin(user)) return fail(NOT_FOUND);
  const parsed = draftSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  const a = await findAgreement(user, d.agreementId);
  if (!a) return fail(NOT_FOUND);
  if (a.status !== "DRAFT") return fail(STALE);
  if (a.customer.status !== "ACTIVE") return fail("Reactivate this customer before sending.");
  const problems = await sendProblems(a, d);
  if (problems.length) return fail(`Can't send yet. ${problems.join(" ")}`);
  const sentAt = new Date();
  const values = await getMergeValues(a.customerId, { number: a.number, version: a.version, sentAt });

  return attempt(async () => {
    await inTx(async (tx) => {
      const { bodyHtml } = await writeDraft(tx, ctx, d);
      const renderedHtml = renderAgreementHtml(bodyHtml, values, "final").html;
      const contentHash = sha256(renderedHtml);
      await tx.agreement.update({ where: { id: a.id }, data: { status: "AWAITING_SIGNATURES", renderedHtml, contentHash, sentAt } });
      await tx.agreementSignatory.createMany({
        data: d.signatories.map((s, i) => ({
          agreementId: a.id, party: s.party, order: i + 1, name: s.name, designation: s.designation, contactId: s.contactId, userId: s.userId!,
        })),
      });
      await audit(tx, ctx, "AGREEMENT_SENT", a.id, { contentHash, signatories: d.signatories.map((s) => ({ party: s.party, name: s.name })) });
      const title = label({ ...a, title: d.title });
      await notify(tx, d.signatories.map((s) => s.userId), { title: `Agreement sent for signature: ${title}`, href: href(a.customerId, a.id) });
      await notify(tx, [a.customer.assignedStaffId], { title: `Agreement sent to ${a.customer.name}: ${title}`, href: href(a.customerId, a.id) });
    });
    refresh(a.customerId);
    return { ok: true, message: "Sent for signature. The text is now locked." };
  });
}

// ─── Signing (signatories) ───────────────────────────────────────────────────

/** Refuse-and-alert path when the frozen text was changed behind the app's back. */
async function integrityAlert(a: Found, ctx: Ctx) {
  await log({ ...ctx, action: "AGREEMENT_INTEGRITY_FAILED", entity: "Agreement", entityId: a.id, meta: { contentHash: a.contentHash } });
  await notify(db, await adminIds(), {
    title: `Signing blocked: ${label(a)} was changed after it was sent`,
    body: "Its text no longer matches what was sent. Create a new version and send that.",
    href: href(a.customerId, a.id),
  });
  return fail("This agreement can't be signed because its text changed after it was sent. Omsons has been alerted.");
}

export async function signAgreement(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (!can(user, "agreement", "edit")) return fail(NOT_FOUND);
  const parsed = signSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const { agreementId, signatoryId, method, image } = parsed.data;
  const a = await findAgreement(user, agreementId);
  if (!a) return fail(NOT_FOUND);
  const signatory = await db.agreementSignatory.findFirst({ where: { id: signatoryId, agreementId } });
  if (!signatory || !proves({ kind: "SESSION", userId: user.id }, signatory)) return fail("You aren't the signer of this block.");
  if (a.status !== "AWAITING_SIGNATURES") return fail(STALE);
  if (!contentIntact(a.renderedHtml, a.contentHash)) return integrityAlert(a, ctx);
  const img = parseSignatureImage(image);
  if (!img.ok) return fail(img.error);
  // ponytail: a rollback below leaves an orphan image in storage; sweep unreferenced keys if it matters.
  const key = await storeSignatureImage(img.bytes);

  try {
    return await attempt(async () => {
      const completed = await inTx(async (tx) => {
        if ((await lockAgreement(tx, a.id)) !== "AWAITING_SIGNATURES") throw new ActionError(STALE);
        const fresh = await tx.agreement.findUniqueOrThrow({ where: { id: a.id }, select: { renderedHtml: true, contentHash: true } });
        if (!contentIntact(fresh.renderedHtml, fresh.contentHash)) throw new IntegrityError();
        const rows = await tx.agreementSignatory.findMany({ where: { agreementId: a.id } });
        const turn = currentTurn(rows);
        if (signatory.signedAt || rows.find((r) => r.id === signatoryId)?.signedAt) throw new ActionError("You've already signed this agreement.");
        if (turn?.id !== signatoryId) throw new ActionError("It isn't your turn to sign yet. You'll be notified when it is.");

        const file = await recordSignatureFile(tx, key, img.bytes.byteLength, user.id, method);
        const signedAt = new Date();
        await tx.agreementSignatory.update({
          where: { id: signatoryId },
          data: { method, signatureFileId: file.id, signedAt, signedIp: ctx.ip, signedUserAgent: ctx.userAgent },
        });
        await audit(tx, ctx, "AGREEMENT_SIGNED", a.id, { signatoryId, party: turn.party, name: turn.name, method, contentHash: fresh.contentHash });

        const link = href(a.customerId, a.id);
        const next = currentTurn(rows.map((r) => (r.id === signatoryId ? { ...r, signedAt } : r)));
        if (turn.party === "CUSTOMER") {
          await notify(tx, [a.customer.assignedStaffId], { title: `${turn.name} (${a.customer.name}) signed ${label(a)}`, href: link });
        }
        if (next) {
          await notify(tx, [next.userId], { title: `Your turn to sign: ${label(a)}`, href: link });
          return false;
        }
        await tx.agreement.update({ where: { id: a.id }, data: { status: "SIGNED", completedAt: signedAt } });
        await audit(tx, ctx, "AGREEMENT_COMPLETED", a.id);
        await notify(tx, [a.customer.assignedStaffId, ...rows.map((r) => r.userId)], { title: `Agreement signed by everyone: ${label(a)}`, href: link });
        return true;
      });
      refresh(a.customerId);
      return { ok: true, message: completed ? "Signed. Everyone has signed, so the agreement is complete." : "Signed. The next signer has been notified." };
    });
  } catch (e) {
    if (e instanceof IntegrityError) return integrityAlert(a, ctx);
    throw e;
  }
}

// ─── Change requests (CUSTOMER → ADMIN) ──────────────────────────────────────

export async function requestAgreementChange(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (user.role !== "CUSTOMER" || !can(user, "agreement", "create")) return fail("Only customers request changes. Edit the draft instead.");
  const parsed = changeRequestSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const { agreementId, comment, quotedText } = parsed.data;
  const a = await findAgreement(user, agreementId);
  if (!a) return fail(NOT_FOUND);
  return attempt(async () => {
    await inTx(async (tx) => {
      if ((await lockAgreement(tx, a.id)) !== "AWAITING_SIGNATURES") throw new ActionError("Changes can only be requested while the agreement is waiting for signatures.");
      const signed = await tx.agreementSignatory.count({ where: { agreementId: a.id, userId: user.id, signedAt: { not: null } } });
      if (signed) throw new ActionError("You've already signed this agreement, so you can't request changes to it.");
      const cr = await tx.agreementChangeRequest.create({ data: { agreementId: a.id, requestedById: user.id, comment, quotedText }, select: { id: true } });
      await audit(tx, ctx, "AGREEMENT_CHANGE_REQUESTED", a.id, { changeRequestId: cr.id, comment, quotedText });
      await notify(tx, [a.customer.assignedStaffId, ...(await adminIds())], {
        title: `${a.customer.name} requested changes to ${label(a)}`,
        body: comment.slice(0, 200),
        href: `${href(a.customerId, a.id)}/change-requests`,
      });
    });
    refresh(a.customerId);
    return { ok: true, message: "Change request sent. Omsons will review it and let you know." };
  });
}

async function findChangeRequest(user: SessionUser, id: string) {
  if (!isAgreementAdmin(user) || !can(user, "agreement", "approve")) return null;
  const cr = await db.agreementChangeRequest.findUnique({ where: { id }, select: { id: true, agreementId: true, requestedById: true } });
  const a = cr && (await findAgreement(user, cr.agreementId));
  return cr && a ? { cr, a } : null;
}

/** Rejects the other pending requests on an agreement that was just replaced. */
async function closeOpenRequests(tx: Tx, ctx: Ctx, a: Found, note: string) {
  const open = await tx.agreementChangeRequest.findMany({ where: { agreementId: a.id, status: "PENDING" }, select: { id: true, requestedById: true } });
  if (!open.length) return;
  await tx.agreementChangeRequest.updateMany({
    where: { id: { in: open.map((o) => o.id) } },
    data: { status: "REJECTED", reviewNote: note, reviewedById: ctx.userId, reviewedAt: new Date() },
  });
  await notify(tx, open.map((o) => o.requestedById), { title: `Change request closed: ${label(a)}`, body: note, href: `${href(a.customerId, a.id)}/change-requests` });
}

/** New DRAFT version copying body + signatories; `from` must be locked by the caller. */
async function createVersion(tx: Tx, ctx: Ctx, from: Found) {
  const rows = await tx.agreementSignatory.findMany({ where: { agreementId: from.id }, orderBy: { order: "asc" } });
  const signatories: DraftSignatory[] = rows.length ? toDraftSignatories(rows) : readDraftSignatories(from.draftSignatories);
  const { _max } = await tx.agreement.aggregate({ where: { number: from.number }, _max: { version: true } });
  const version = (_max.version ?? from.version) + 1;
  const next = await tx.agreement.create({
    data: {
      number: from.number, version, previousVersionId: from.id, customerId: from.customerId, title: from.title,
      bodyHtml: from.bodyHtml, draftSignatories: signatories, createdById: ctx.userId,
    },
    select: { id: true },
  });
  await audit(tx, ctx, "AGREEMENT_VERSION_CREATED", next.id, { number: from.number, version, previousVersionId: from.id });
  return { id: next.id, version };
}

export async function approveChangeRequest(id: string): Promise<ActionResult> {
  const { user, ctx } = await session();
  const found = await findChangeRequest(user, id);
  if (!found) return fail(NOT_FOUND);
  const { cr, a } = found;
  let nextId = null as string | null; // set inside the transaction callback
  const result = await attempt(async () => {
    const next = await inTx(async (tx) => {
      if ((await lockAgreement(tx, a.id)) !== "AWAITING_SIGNATURES") throw new ActionError("This agreement is already signed or replaced, so the request can only be rejected.");
      const claimed = await tx.agreementChangeRequest.updateMany({ where: { id: cr.id, status: "PENDING" }, data: { status: "APPROVED" } });
      if (!claimed.count) throw new ActionError("This request was already reviewed.");
      const next = await createVersion(tx, ctx, a);
      const now = new Date();
      await tx.agreement.update({ where: { id: a.id }, data: { status: "VOID", voidReason: SUPERSEDED_REASON, voidedById: user.id, voidedAt: now } });
      await tx.agreementChangeRequest.update({ where: { id: cr.id }, data: { reviewedById: user.id, reviewedAt: now, resultingAgreementId: next.id } });
      await audit(tx, ctx, "AGREEMENT_CHANGE_APPROVED", a.id, { changeRequestId: cr.id, newVersionId: next.id, newVersion: next.version });
      await audit(tx, ctx, "AGREEMENT_VOIDED", a.id, { reason: SUPERSEDED_REASON });
      await closeOpenRequests(tx, ctx, a, "Another change request was approved, so this version was replaced.");
      await notify(tx, [cr.requestedById, a.customer.assignedStaffId], {
        title: `Change request approved: ${label(a)}`,
        body: `Omsons is preparing version ${next.version}. You'll be asked to sign it once it's ready.`,
        href: `${href(a.customerId, a.id)}/change-requests`,
      });
      return next;
    });
    refresh(a.customerId);
    nextId = next.id;
    return { ok: true, message: `Approved. Version ${next.version} is ready to edit.` };
  });
  if (nextId) redirect(`${href(a.customerId, nextId)}/edit`);
  return result;
}

export async function rejectChangeRequest(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  const parsed = reasonSchema.safeParse(raw);
  if (!parsed.success) return reasonError(parsed.error);
  const found = await findChangeRequest(user, parsed.data.id);
  if (!found) return fail(NOT_FOUND);
  const { cr, a } = found;
  return attempt(async () => {
    await inTx(async (tx) => {
      const note = parsed.data.reason;
      const done = await tx.agreementChangeRequest.updateMany({
        where: { id: cr.id, status: "PENDING" },
        data: { status: "REJECTED", reviewNote: note, reviewedById: user.id, reviewedAt: new Date() },
      });
      if (!done.count) throw new ActionError("This request was already reviewed.");
      await audit(tx, ctx, "AGREEMENT_CHANGE_REJECTED", a.id, { changeRequestId: cr.id, note });
      await notify(tx, [cr.requestedById, a.customer.assignedStaffId], { title: `Change request rejected: ${label(a)}`, body: note, href: `${href(a.customerId, a.id)}/change-requests` });
    });
    refresh(a.customerId);
    return { ok: true, message: "Request rejected. The customer has been notified." };
  });
}

// ─── New version (ADMIN) ─────────────────────────────────────────────────────

/**
 * A new DRAFT of a signed or sent agreement. A signed version stays in force as signed; one still waiting for
 * signatures is replaced and can't be signed any more. Agreements are mandatory, so nothing is ever just cancelled:
 * status VOID only marks a version that was replaced.
 */
export async function createNewVersion(agreementId: string): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (!isAgreementAdmin(user)) return fail(NOT_FOUND);
  const a = await findAgreement(user, agreementId);
  if (!a) return fail(NOT_FOUND);
  if (a.nextVersion) return fail(`Version ${a.nextVersion.version} already replaces this one. Open it instead.`);
  let nextId = null as string | null; // set inside the transaction callback
  const result = await attempt(async () => {
    const next = await inTx(async (tx) => {
      const status = await lockAgreement(tx, a.id);
      if (status === "DRAFT") throw new ActionError("This agreement is still a draft. Edit it instead.");
      const next = await createVersion(tx, ctx, a);
      if (status === "AWAITING_SIGNATURES") {
        const reason = `Replaced by version ${next.version}`;
        await tx.agreement.update({ where: { id: a.id }, data: { status: "VOID", voidReason: reason, voidedById: user.id, voidedAt: new Date() } });
        await audit(tx, ctx, "AGREEMENT_VOIDED", a.id, { reason });
        await closeOpenRequests(tx, ctx, a, `Omsons is preparing version ${next.version}.`);
        const signers = await tx.agreementSignatory.findMany({ where: { agreementId: a.id }, select: { userId: true } });
        await notify(tx, [a.customer.assignedStaffId, ...signers.map((s) => s.userId)], {
          title: `Agreement being replaced: ${label(a)}`,
          body: `Omsons is preparing version ${next.version}. You'll be asked to sign it once it's sent.`,
          href: href(a.customerId, a.id),
        });
      }
      return next;
    });
    refresh(a.customerId);
    nextId = next.id;
    return { ok: true, message: `Version ${next.version} created.` };
  });
  if (nextId) redirect(`${href(a.customerId, nextId)}/edit`);
  return result;
}

// ─── Universal agreement (ADMIN) ─────────────────────────────────────────────

const UNIVERSAL_HOME = "/customers/agreement";
type UniversalDraft = z.output<typeof universalDraftSchema>;

function universalAudit(tx: Tx, ctx: Ctx, action: string, versionId: string, meta: Prisma.InputJsonObject = {}) {
  return tx.auditLog.create({
    data: { userId: ctx.userId, action, entity: "UniversalAgreementVersion", entityId: versionId, meta, ip: ctx.ip, userAgent: ctx.userAgent },
  });
}

async function lockUniversal(tx: Tx, id: string): Promise<UniversalAgreementStatus | null> {
  const [row] = await tx.$queryRaw<{ status: UniversalAgreementStatus }[]>`SELECT status FROM "UniversalAgreementVersion" WHERE id = ${id} FOR UPDATE`;
  return row?.status ?? null;
}

/** Saves the draft (sanitised) inside the caller's transaction; audits before/after only when something changed. */
async function writeUniversalDraft(tx: Tx, ctx: Ctx, d: UniversalDraft) {
  if ((await lockUniversal(tx, d.versionId)) !== "DRAFT") throw new ActionError("This version is no longer a draft, so it can't be edited. Reload to see it.");
  const before = await tx.universalAgreementVersion.findUniqueOrThrow({ where: { id: d.versionId }, select: { version: true, title: true, bodyHtml: true } });
  const after = { title: d.title, bodyHtml: sanitizeAgreementHtml(d.source).html };
  const changed = before.title !== after.title || before.bodyHtml !== after.bodyHtml;
  if (changed) {
    await tx.universalAgreementVersion.update({ where: { id: d.versionId }, data: after });
    await universalAudit(tx, ctx, "UNIVERSAL_AGREEMENT_DRAFT_SAVED", d.versionId, { before: { title: before.title, bodyHtml: before.bodyHtml }, after });
  }
  return { changed, version: before.version, ...after };
}

export async function saveUniversalDraft(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (!isAgreementAdmin(user)) return fail(NOT_FOUND);
  const parsed = universalDraftSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  return attempt(async () => {
    const { changed } = await inTx((tx) => writeUniversalDraft(tx, ctx, parsed.data));
    if (changed) revalidatePath(UNIVERSAL_HOME, "layout");
    return { ok: true, message: changed ? "Draft saved." : "No changes to save." };
  });
}

/** A new DRAFT copied from `fromId`, else from the published version, else the starter text. One draft at a time. */
export async function createUniversalDraft(fromId: string | null): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (!isAgreementAdmin(user)) return fail(NOT_FOUND);
  const result = await attempt(async () => {
    await inTx(async (tx) => {
      const open = await tx.universalAgreementVersion.findFirst({ where: { status: "DRAFT" }, select: { version: true } });
      if (open) throw new ActionError(`Version ${open.version} is already a draft. Open the editor to continue it, or publish it first.`);
      const from = fromId
        ? await tx.universalAgreementVersion.findUnique({ where: { id: fromId } })
        : await tx.universalAgreementVersion.findFirst({ where: { status: "PUBLISHED" } });
      if (fromId && !from) throw new ActionError("This version doesn't exist.");
      const { _max } = await tx.universalAgreementVersion.aggregate({ _max: { version: true } });
      const version = (_max.version ?? 0) + 1;
      const draft = await tx.universalAgreementVersion.create({
        data: {
          version,
          title: from?.title ?? UNIVERSAL_STARTER.title,
          bodyHtml: from?.bodyHtml ?? sanitizeAgreementHtml(UNIVERSAL_STARTER.bodyHtml).html,
          createdById: user.id,
        },
        select: { id: true },
      });
      await universalAudit(tx, ctx, "UNIVERSAL_AGREEMENT_DRAFT_CREATED", draft.id, { version, fromVersion: from?.version ?? null });
    });
    revalidatePath(UNIVERSAL_HOME, "layout");
    return { ok: true };
  });
  if (result.ok) redirect(UNIVERSAL_HOME);
  return result;
}

/** Real field values of one customer, for the editor's "Preview as". Null if the customer doesn't exist. */
export async function universalPreviewValues(customerId: string): Promise<MergeValues | null> {
  const { user } = await session();
  if (!isAgreementAdmin(user) || !(await getAgreementCustomer(user, customerId))) return null;
  return getMergeValues(customerId, { number: "", version: 1, sentAt: null });
}

export async function publishUniversal(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (!isAgreementAdmin(user)) return fail(NOT_FOUND);
  const parsed = universalDraftSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const body = sanitizeAgreementHtml(parsed.data.source).html;
  if (!body.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim()) return fail("Can't publish yet. Write the agreement text.");
  const unknown = unknownFields(body, UNIVERSAL_FIELDS);
  if (unknown.length) return fail(`Can't publish yet. Remove the unknown ${unknown.length === 1 ? "field" : "fields"} ${unknown.map((k) => `{{${k}}}`).join(", ")}.`);

  let published: { id: string; version: number; title: string; bodyHtml: string };
  try {
    published = await inTx(async (tx) => {
      const draft = await writeUniversalDraft(tx, ctx, parsed.data);
      const [current] = await tx.$queryRaw<{ id: string; version: number }[]>`
        SELECT id, version FROM "UniversalAgreementVersion" WHERE status = 'PUBLISHED' FOR UPDATE`;
      const now = new Date();
      // Retire first: the partial unique index allows one PUBLISHED row at any moment.
      if (current) {
        await tx.universalAgreementVersion.update({ where: { id: current.id }, data: { status: "RETIRED", retiredAt: now } });
        await universalAudit(tx, ctx, "UNIVERSAL_AGREEMENT_RETIRED", current.id, { version: current.version, replacedByVersion: draft.version });
      }
      await tx.universalAgreementVersion.update({ where: { id: parsed.data.versionId }, data: { status: "PUBLISHED", publishedById: user.id, publishedAt: now } });
      await universalAudit(tx, ctx, "UNIVERSAL_AGREEMENT_PUBLISHED", parsed.data.versionId, { version: draft.version, retiredVersion: current?.version ?? null });
      return { id: parsed.data.versionId, version: draft.version, title: draft.title, bodyHtml: draft.bodyHtml };
    });
  } catch (e) {
    if (e instanceof ActionError) return fail(e.message);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fail(STALE);
    throw e;
  }

  const { sent, drafted } = await replaceUnsignedAgreements(user, ctx, published);
  revalidatePath(UNIVERSAL_HOME, "layout");
  revalidatePath("/customers", "layout");
  revalidatePath("/dashboard");
  const v = published.version;
  const parts = [
    sent ? `${sent} unsigned ${sent === 1 ? "agreement was" : "agreements were"} re-sent on version ${v}` : "",
    drafted ? `${drafted} ${drafted === 1 ? "replacement is a draft" : "replacements are drafts"} because a signer can't sign yet. Admins were notified` : "",
  ].filter(Boolean);
  return { ok: true, message: `Version ${v} published.${parts.length ? ` ${parts.join(". ")}.` : ""}` };
}

/**
 * After publishing: every agreement still waiting for signatures is replaced by a new version of it
 * carrying the new universal text (customer signers kept, Omsons signer = the publishing admin), sent at once when
 * every signer can sign, else left as a draft for an admin. Signed agreements and drafts are never touched.
 */
async function replaceUnsignedAgreements(user: SessionUser, ctx: Ctx, v: { id: string; version: number; title: string; bodyHtml: string }) {
  // ponytail: one transaction per agreement, in sequence; move to a background job if many are ever open at once.
  const open = await db.agreement.findMany({
    where: { status: "AWAITING_SIGNATURES" },
    include: { customer: { select: { name: true, assignedStaffId: true, status: true } }, nextVersion: { select: { version: true } } },
  });
  const admin = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, name: true, status: true } });
  let sent = 0;
  let drafted = 0;
  for (const a of open) {
    if (a.nextVersion) continue;
    const outcome = await replaceOne(ctx, admin, v, a).catch((e: unknown) => {
      if (e instanceof ActionError || (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) return "skipped" as const;
      throw e;
    });
    if (outcome === "sent") sent++;
    if (outcome === "drafted") drafted++;
  }
  return { sent, drafted };
}

async function replaceOne(ctx: Ctx, admin: { id: string; name: string; status: string }, v: { id: string; version: number; title: string; bodyHtml: string }, a: Found) {
  const rows = await db.agreementSignatory.findMany({ where: { agreementId: a.id }, orderBy: { order: "asc" }, include: { user: { select: { status: true, role: true, customerId: true } } } });
  const customerRows = rows.filter((r) => r.party === "CUSTOMER");
  const signatories: DraftSignatory[] = [...toDraftSignatories(customerRows), universalOmsonsSigner(admin)];
  const canSend = a.customer.status === "ACTIVE" && customerRows.length > 0 &&
    customerRows.every((r) => r.user.status === "ACTIVE" && r.user.role === "CUSTOMER" && r.user.customerId === a.customerId);
  const { _max } = await db.agreement.aggregate({ where: { number: a.number }, _max: { version: true } });
  const version = (_max.version ?? a.version) + 1;
  const sentAt = new Date();
  const values = canSend ? await getMergeValues(a.customerId, { number: a.number, version, sentAt }) : null;
  const reason = `Replaced by universal agreement version ${v.version}`;

  return inTx(async (tx) => {
    if ((await lockAgreement(tx, a.id)) !== "AWAITING_SIGNATURES") return "skipped" as const; // signed or replaced meanwhile
    const next = await tx.agreement.create({
      data: {
        number: a.number, version, previousVersionId: a.id, customerId: a.customerId, title: v.title, bodyHtml: v.bodyHtml,
        universalAgreementVersionId: v.id, draftSignatories: signatories, createdById: ctx.userId,
      },
      select: { id: true },
    });
    await tx.agreement.update({ where: { id: a.id }, data: { status: "VOID", voidReason: reason, voidedById: ctx.userId, voidedAt: sentAt } });
    await audit(tx, ctx, "AGREEMENT_VOIDED", a.id, { reason });
    await audit(tx, ctx, "AGREEMENT_VERSION_CREATED", next.id, { number: a.number, version, previousVersionId: a.id, universalVersion: v.version });
    await closeOpenRequests(tx, ctx, a, "The agreement was replaced by a new version of Omsons' standard agreement.");
    const nextLabel = label({ number: a.number, version, title: v.title });
    const link = href(a.customerId, next.id);
    if (values) {
      const renderedHtml = renderAgreementHtml(v.bodyHtml, values, "final").html;
      const contentHash = sha256(renderedHtml);
      await tx.agreement.update({ where: { id: next.id }, data: { status: "AWAITING_SIGNATURES", renderedHtml, contentHash, sentAt } });
      await tx.agreementSignatory.createMany({
        data: signatories.map((s, i) => ({
          agreementId: next.id, party: s.party, order: i + 1, name: s.name, designation: s.designation, contactId: s.contactId, userId: s.userId!,
        })),
      });
      await audit(tx, ctx, "AGREEMENT_SENT", next.id, { contentHash, signatories: signatories.map((s) => ({ party: s.party, name: s.name })) });
      await notify(tx, signatories.map((s) => s.userId), { title: `Agreement sent for signature: ${nextLabel}`, body: `It replaces version ${a.version}.`, href: link });
      await notify(tx, [a.customer.assignedStaffId], { title: `Agreement re-sent to ${a.customer.name}: ${nextLabel}`, href: link });
      return "sent" as const;
    }
    await notify(tx, [...rows.map((r) => r.userId), a.customer.assignedStaffId], {
      title: `Agreement replaced: ${label(a)}`,
      body: "Omsons updated its standard agreement. You'll be asked to sign the new version once it's sent.",
      href: href(a.customerId, a.id),
    });
    await notify(tx, await adminIds(), {
      title: `Send the new version to ${a.customer.name}: ${nextLabel}`,
      body: "It replaced an unsigned agreement, but not every signer can sign yet.",
      href: `${link}/edit`,
    });
    return "drafted" as const;
  });
}

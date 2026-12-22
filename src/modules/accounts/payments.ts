"use server";

import { db } from "@/src/lib/db";
import { notify, sendEmails, type PendingEmail } from "@/src/lib/notify";
import { formatINR } from "@/src/modules/customers/options";
import { todayIst } from "@/src/modules/reports/dates";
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
  postLedger,
  refresh,
  scopedProject,
  storeUpload,
  ymdOf,
  type ActionResult,
} from "./access";
import { PAYMENT_MODE_LABELS, paymentSchema, reviewSchema } from "./schema";
import { customerScopeWhere } from "@/src/lib/scope";

/**
 * "I paid": amount, date, mode, reference and optional proof. Never edited afterwards; a correction is a new
 * submission (that is how customer changes get approved here). Staff can record one for a project too.
 */
export async function submitPayment(formData: FormData): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("create");
  const input = paymentSchema.safeParse(Object.fromEntries(["projectId", "amount", "paidOn", "mode", "reference"].map((k) => [k, formData.get(k) ?? ""])));
  if (!input.success) return fromZod(input.error);
  const p = input.data;
  if (p.paidOn > todayIst()) return { ok: false, fieldErrors: { paidOn: "The payment date can't be in the future." } };

  const project = p.projectId ? await scopedProject(user, p.projectId) : null;
  if (p.projectId && !project) return fail("This project doesn't exist or isn't in your scope.");
  if (!project && isInternal(user)) return fail("Record the payment from the project's accounts page.");
  const customer = project?.customer ?? (await db.customer.findFirst({ where: await customerScopeWhere(user), select: { id: true, name: true, assignedStaffId: true } }));
  if (!customer) return fail("Your login isn't linked to a customer. Contact Omsons.");
  const duplicate = await db.paymentSubmission.findFirst({
    where: { customerId: customer.id, reference: { equals: p.reference, mode: "insensitive" }, status: { not: "REJECTED" } },
    select: { id: true },
  });
  if (duplicate) return { ok: false, fieldErrors: { reference: "A payment with this reference was already submitted." } };

  const file = formData.get("file");
  const hasFile = file instanceof File && file.size > 0;
  const stored = hasFile ? await storeUpload(file, ["application/pdf", "image/jpeg", "image/png"], "PDF, JPG or PNG") : null;
  if (typeof stored === "string") return { ok: false, fieldErrors: { file: stored } };

  let emails: PendingEmail[] = [];
  const result = await attempt(() =>
    inTx(async (tx) => {
      const proof = stored ? await tx.uploadedFile.create({ data: { ...stored, uploadedById: user.id } }) : null;
      const row = await tx.paymentSubmission.create({
        data: {
          customerId: customer.id, projectId: project?.id ?? null, amount: p.amount, paidOn: new Date(`${p.paidOn}T00:00:00Z`),
          mode: p.mode, reference: p.reference, proofFileId: proof?.id ?? null, submittedById: user.id,
        },
      });
      await audit(tx, ctx, "PAYMENT_SUBMITTED", "PaymentSubmission", row.id, {
        customerId: customer.id, projectId: project?.id ?? null, before: null,
        after: { status: "PENDING", amount: p.amount, paidOn: p.paidOn, mode: p.mode, reference: p.reference },
      });
      if (user.role === "CUSTOMER") {
        emails = await notify(tx, [customer.assignedStaffId], {
          title: `${customer.name} submitted a payment of ${formatINR(p.amount)}`,
          body: `${PAYMENT_MODE_LABELS[p.mode]} ${p.reference}${project ? ` · ${project.number}` : ""}`,
          href: "/accounts?tab=payments",
        });
      }
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  await sendEmails(emails);
  refresh(project?.id);
  return { ok: true, message: isInternal(user) ? "Payment recorded. Review it to post it to the ledger." : "Payment submitted. Omsons will confirm it once it's received." };
}

/** Accepting posts the credit to the customer's ledger (once: LedgerEntry.sourceId is unique). Rejecting needs a reason. */
export async function reviewPayment(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("edit");
  if (!isInternal(user)) return fail("Only Omsons staff can review payments.");
  const input = reviewSchema.safeParse(raw);
  if (!input.success) return fromZod(input.error);
  const { id, decision, note } = input.data;
  const pay = await db.paymentSubmission.findFirst({
    where: { id, customer: await customerScopeWhere(user) },
    include: { project: { select: { number: true } }, customer: { select: { name: true } } },
  });
  if (!pay) return fail("This payment doesn't exist or isn't in your scope.");
  if (pay.status !== "PENDING") return fail("This payment was already reviewed.");
  const status = decision === "ACCEPT" ? "ACCEPTED" : "REJECTED";

  let emails: PendingEmail[] = [];
  const result = await attempt(() =>
    inTx(async (tx) => {
      const { count } = await tx.paymentSubmission.updateMany({
        where: { id, status: "PENDING" },
        data: { status, reviewNote: note, reviewedById: user.id, reviewedAt: new Date() },
      });
      if (count !== 1) throw new ActionError("This payment was already reviewed.");
      await audit(tx, ctx, `PAYMENT_${status}`, "PaymentSubmission", id, {
        customerId: pay.customerId, projectId: pay.projectId, before: { status: "PENDING" }, after: { status }, note,
      });
      if (status === "ACCEPTED") {
        await postLedger(tx, ctx, {
          customerId: pay.customerId,
          projectId: pay.projectId,
          date: ymdOf(pay.paidOn),
          type: "PAYMENT",
          credit: pay.amount,
          reference: `${PAYMENT_MODE_LABELS[pay.mode]} ${pay.reference}`,
          narration: `Payment received${pay.project ? ` for ${pay.project.number}` : ""}`,
          sourceId: pay.id,
        });
      }
      emails = await notify(tx, await customerUserIds(tx, pay.customerId), {
        title: `Your payment of ${formatINR(pay.amount.toString())} was ${status === "ACCEPTED" ? "received" : "not accepted"}`,
        body: note ?? `${PAYMENT_MODE_LABELS[pay.mode]} ${pay.reference}`,
        href: "/accounts?tab=payments",
      });
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  await sendEmails(emails);
  refresh(pay.projectId);
  return { ok: true, message: status === "ACCEPTED" ? `Payment accepted and credited to ${pay.customer.name}'s ledger.` : "Payment rejected. The customer has been told why." };
}

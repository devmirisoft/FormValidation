"use server";

import { Prisma } from "@/src/generated/prisma/client";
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
  lockProject,
  refresh,
  scopedProject,
  storeUpload,
  type ActionResult,
} from "./access";
import { purchaseOrderSchema, reviewSchema } from "./schema";

const NOT_FOUND = "This purchase order doesn't exist or isn't in your scope.";

/** The customer uploads their PO (or staff record one they received) once the quotation is accepted. */
export async function submitPurchaseOrder(formData: FormData): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("create");
  const input = purchaseOrderSchema.safeParse(Object.fromEntries(["projectId", "poNumber", "poDate", "amount"].map((k) => [k, formData.get(k) ?? ""])));
  if (!input.success) return fromZod(input.error);
  const po = input.data;
  if (po.poDate > todayIst()) return { ok: false, fieldErrors: { poDate: "The PO date can't be in the future." } };
  const project = await scopedProject(user, po.projectId);
  if (!project) return fail("This project doesn't exist or isn't in your scope.");
  const accepted = await db.quotation.findFirst({ where: { projectId: project.id, status: "ACCEPTED" }, select: { total: true } });
  if (!accepted) return fail("Upload the purchase order after the quotation is accepted.");
  if (await db.purchaseOrder.count({ where: { projectId: project.id, status: { in: ["SUBMITTED", "ACCEPTED"] } } })) {
    return fail("This project already has a purchase order under review or accepted.");
  }

  const stored = await storeUpload(formData.get("file"), ["application/pdf"], "PDF");
  if (typeof stored === "string") return { ok: false, fieldErrors: { file: stored } };
  let emails: PendingEmail[] = [];
  const result = await attempt(() =>
    inTx(async (tx) => {
      await lockProject(tx, project.id);
      const file = await tx.uploadedFile.create({ data: { ...stored, uploadedById: user.id } });
      const row = await tx.purchaseOrder.create({
        data: {
          projectId: project.id, customerId: project.customer.id, poNumber: po.poNumber, poDate: new Date(`${po.poDate}T00:00:00Z`),
          amount: po.amount, fileId: file.id, uploadedById: user.id,
        },
      });
      await audit(tx, ctx, "PO_SUBMITTED", "PurchaseOrder", row.id, {
        projectId: project.id, before: null, after: { status: "SUBMITTED", poNumber: po.poNumber, amount: po.amount },
      });
      if (user.role === "CUSTOMER") {
        emails = await notify(tx, [project.customer.assignedStaffId], {
          title: `${project.customer.name} uploaded PO ${po.poNumber} for ${project.number}`,
          body: formatINR(po.amount),
          href: `/projects/${project.id}/accounts`,
        });
      }
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  await sendEmails(emails);
  refresh(project.id);
  const below = new Prisma.Decimal(po.amount).lt(accepted.total);
  return {
    ok: true,
    message: below
      ? `Purchase order submitted. Its amount is below the quotation total (${formatINR(accepted.total.toString())}), so it will be checked.`
      : isInternal(user) ? "Purchase order recorded. Review it to accept it." : "Purchase order submitted for review.",
  };
}

/** Accepting moves the project to "PO received". Rejecting needs a reason the customer sees. */
export async function reviewPurchaseOrder(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("edit");
  if (!isInternal(user)) return fail("Only Omsons staff can review purchase orders.");
  const input = reviewSchema.safeParse(raw);
  if (!input.success) return fromZod(input.error);
  const { id, decision, note } = input.data;
  const po = await db.purchaseOrder.findUnique({ where: { id }, select: { id: true, projectId: true, poNumber: true, status: true } });
  const project = po && (await scopedProject(user, po.projectId));
  if (!po || !project) return fail(NOT_FOUND);
  if (po.status !== "SUBMITTED") return fail("This purchase order was already reviewed.");
  const status = decision === "ACCEPT" ? "ACCEPTED" : "REJECTED";

  let emails: PendingEmail[] = [];
  const result = await attempt(() =>
    inTx(async (tx) => {
      const { stage } = await lockProject(tx, project.id);
      const { count } = await tx.purchaseOrder.updateMany({
        where: { id, status: "SUBMITTED" },
        data: { status, reviewNote: note, reviewedById: user.id, reviewedAt: new Date() },
      });
      if (count !== 1) throw new ActionError("This purchase order was already reviewed.");
      await audit(tx, ctx, `PO_${status}`, "PurchaseOrder", id, { projectId: project.id, before: { status: "SUBMITTED" }, after: { status }, note });
      if (status === "ACCEPTED" && (stage === "REQUEST" || stage === "QUOTED")) {
        await tx.project.update({ where: { id: project.id }, data: { stage: "PO_RECEIVED" } });
        await audit(tx, ctx, "PROJECT_STAGE_CHANGED", "Project", project.id, { before: { stage }, after: { stage: "PO_RECEIVED" }, cause: `PO ${po.poNumber}` });
      }
      emails = await notify(tx, await customerUserIds(tx, project.customer.id), {
        title: `Purchase order ${po.poNumber} was ${status === "ACCEPTED" ? "accepted" : "rejected"}`,
        body: note,
        href: `/projects/${project.id}/accounts`,
      });
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  await sendEmails(emails);
  refresh(project.id);
  return { ok: true, message: status === "ACCEPTED" ? "Purchase order accepted. The project is now at PO received." : "Purchase order rejected. The customer has been told why." };
}

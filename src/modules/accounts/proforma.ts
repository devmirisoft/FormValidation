"use server";

import { z } from "zod";
import { db } from "@/src/lib/db";
import { notify, sendEmails, type PendingEmail } from "@/src/lib/notify";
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
  type ActionResult,
} from "./access";
import { reasonSchema } from "./schema";

const NOT_FOUND = "This document doesn't exist or isn't in your scope.";
const id = z.string().min(1).max(64);

/** Re-issue after a cancelled proforma (acceptance issues the first one automatically). */
export async function issueProforma(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("create");
  if (!isInternal(user)) return fail("Only Omsons staff can issue proforma invoices.");
  const input = z.object({ quotationId: id }).safeParse(raw);
  const q = input.success ? await db.quotation.findUnique({ where: { id: input.data.quotationId }, select: { id: true, projectId: true } }) : null;
  const project = q && (await scopedProject(user, q.projectId));
  if (!q || !project) return fail(NOT_FOUND);

  let emails: PendingEmail[] = [];
  const result = await attempt(() =>
    inTx(async (tx) => {
      await lockProject(tx, project.id);
      const pi = await issueProformaInTx(tx, ctx, q.id);
      emails = await notify(tx, await customerUserIds(tx, project.customer.id), {
        title: `Proforma invoice ${pi.number} for ${project.number}`,
        href: `/projects/${project.id}/accounts/proforma/${pi.id}`,
      });
      return { ok: true as const, number: pi.number };
    }),
  );
  if (!result.ok) return result;
  await sendEmails(emails);
  refresh(project.id);
  return { ok: true, message: `Proforma invoice ${result.number} issued.` };
}

export async function cancelProforma(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("edit");
  if (!isInternal(user)) return fail("Only Omsons staff can cancel proforma invoices.");
  const input = z.object({ proformaId: id, reason: reasonSchema }).safeParse(raw);
  if (!input.success) return fromZod(input.error);
  const pi = await db.proformaInvoice.findUnique({ where: { id: input.data.proformaId }, select: { id: true, number: true, projectId: true, status: true } });
  const project = pi && (await scopedProject(user, pi.projectId));
  if (!pi || !project) return fail(NOT_FOUND);
  if (pi.status !== "ISSUED") return fail("This proforma invoice is already cancelled.");

  let emails: PendingEmail[] = [];
  const result = await attempt(() =>
    inTx(async (tx) => {
      await lockProject(tx, project.id);
      const { count } = await tx.proformaInvoice.updateMany({
        where: { id: pi.id, status: "ISSUED" },
        data: { status: "CANCELLED", cancelledReason: input.data.reason, cancelledAt: new Date() },
      });
      if (count !== 1) throw new ActionError("This proforma invoice changed. Reload the page and try again.");
      await audit(tx, ctx, "PROFORMA_CANCELLED", "ProformaInvoice", pi.id, {
        projectId: project.id, before: { status: "ISSUED" }, after: { status: "CANCELLED" }, reason: input.data.reason,
      });
      emails = await notify(tx, await customerUserIds(tx, project.customer.id), {
        title: `Proforma invoice ${pi.number} was cancelled`,
        body: input.data.reason,
        href: `/projects/${project.id}/accounts`,
      });
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  await sendEmails(emails);
  refresh(project.id);
  return { ok: true, message: `Proforma invoice ${pi.number} cancelled.` };
}

"use server";

// Ledger posts. The ledger is append-only (DB trigger): nothing here updates or deletes an entry;
// a mistake is corrected by reverseEntry plus a new entry.
import { db } from "@/src/lib/db";
import { customerScopeWhere } from "@/src/lib/scope";
import { addDays, todayIst } from "@/src/modules/reports/dates";
import { accountsSession, attempt, fail, fromZod, inTx, isInternal, postLedger, refresh, ymdOf, type ActionResult } from "./access";
import { LEDGER_TYPE_LABELS, adjustmentSchema, reverseSchema, taxInvoiceSchema } from "./schema";

const NOT_FOUND = "This customer doesn't exist or isn't in your scope.";

async function scopedCustomer(user: Awaited<ReturnType<typeof accountsSession>>["user"], customerId: string) {
  return db.customer.findFirst({
    where: { AND: [await customerScopeWhere(user), { id: customerId }] },
    select: { id: true, name: true, paymentTerms: true, creditDays: true },
  });
}

/** A tax invoice raised in the accounting system: a debit, due after the customer's credit days. */
export async function recordTaxInvoice(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("create");
  if (!isInternal(user)) return fail("Only Omsons staff can record tax invoices.");
  const input = taxInvoiceSchema.safeParse(raw);
  if (!input.success) return fromZod(input.error);
  const inv = input.data;
  if (inv.date > todayIst()) return { ok: false, fieldErrors: { date: "The invoice date can't be in the future." } };
  const customer = await scopedCustomer(user, inv.customerId);
  if (!customer) return fail(NOT_FOUND);
  const project = inv.projectId
    ? await db.project.findFirst({ where: { id: inv.projectId, customerId: customer.id }, select: { id: true, number: true } })
    : null;
  if (inv.projectId && !project) return { ok: false, fieldErrors: { projectId: "Choose one of this customer's projects." } };
  const existing = await db.ledgerEntry.findFirst({
    where: { customerId: customer.id, type: "INVOICE", reference: { equals: inv.reference, mode: "insensitive" }, reversesId: null, reversedBy: { is: null } },
    select: { id: true },
  });
  if (existing) return { ok: false, fieldErrors: { reference: "This invoice number is already on the ledger. Reverse it first to correct it." } };

  const dueDate = customer.paymentTerms === "CREDIT" ? addDays(inv.date, customer.creditDays ?? 0) : inv.date;
  const result = await attempt(() =>
    inTx(async (tx) => {
      await postLedger(tx, ctx, {
        customerId: customer.id,
        projectId: project?.id,
        date: inv.date,
        type: "INVOICE",
        debit: inv.amount,
        reference: inv.reference,
        narration: inv.narration ?? `Tax invoice${project ? ` for ${project.number}` : ""}`,
        dueDate,
      });
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  refresh(project?.id);
  return { ok: true, message: `Invoice ${inv.reference} posted to ${customer.name}'s ledger.` };
}

/** Admin only: adjustments, credit notes and the one-time opening balance, each with a reason. */
export async function postAdjustment(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("edit");
  if (user.role !== "ADMIN") return fail("Only an admin can post adjustments, credit notes or opening balances.");
  const input = adjustmentSchema.safeParse(raw);
  if (!input.success) return fromZod(input.error);
  const a = input.data;
  if (a.date > todayIst()) return { ok: false, fieldErrors: { date: "The date can't be in the future." } };
  const customer = await scopedCustomer(user, a.customerId);
  if (!customer) return fail(NOT_FOUND);
  if (a.type === "OPENING_BALANCE" && (await db.ledgerEntry.count({ where: { customerId: customer.id, type: "OPENING_BALANCE", reversesId: null } }))) {
    return fail("This customer already has an opening balance. Post an adjustment instead.");
  }
  const side = a.type === "CREDIT_NOTE" ? "CREDIT" : a.side;
  const result = await attempt(() =>
    inTx(async (tx) => {
      await postLedger(tx, ctx, {
        customerId: customer.id,
        date: a.date,
        type: a.type,
        ...(side === "DEBIT" ? { debit: a.amount } : { credit: a.amount }),
        reference: a.reference ?? LEDGER_TYPE_LABELS[a.type],
        narration: a.reason,
      });
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  refresh();
  return { ok: true, message: `${LEDGER_TYPE_LABELS[a.type]} posted.` };
}

/** Cancels an entry with an equal and opposite one. Staff may reverse tax invoices; admins any entry. */
export async function reverseEntry(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("edit");
  if (!isInternal(user)) return fail("Only Omsons staff can reverse ledger entries.");
  const input = reverseSchema.safeParse(raw);
  if (!input.success) return fromZod(input.error);
  const entry = await db.ledgerEntry.findFirst({
    where: { id: input.data.entryId, customer: await customerScopeWhere(user) },
    include: { reversedBy: { select: { id: true } } },
  });
  if (!entry) return fail("This entry doesn't exist or isn't in your scope.");
  if (user.role !== "ADMIN" && entry.type !== "INVOICE") return fail("Only an admin can reverse this entry.");
  if (entry.reversesId) return fail("A reversal can't be reversed. Post a new entry instead.");
  if (entry.reversedBy) return fail("This entry is already reversed.");

  const result = await attempt(() =>
    inTx(async (tx) => {
      await postLedger(tx, ctx, {
        customerId: entry.customerId,
        projectId: entry.projectId,
        date: todayIst(),
        type: entry.type,
        debit: entry.credit,
        credit: entry.debit,
        reference: entry.reference,
        narration: `Reversal of ${ymdOf(entry.date)} entry: ${input.data.reason}`,
        reversesId: entry.id,
      });
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  refresh(entry.projectId);
  return { ok: true, message: "Entry reversed." };
}

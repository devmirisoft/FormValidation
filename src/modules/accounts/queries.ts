// Accounts reads. Every function takes the session user and filters by their scope (lib/scope.ts).
// The QC Head never gets accounts data: guard() 404s before any query runs. The single exception is
// commerciallyCleared(), which returns only a boolean.
import { notFound } from "next/navigation";
import { Prisma, type PaymentStatus, type PurchaseOrderStatus, type QuotationStatus } from "@/src/generated/prisma/client";
import { db } from "@/src/lib/db";
import { can } from "@/src/lib/permissions";
import { dealerScopeWhere, type ScopeUser } from "@/src/lib/scope";
import { todayIst } from "@/src/modules/reports/dates";
import { projectScopeWhere } from "@/src/modules/request-form/queries";
import { ageLedger, balanceOf, withRunningBalance, type LedgerLine } from "./ageing";
import { isCommerciallyCleared } from "./commercial-clearance";

const D = Prisma.Decimal;
const ymdOf = (d: Date) => d.toISOString().slice(0, 10);
export const isInternal = (u: { role: string }) => u.role === "ADMIN" || u.role === "STAFF";

function guard(user: ScopeUser) {
  if (!can(user, "accounts", "view")) notFound();
}

/** Dealers only ever see documents that were sent to them. */
const sentOnly = (user: ScopeUser): Prisma.QuotationWhereInput => (isInternal(user) ? {} : { sentAt: { not: null } });

export const PAGE_SIZE = 25;

export function getCompanySettings() {
  return db.companySettings.findUnique({ where: { id: 1 } });
}

// ─── Project tab ─────────────────────────────────────────────────────────────

export async function getProjectAccounts(user: ScopeUser, projectId: string) {
  guard(user);
  const p = await db.project.findFirst({
    where: { AND: [await projectScopeWhere(user), { id: projectId }] },
    select: {
      id: true,
      number: true,
      stage: true,
      testProductName: true,
      dealer: { select: { id: true, name: true, paymentTerms: true, creditLimit: true, creditDays: true } },
      requestForm: { select: { status: true, signedAt: true } },
      quotations: {
        where: sentOnly(user),
        orderBy: [{ createdAt: "desc" }],
        select: { id: true, number: true, version: true, status: true, total: true, validUntil: true, sentAt: true, createdAt: true, customerComment: true, cancelledReason: true },
      },
      proformaInvoices: { orderBy: { issuedAt: "desc" }, select: { id: true, number: true, status: true, total: true, issuedAt: true, cancelledReason: true, quotationId: true } },
      purchaseOrders: {
        orderBy: { createdAt: "desc" },
        select: { id: true, poNumber: true, poDate: true, amount: true, status: true, reviewNote: true, createdAt: true, fileId: true, file: { select: { originalName: true } } },
      },
      payments: {
        orderBy: { createdAt: "desc" },
        select: { id: true, amount: true, paidOn: true, mode: true, reference: true, status: true, reviewNote: true, createdAt: true, proofFileId: true },
      },
    },
  });
  if (!p) return null;
  const accepted = p.quotations.find((q) => q.status === "ACCEPTED") ?? null;
  const issued = p.proformaInvoices.find((pi) => pi.status === "ISSUED") ?? null;
  const paid = p.payments.filter((x) => x.status === "ACCEPTED").reduce((s, x) => s.plus(x.amount), new D(0));
  return {
    ...p,
    accepted,
    issued,
    paid,
    cleared: isCommerciallyCleared({
      paymentTerms: p.dealer.paymentTerms,
      poAccepted: p.purchaseOrders.some((po) => po.status === "ACCEPTED"),
      paid,
      proformaTotal: issued?.total ?? null,
    }),
  };
}
export type ProjectAccounts = NonNullable<Awaited<ReturnType<typeof getProjectAccounts>>>;

const billingSelect = {
  id: true, name: true, dealerCode: true, type: true, gstin: true, addressLine1: true, addressLine2: true, city: true,
  state: true, postalCode: true, country: true, paymentTerms: true, creditLimit: true, creditDays: true,
} satisfies Prisma.DealerSelect;

/** A quotation with its lines. Dealers: sent ones only, without the internal note or staff names. */
export async function getQuotation(user: ScopeUser, projectId: string, quotationId: string) {
  guard(user);
  const q = await db.quotation.findFirst({
    where: { id: quotationId, projectId, project: await projectScopeWhere(user), ...sentOnly(user) },
    include: {
      lines: { orderBy: { sortOrder: "asc" } },
      dealer: { select: billingSelect },
      project: { select: { id: true, number: true, testProductName: true, stage: true } },
      createdBy: { select: { name: true } },
      proformas: { orderBy: { issuedAt: "desc" }, select: { id: true, number: true, status: true } },
    },
  });
  if (!q) return null;
  if (isInternal(user)) return q;
  const { internalNote: _note, createdBy: _by, ...rest } = q;
  return { ...rest, internalNote: null, createdBy: null };
}
export type QuotationDetail = NonNullable<Awaited<ReturnType<typeof getQuotation>>>;

export async function getProforma(user: ScopeUser, projectId: string, proformaId: string) {
  guard(user);
  return db.proformaInvoice.findFirst({
    where: { id: proformaId, projectId, project: await projectScopeWhere(user) },
    include: {
      quotation: { select: { id: true, number: true, version: true, terms: true, validUntil: true, lines: { orderBy: { sortOrder: "asc" } } } },
      dealer: { select: billingSelect },
      project: { select: { id: true, number: true, testProductName: true } },
    },
  });
}
export type ProformaDetail = NonNullable<Awaited<ReturnType<typeof getProforma>>>;

/** Outstanding balance (Σdebit − Σcredit) of one dealer, for the credit-limit warning. */
export async function dealerBalance(dealerId: string) {
  const s = await db.ledgerEntry.aggregate({ where: { dealerId }, _sum: { debit: true, credit: true } });
  return new D(s._sum.debit ?? 0).minus(s._sum.credit ?? 0);
}

// ─── Hub lists ───────────────────────────────────────────────────────────────

export type ListFilters<S extends string> = { q: string; status: S | ""; page: number };

const contains = (v: string) => ({ contains: v, mode: "insensitive" as const });
const page = (n: number) => ({ skip: (n - 1) * PAGE_SIZE, take: PAGE_SIZE });

export async function listQuotations(user: ScopeUser, f: ListFilters<QuotationStatus>) {
  guard(user);
  const where: Prisma.QuotationWhereInput = {
    AND: [
      { dealer: await dealerScopeWhere(user) },
      sentOnly(user),
      f.status ? { status: f.status } : {},
      f.q ? { OR: [{ number: contains(f.q) }, { dealer: { name: contains(f.q) } }, { project: { number: contains(f.q) } }] } : {},
    ],
  };
  const [total, rows] = await Promise.all([
    db.quotation.count({ where }),
    db.quotation.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      ...page(f.page),
      select: {
        id: true, number: true, version: true, status: true, total: true, validUntil: true, sentAt: true, createdAt: true,
        project: { select: { id: true, number: true } }, dealer: { select: { name: true } },
      },
    }),
  ]);
  return { total, rows };
}

/** Signed requests still needing a quotation sent (none sent or accepted), with any draft or answered one to continue from. */
export async function readyToQuote(user: ScopeUser) {
  guard(user);
  if (!isInternal(user)) return [];
  return db.project.findMany({
    where: {
      AND: [
        await projectScopeWhere(user),
        { stage: { notIn: ["LOCKED", "CANCELLED"] } },
        { requestForm: { signedAt: { not: null }, status: { not: "CANCELLED" } } },
        { quotations: { none: { status: { in: ["SENT", "ACCEPTED"] } } } },
      ],
    },
    orderBy: { updatedAt: "asc" },
    select: {
      id: true, number: true, testProductName: true, dealer: { select: { name: true } },
      quotations: { where: { status: { notIn: ["CANCELLED", "SUPERSEDED"] } }, select: { id: true, status: true, number: true, version: true } },
    },
  });
}

export async function listProformas(user: ScopeUser, f: ListFilters<never>) {
  guard(user);
  const where: Prisma.ProformaInvoiceWhereInput = {
    AND: [{ dealer: await dealerScopeWhere(user) }, f.q ? { OR: [{ number: contains(f.q) }, { project: { number: contains(f.q) } }] } : {}],
  };
  const [total, rows] = await Promise.all([
    db.proformaInvoice.count({ where }),
    db.proformaInvoice.findMany({
      where,
      orderBy: { issuedAt: "desc" },
      ...page(f.page),
      select: { id: true, number: true, status: true, total: true, issuedAt: true, project: { select: { id: true, number: true } }, dealer: { select: { name: true } } },
    }),
  ]);
  return { total, rows };
}

export async function listPurchaseOrders(user: ScopeUser, f: ListFilters<PurchaseOrderStatus>) {
  guard(user);
  const where: Prisma.PurchaseOrderWhereInput = {
    AND: [
      { dealer: await dealerScopeWhere(user) },
      f.status ? { status: f.status } : {},
      f.q ? { OR: [{ poNumber: contains(f.q) }, { dealer: { name: contains(f.q) } }, { project: { number: contains(f.q) } }] } : {},
    ],
  };
  const [total, rows] = await Promise.all([
    db.purchaseOrder.count({ where }),
    db.purchaseOrder.findMany({
      where,
      // Enums sort in declaration order: awaiting review first, then newest.
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      ...page(f.page),
      select: {
        id: true, poNumber: true, poDate: true, amount: true, status: true, reviewNote: true, createdAt: true, fileId: true,
        dealer: { select: { name: true } },
        project: { select: { id: true, number: true, quotations: { where: { status: "ACCEPTED" }, select: { total: true } } } },
      },
    }),
  ]);
  return { total, rows };
}

export async function listPayments(user: ScopeUser, f: ListFilters<PaymentStatus>) {
  guard(user);
  const where: Prisma.PaymentSubmissionWhereInput = {
    AND: [
      { dealer: await dealerScopeWhere(user) },
      f.status ? { status: f.status } : {},
      f.q ? { OR: [{ reference: contains(f.q) }, { dealer: { name: contains(f.q) } }, { project: { number: contains(f.q) } }] } : {},
    ],
  };
  const [total, rows] = await Promise.all([
    db.paymentSubmission.count({ where }),
    db.paymentSubmission.findMany({
      where,
      // Enums sort in declaration order: awaiting review first, then newest.
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      ...page(f.page),
      select: {
        id: true, amount: true, paidOn: true, mode: true, reference: true, status: true, reviewNote: true, createdAt: true, proofFileId: true,
        dealer: { select: { name: true } }, project: { select: { id: true, number: true } },
      },
    }),
  ]);
  return { total, rows };
}

/** Projects a dealer user can attach a payment to. */
export async function paymentProjectOptions(user: ScopeUser) {
  guard(user);
  return db.project.findMany({
    where: { AND: [await projectScopeWhere(user), { stage: { not: "CANCELLED" } }] },
    orderBy: { number: "desc" },
    select: { id: true, number: true, testProductName: true },
  });
}

// ─── Ledger ──────────────────────────────────────────────────────────────────

const ledgerLineSelect = { id: true, date: true, dueDate: true, type: true, debit: true, credit: true, reversesId: true } satisfies Prisma.LedgerEntrySelect;
const toLine = (e: Prisma.LedgerEntryGetPayload<{ select: typeof ledgerLineSelect }>): LedgerLine => ({
  ...e,
  date: ymdOf(e.date),
  dueDate: e.dueDate ? ymdOf(e.dueDate) : null,
});

/** One dealer's statement for a period: opening balance, entries with running balance, closing, plus ageing as of today. */
export async function getLedger(user: ScopeUser, dealerId: string, period: { from: string | null; to: string | null }) {
  guard(user);
  const dealer = await db.dealer.findFirst({ where: { AND: [await dealerScopeWhere(user), { id: dealerId }] }, select: billingSelect });
  if (!dealer) return null;
  const entries = await db.ledgerEntry.findMany({
    where: { dealerId },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: {
      ...ledgerLineSelect,
      reference: true,
      narration: true,
      createdAt: true,
      project: { select: { id: true, number: true } },
      reversedBy: { select: { id: true } },
    },
  });
  const lines = entries.map((e) => ({ ...toLine(e), reference: e.reference, narration: e.narration, project: e.project, reversed: !!e.reversedBy }));
  const { from, to } = period;
  const before = lines.filter((l) => from && l.date < from);
  const shown = lines.filter((l) => (!from || l.date >= from) && (!to || l.date <= to));
  const opening = balanceOf(before);
  const rows = withRunningBalance(shown, opening);
  return {
    dealer,
    opening,
    rows,
    closing: rows.length ? rows[rows.length - 1].balance : opening,
    ageing: ageLedger(lines, todayIst()),
    hasOpeningBalance: lines.some((l) => l.type === "OPENING_BALANCE" && !l.reversesId),
  };
}
export type LedgerView = NonNullable<Awaited<ReturnType<typeof getLedger>>>;

/** Projects a tax invoice can be tagged with. Call only after getLedger has confirmed the dealer is in scope. */
export function dealerProjects(dealerId: string) {
  return db.project.findMany({ where: { dealerId, stage: { not: "CANCELLED" } }, orderBy: { number: "desc" }, select: { id: true, number: true } });
}

/** Balance and overdue per dealer in scope (dealers with no entries show a zero balance). */
export async function listLedgerSummaries(user: ScopeUser) {
  guard(user);
  // ponytail: ages every in-scope ledger in memory; move to SQL aggregates when ledgers reach tens of thousands of rows.
  const dealers = await db.dealer.findMany({
    where: await dealerScopeWhere(user),
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, dealerCode: true, paymentTerms: true, creditLimit: true, creditDays: true, status: true,
      ledgerEntries: { select: ledgerLineSelect },
    },
  });
  const today = todayIst();
  return dealers.map(({ ledgerEntries, ...d }) => ({ ...d, ageing: ageLedger(ledgerEntries.map(toLine), today), entries: ledgerEntries.length }));
}

// ─── Dashboard figures ───────────────────────────────────────────────────────

export async function quotationsToSend(user: ScopeUser): Promise<number> {
  return (await readyToQuote(user)).length;
}

export async function posPending(user: ScopeUser): Promise<number> {
  guard(user);
  return db.purchaseOrder.count({ where: { status: "SUBMITTED", dealer: await dealerScopeWhere(user) } });
}

export async function paymentsToReview(user: ScopeUser): Promise<number> {
  guard(user);
  return db.paymentSubmission.count({ where: { status: "PENDING", dealer: await dealerScopeWhere(user) } });
}

/** Σ positive balances in scope, rupees. As of today. */
export async function outstanding(user: ScopeUser): Promise<number> {
  const all = await listLedgerSummaries(user);
  return all.reduce((s, d) => (d.ageing.balance.gt(0) ? s.plus(d.ageing.balance) : s), new D(0)).toNumber();
}

/** Unpaid tax invoices past their due date, FIFO-allocated. As of today. */
export async function overdue(user: ScopeUser): Promise<{ amount: number; count: number }> {
  const all = await listLedgerSummaries(user);
  return {
    amount: all.reduce((s, d) => s.plus(d.ageing.overdue.amount), new D(0)).toNumber(),
    count: all.reduce((n, d) => n + d.ageing.overdue.count, 0),
  };
}

/**
 * The one accounts fact any role may see, the QC Head included: a boolean, never an amount.
 * Callers pass a project id they have already scope-checked.
 */
export async function commerciallyCleared(projectId: string): Promise<boolean> {
  const p = await db.project.findUnique({
    where: { id: projectId },
    select: {
      dealer: { select: { paymentTerms: true } },
      purchaseOrders: { where: { status: "ACCEPTED" }, select: { id: true }, take: 1 },
      proformaInvoices: { where: { status: "ISSUED" }, select: { total: true }, take: 1 },
      payments: { where: { status: "ACCEPTED" }, select: { amount: true } },
    },
  });
  if (!p) return false;
  return isCommerciallyCleared({
    paymentTerms: p.dealer.paymentTerms,
    poAccepted: p.purchaseOrders.length > 0,
    paid: p.payments.reduce((s, x) => s.plus(x.amount), new D(0)),
    proformaTotal: p.proformaInvoices[0]?.total ?? null,
  });
}

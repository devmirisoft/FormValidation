// Ledger maths: balance, running balance and FIFO ageing. Pure (Decimal, no DB): unit-tested.
// Dates are IST calendar days as YYYY-MM-DD strings.
import { Prisma } from "@/src/generated/prisma/browser";
import type { LedgerEntryType } from "@/src/generated/prisma/enums";
import { daysBetween } from "@/src/modules/reports/dates";

const D = Prisma.Decimal;
type Decimal = InstanceType<typeof Prisma.Decimal>;
type Value = Decimal | string | number;

export type LedgerLine = {
  id: string;
  date: string;
  /** INVOICE: date + credit days. Other debits fall due on their date. */
  dueDate: string | null;
  type: LedgerEntryType;
  debit: Value;
  credit: Value;
  /** Set on a reversal entry: the entry it cancels. */
  reversesId: string | null;
};

/** Σdebit − Σcredit. Positive = the customer owes Omsons. */
export const balanceOf = (rows: Pick<LedgerLine, "debit" | "credit">[]): Decimal =>
  rows.reduce((s, r) => s.plus(r.debit).minus(r.credit), new D(0));

/** Each row with the balance after it, starting from `opening`. Rows must already be in ledger order. */
export function withRunningBalance<T extends Pick<LedgerLine, "debit" | "credit">>(rows: T[], opening: Value = 0): (T & { balance: Decimal })[] {
  let balance = new D(opening);
  return rows.map((r) => {
    balance = balance.plus(r.debit).minus(r.credit);
    return { ...r, balance };
  });
}

/** A reversal and the entry it reverses cancel exactly, so for ageing both drop out. */
export function effectiveEntries<T extends Pick<LedgerLine, "id" | "reversesId">>(rows: T[]): T[] {
  const reversed = new Set(rows.flatMap((r) => (r.reversesId ? [r.reversesId] : [])));
  return rows.filter((r) => !r.reversesId && !reversed.has(r.id));
}

export const BUCKETS = [
  { key: "notDue", label: "Not yet due" },
  { key: "d1_30", label: "1–30 days" },
  { key: "d31_60", label: "31–60 days" },
  { key: "d61_90", label: "61–90 days" },
  { key: "d90", label: "90+ days" },
] as const;
export type BucketKey = (typeof BUCKETS)[number]["key"];

const bucketFor = (daysOverdue: number): BucketKey =>
  daysOverdue <= 0 ? "notDue" : daysOverdue <= 30 ? "d1_30" : daysOverdue <= 60 ? "d31_60" : daysOverdue <= 90 ? "d61_90" : "d90";

export type Ageing = {
  balance: Decimal;
  /** Unpaid amount by days past due. Sums to the balance when it is positive. */
  buckets: Record<BucketKey, Decimal>;
  /** INVOICE entries past their due date with an unpaid part. */
  overdue: { amount: Decimal; count: number };
  /** Credit not yet matched to any debit (paid in advance). */
  advance: Decimal;
  /** Every debit still (partly) unpaid, oldest first. */
  open: { id: string; type: LedgerEntryType; date: string; dueDate: string; unpaid: Decimal; daysOverdue: number }[];
};

/**
 * FIFO: all credits pay the oldest debits first (by date, then due date). What stays unpaid is aged by
 * days past its due date on `today`.
 */
export function ageLedger(rows: LedgerLine[], today: string): Ageing {
  const live = effectiveEntries(rows);
  let pool = live.reduce((s, r) => s.plus(r.credit), new D(0));
  const debits = live
    .filter((r) => new D(r.debit).gt(0))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.dueDate ?? a.date).localeCompare(b.dueDate ?? b.date) || a.id.localeCompare(b.id));

  const buckets = Object.fromEntries(BUCKETS.map((b) => [b.key, new D(0)])) as Record<BucketKey, Decimal>;
  const overdue = { amount: new D(0), count: 0 };
  const open: Ageing["open"] = [];
  for (const r of debits) {
    const debit = new D(r.debit);
    const paid = D.min(pool, debit);
    pool = pool.minus(paid);
    const unpaid = debit.minus(paid);
    if (unpaid.lte(0)) continue;
    const dueDate = r.dueDate ?? r.date;
    const daysOverdue = daysBetween(dueDate, today);
    buckets[bucketFor(daysOverdue)] = buckets[bucketFor(daysOverdue)].plus(unpaid);
    if (r.type === "INVOICE" && daysOverdue > 0) {
      overdue.amount = overdue.amount.plus(unpaid);
      overdue.count += 1;
    }
    open.push({ id: r.id, type: r.type, date: r.date, dueDate, unpaid, daysOverdue });
  }
  return { balance: balanceOf(rows), buckets, overdue, advance: pool, open };
}

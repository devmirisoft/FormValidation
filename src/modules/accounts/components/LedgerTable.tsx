import Link from "next/link";
import { Badge } from "@/src/components/ui/Badge";
import { card, tableHeadCell, textLink } from "@/src/components/ui/styles";
import { formatINR } from "@/src/modules/customers/options";
import { formatDay } from "@/src/modules/reports/dates";
import type { LedgerView } from "../queries";
import { LEDGER_TYPE_LABELS } from "../schema";
import { ReverseEntryButton } from "./LedgerActions";

type Tone = "neutral" | "success" | "warning" | "danger";

/** Accounts status pill: neutral with a state dot; the word carries the meaning. */
export function StatusBadge<S extends string>({ labels, status }: { labels: Record<S, { label: string; tone: Tone }>; status: S }) {
  const s = labels[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

/** Positive = the customer owes (Dr); negative = paid in advance (Cr). */
export const drCr = (v: LedgerView["opening"]) => (v.isZero() ? formatINR(0) : `${formatINR(v.abs().toString())} ${v.isNegative() ? "Cr" : "Dr"}`);

/** Ledger entries with running balance. `role` decides who may reverse: staff only tax invoices, admins any entry. */
export function LedgerTable({ ledger, role }: { ledger: LedgerView; role: "ADMIN" | "STAFF" | "CUSTOMER" }) {
  const canReverse = (r: LedgerView["rows"][number]) =>
    !r.reversed && !r.reversesId && (role === "ADMIN" || (role === "STAFF" && r.type === "INVOICE"));
  const actions = role !== "CUSTOMER";
  const cell = "px-4 py-2.5";
  return (
    <div className={`${card} overflow-x-auto`}>
      <table className="w-full text-sm">
        <caption className="sr-only">Ledger entries</caption>
        <thead className="border-b border-slate-200 bg-slate-50 text-left">
          <tr>
            <th scope="col" className={tableHeadCell}>Date</th>
            <th scope="col" className={`${tableHeadCell} min-w-64`}>Particulars</th>
            <th scope="col" className={tableHeadCell}>Reference</th>
            <th scope="col" className={tableHeadCell}>Due</th>
            <th scope="col" className={`${tableHeadCell} text-right`}>Debit</th>
            <th scope="col" className={`${tableHeadCell} text-right`}>Credit</th>
            <th scope="col" className={`${tableHeadCell} text-right`}>Balance</th>
            {actions && <th scope="col" className={tableHeadCell}><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 tabular-nums">
          <tr className="bg-slate-50/60">
            <td className={cell} colSpan={6}><span className="font-medium text-slate-700">Opening balance</span></td>
            <td className={`${cell} text-right text-slate-900`}>{drCr(ledger.opening)}</td>
            {actions && <td />}
          </tr>
          {ledger.rows.map((r) => (
            <tr key={r.id} className="align-top">
              <td className={`${cell} whitespace-nowrap text-slate-700`}>{formatDay(r.date)}</td>
              <td className={cell}>
                <span className="inline-flex flex-wrap items-center gap-2 font-medium text-slate-900">
                  {LEDGER_TYPE_LABELS[r.type]}
                  {r.reversed && <Badge>Reversed</Badge>}
                </span>
                <span className="block text-slate-500">
                  {r.narration}
                  {r.project && (
                    <>
                      {" · "}
                      <Link href={`/projects/${r.project.id}/accounts`} className={textLink}>{r.project.number}</Link>
                    </>
                  )}
                </span>
              </td>
              <td className={`${cell} text-slate-700`}>{r.reference}</td>
              <td className={`${cell} whitespace-nowrap text-slate-700`}>{r.type === "INVOICE" && r.dueDate ? formatDay(r.dueDate) : ""}</td>
              <td className={`${cell} text-right whitespace-nowrap text-slate-900`}>{Number(r.debit) ? formatINR(r.debit.toString()) : ""}</td>
              <td className={`${cell} text-right whitespace-nowrap text-slate-900`}>{Number(r.credit) ? formatINR(r.credit.toString()) : ""}</td>
              <td className={`${cell} text-right whitespace-nowrap text-slate-900`}>{drCr(r.balance)}</td>
              {actions && (
                <td className="px-2 py-1 text-right">
                  {canReverse(r) && <ReverseEntryButton entryId={r.id} label={`${LEDGER_TYPE_LABELS[r.type].toLowerCase()} ${r.reference}`} />}
                </td>
              )}
            </tr>
          ))}
          <tr className="bg-slate-50/60">
            <td className={cell} colSpan={6}><span className="font-semibold text-slate-900">Closing balance</span></td>
            <td className={`${cell} text-right font-semibold text-slate-900`}>{drCr(ledger.closing)}</td>
            {actions && <td />}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

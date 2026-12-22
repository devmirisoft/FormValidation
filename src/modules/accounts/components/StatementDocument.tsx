import type { CompanySettings } from "@/src/generated/prisma/client";
import { formatPrintDate } from "@/src/modules/request-form/options";
import type { LedgerView } from "../queries";
import { LEDGER_TYPE_LABELS } from "../schema";
import { Letterhead, billingAddress, docAmount } from "./TaxDocument";

const day = (ymd: string) => formatPrintDate(new Date(`${ymd}T00:00:00Z`));
const cell = "border border-slate-400 px-2 py-1";
/** Positive = the customer owes; negative = paid in advance. */
const balance = (v: LedgerView["opening"]) => `${docAmount(v.abs())} ${v.isNegative() ? "Cr" : "Dr"}`;

/** Statement of account for a period, as printed (and as the PDF). */
export function StatementDocument({ company, ledger, from, to, today }: { company: CompanySettings | null; ledger: LedgerView; from: string | null; to: string | null; today: string }) {
  const { customer } = ledger;
  return (
    <article data-accounts-doc className="relative mx-auto max-w-[210mm] bg-white p-[14mm] text-[12px] leading-snug text-slate-900 print:max-w-none print:p-0">
      <div className="space-y-4">
        <Letterhead
          company={company}
          title="Statement of account"
          meta={[
            ["Period", `${from ? day(from) : "Beginning"} – ${day(to ?? today)}`],
            ["Generated", day(today)],
          ]}
        />
        <section className="border border-slate-400 p-2">
          <p className="font-medium">{customer.name} <span className="font-normal text-slate-600">({customer.customerCode})</span></p>
          <p className="text-slate-700">{billingAddress(customer)}</p>
          {customer.gstin && <p className="tabular-nums">GSTIN {customer.gstin}</p>}
        </section>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {["Date", "Particulars", "Reference", "Due", "Debit (₹)", "Credit (₹)", "Balance (₹)"].map((h, i) => (
                <th key={h} scope="col" className={`${cell} bg-slate-50 font-medium ${i >= 4 ? "text-right" : "text-left"}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            <tr>
              <td className={cell}>{from ? day(from) : ""}</td>
              <td className={cell} colSpan={5}>Opening balance</td>
              <td className={`${cell} text-right`}>{balance(ledger.opening)}</td>
            </tr>
            {ledger.rows.map((r) => (
              <tr key={r.id} className="break-inside-avoid-page align-top">
                <td className={`${cell} w-20`}>{day(r.date)}</td>
                <td className={cell}>
                  {LEDGER_TYPE_LABELS[r.type]}
                  <span className="block text-slate-600">{r.narration}</span>
                </td>
                <td className={cell}>{r.reference}</td>
                <td className={`${cell} w-20`}>{r.type === "INVOICE" && r.dueDate ? day(r.dueDate) : ""}</td>
                <td className={`${cell} w-24 text-right`}>{Number(r.debit) ? docAmount(r.debit) : ""}</td>
                <td className={`${cell} w-24 text-right`}>{Number(r.credit) ? docAmount(r.credit) : ""}</td>
                <td className={`${cell} w-28 text-right`}>{balance(r.balance)}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className={cell} />
              <td className={cell} colSpan={5}>Closing balance</td>
              <td className={`${cell} text-right`}>{balance(ledger.closing)}</td>
            </tr>
          </tbody>
        </table>
        <p className="text-slate-600">Dr = amount due to {company?.legalName ?? "Omsons"}; Cr = paid in advance. This is a computer-generated statement.</p>
      </div>
    </article>
  );
}

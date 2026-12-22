"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, Save, Send, Trash2 } from "lucide-react";
import { Button, buttonClass } from "@/src/components/ui/Button";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { Toast } from "@/src/components/ui/Toast";
import { card, focusRing, iconProps, input, sectionHeading, tableHeadCell } from "@/src/components/ui/styles";
import type { TaxType } from "@/src/generated/prisma/enums";
import { formatINR } from "@/src/modules/customers/options";
import { todayIst } from "@/src/modules/reports/dates";
import { computeTotals, TAX_TYPE_LABELS } from "../gst";
import { saveQuotation } from "../quotation";
import { MAX_QUOTATION_LINES, type LineDraft } from "../schema";

type Row = LineDraft & { key: number };
type Errors = Record<string, string>;

const QTY = /^\d{1,8}(\.\d{1,2})?$/;
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const PCT = /^\d{1,3}(\.\d{1,2})?$/;
const TERMS_HINT = "Printed on the quotation and the proforma invoice.";
const NOTE_HINT = "Only Omsons staff see this, e.g. why a discount was given.";
const cellInput = input.replace("h-9", "h-8");

/** What the preview can price: unfinished numbers count as 0 until they're valid. The server recomputes on save. */
function preview(rows: Row[], taxType: TaxType, gstRate: string) {
  return computeTotals(
    rows.map((r) => ({
      quantity: QTY.test(r.quantity) ? r.quantity : 0,
      unitPrice: MONEY.test(r.unitPrice.replace(/,/g, "")) ? r.unitPrice.replace(/,/g, "") : 0,
      discountPct: PCT.test(r.discountPct) && Number(r.discountPct) <= 100 ? r.discountPct : null,
    })),
    taxType,
    gstRate,
  );
}

export function QuotationForm({
  projectId,
  quotationId,
  initial,
  taxType,
  gstRate,
  credit,
  cancelHref,
}: {
  projectId: string;
  quotationId: string | null;
  initial: { lines: LineDraft[]; validUntil: string; terms: string; internalNote: string };
  taxType: TaxType;
  gstRate: string;
  /** Credit customers with a limit: for the over-limit warning. */
  credit: { limit: string; outstanding: string } | null;
  cancelHref: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sending, setSending] = useState(false);
  const [nextKey, setNextKey] = useState(initial.lines.length);
  const [rows, setRows] = useState<Row[]>(() => initial.lines.map((l, key) => ({ ...l, key })));
  const [validUntil, setValidUntil] = useState(initial.validUntil);
  const [terms, setTerms] = useState(initial.terms);
  const [internalNote, setInternalNote] = useState(initial.internalNote);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  const t = preview(rows, taxType, gstRate);
  const half = Number(gstRate) / 2;
  const overLimit = credit && t.total.plus(credit.outstanding).gt(credit.limit);

  const update = (key: number, field: keyof LineDraft, value: string) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  const add = () => {
    setRows((rs) => [...rs, { key: nextKey, description: "", study: "", filterSize: "", quantity: "1", unitPrice: "", discountPct: "" }]);
    setNextKey((k) => k + 1);
  };
  const remove = (key: number) => setRows((rs) => rs.filter((r) => r.key !== key));

  const submit = (send: boolean) => {
    setSending(send);
    start(async () => {
      const result = await saveQuotation(
        { projectId, quotationId, validUntil, terms, internalNote, lines: rows.map(({ key: _key, ...l }) => l) },
        send,
      );
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        setFormError(result.error ?? null);
        return;
      }
      setErrors({});
      setFormError(null);
      const view = `/projects/${projectId}/accounts/quotation/${result.id}`;
      if (send) router.push(view);
      else {
        setToast({ id: Date.now(), text: result.message });
        if (!quotationId) router.replace(`${view}/edit`);
        else router.refresh();
      }
    });
  };

  const lineError = (i: number, field: string) => errors[`lines.${i}.${field}`];
  const cellProps = (i: number, field: string, label: string) => {
    const id = `line-${i}-${field}`;
    const error = lineError(i, field);
    return { id, "aria-label": `Line ${i + 1} ${label}`, "aria-invalid": error ? true : undefined, "aria-describedby": error ? `${id}-error` : undefined };
  };
  const CellError = ({ i, field }: { i: number; field: string }) =>
    lineError(i, field) ? <p id={`line-${i}-${field}-error`} className="mt-1 text-xs whitespace-normal text-danger">{lineError(i, field)}</p> : null;

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); submit(false); }}>
      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
          <div>
            <h2 className={sectionHeading}>Lines</h2>
            <p className="mt-1 text-sm text-slate-500">One line per study from the signed request. Fill in the prices; change anything else as needed.</p>
          </div>
          <p className="text-xs text-slate-500">{TAX_TYPE_LABELS[taxType]}{taxType !== "ZERO_RATED_EXPORT" && <span className="tabular-nums"> · GST {gstRate}%</span>}</p>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Quotation lines</caption>
            <thead className="border-y border-slate-200 bg-slate-50 text-left">
              <tr>
                <th scope="col" className={`${tableHeadCell} w-10`}>#</th>
                <th scope="col" className={`${tableHeadCell} min-w-72`}>Description</th>
                <th scope="col" className={`${tableHeadCell} w-36`}>Filter size</th>
                <th scope="col" className={`${tableHeadCell} w-24 text-right`}>Qty</th>
                <th scope="col" className={`${tableHeadCell} w-32 text-right`}>Unit price (₹)</th>
                <th scope="col" className={`${tableHeadCell} w-24 text-right`}>Disc. %</th>
                <th scope="col" className={`${tableHeadCell} w-32 text-right`}>Amount</th>
                <th scope="col" className={`${tableHeadCell} w-12`}><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 align-top">
              {rows.map((r, i) => (
                <tr key={r.key}>
                  <td className="px-4 py-2 pt-3.5 tabular-nums text-slate-500">{i + 1}</td>
                  <td className="px-4 py-2">
                    <input {...cellProps(i, "description", "description")} value={r.description} maxLength={300} onChange={(e) => update(r.key, "description", e.target.value)} className={cellInput} />
                    <CellError i={i} field="description" />
                  </td>
                  <td className="px-4 py-2">
                    <input {...cellProps(i, "filterSize", "filter size")} value={r.filterSize} maxLength={100} onChange={(e) => update(r.key, "filterSize", e.target.value)} className={cellInput} />
                  </td>
                  <td className="px-4 py-2">
                    <input {...cellProps(i, "quantity", "quantity")} inputMode="decimal" value={r.quantity} onChange={(e) => update(r.key, "quantity", e.target.value)} className={`${cellInput} text-right tabular-nums`} />
                    <CellError i={i} field="quantity" />
                  </td>
                  <td className="px-4 py-2">
                    <input {...cellProps(i, "unitPrice", "unit price")} inputMode="decimal" placeholder="0.00" value={r.unitPrice} onChange={(e) => update(r.key, "unitPrice", e.target.value)} className={`${cellInput} text-right tabular-nums`} />
                    <CellError i={i} field="unitPrice" />
                  </td>
                  <td className="px-4 py-2">
                    <input {...cellProps(i, "discountPct", "discount percent")} inputMode="decimal" value={r.discountPct} onChange={(e) => update(r.key, "discountPct", e.target.value)} className={`${cellInput} text-right tabular-nums`} />
                    <CellError i={i} field="discountPct" />
                  </td>
                  <td className="px-4 py-2 pt-3.5 text-right tabular-nums text-slate-900">{formatINR(t.lines[i].lineTotal.toString())}</td>
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      onClick={() => remove(r.key)}
                      disabled={rows.length === 1}
                      aria-label={`Remove line ${i + 1}`}
                      className={`rounded-control p-2 text-slate-500 transition-colors duration-150 ease-out hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 ${focusRing}`}
                    >
                      <Trash2 {...iconProps} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-5 py-3">
          <Button icon={<Plus {...iconProps} />} onClick={add} disabled={rows.length >= MAX_QUOTATION_LINES}>Add line</Button>
          {errors.lines && <InlineMessage tone="danger" size="xs">{errors.lines}</InlineMessage>}
        </div>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <FieldRow id="validUntil" label="Valid until" required error={errors.validUntil} className="max-w-xs">
            <input {...fieldProps("validUntil", errors.validUntil)} type="date" min={todayIst()} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className={`${input} tabular-nums`} />
          </FieldRow>
          <FieldRow id="terms" label="Terms and conditions" required error={errors.terms} hint={TERMS_HINT}>
            <textarea {...fieldProps("terms", errors.terms, TERMS_HINT)} rows={7} value={terms} onChange={(e) => setTerms(e.target.value)} className={`${input} h-auto py-2`} />
          </FieldRow>
          <FieldRow id="internalNote" label="Internal note" error={errors.internalNote} hint={NOTE_HINT}>
            <textarea {...fieldProps("internalNote", errors.internalNote, NOTE_HINT)} rows={3} value={internalNote} onChange={(e) => setInternalNote(e.target.value)} className={`${input} h-auto py-2`} />
          </FieldRow>
        </div>

        <aside className={`${card} h-fit p-5`} aria-labelledby="totals-heading">
          <h2 id="totals-heading" className={sectionHeading}>Totals</h2>
          <dl className="mt-4 space-y-2 text-sm tabular-nums">
            {([
              ["Subtotal", t.subtotal],
              ...(t.discountTotal.isZero() ? [] : [["Discount", t.discountTotal.negated()]]),
              ["Taxable value", t.taxableValue],
              ...(taxType === "CGST_SGST" ? [[`CGST ${half}%`, t.cgst], [`SGST ${half}%`, t.sgst]] : taxType === "IGST" ? [[`IGST ${gstRate}%`, t.igst]] : [["Export (0%)", t.igst]]),
              ["Round off", t.roundOff],
            ] as [string, typeof t.total][]).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-slate-500">{k}</dt>
                <dd className="text-slate-700">{formatINR(v.toString())}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 border-t border-slate-200 pt-3">
              <dt className="font-medium text-slate-900">Total</dt>
              <dd className="text-xl font-semibold tracking-tight text-slate-900">{formatINR(t.total.toString())}</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-slate-500">{t.amountInWords}</p>
          <p className="mt-3 text-xs text-slate-500">Preview. The server works out the final figures when you save.</p>
        </aside>
      </div>

      <div className="sticky bottom-0 z-10 mt-10 -mx-4 border-t border-slate-200 bg-white px-4 py-3 sm:-mx-6 sm:px-6">
        {overLimit && (
          <div className="mb-3">
            <InlineMessage tone="warning">
              Over the credit limit: outstanding {formatINR(credit.outstanding)} plus this quotation {formatINR(t.total.toString())} is more than the {formatINR(credit.limit)} limit. You can still send it.
            </InlineMessage>
          </div>
        )}
        {formError && <div className="mb-3"><InlineMessage tone="danger">{formError}</InlineMessage></div>}
        <div className="flex flex-wrap justify-end gap-2">
          <Link href={cancelHref} className={buttonClass("ghost")}>Cancel</Link>
          <Button type="submit" pending={pending && !sending} disabled={pending} icon={<Save {...iconProps} />}>Save draft</Button>
          <Button variant="primary" pending={pending && sending} disabled={pending} icon={<Send {...iconProps} />} onClick={() => submit(true)}>
            Send to customer
          </Button>
        </div>
      </div>
      {toast && <Toast key={toast.id} message={toast.text} />}
    </form>
  );
}

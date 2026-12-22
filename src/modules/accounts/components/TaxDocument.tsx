import Image from "next/image";
import type { ReactNode } from "react";
import type { CompanySettings, Prisma, TaxType } from "@/src/generated/prisma/client";

type Dec = Prisma.Decimal;
const fmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Printed amounts always show paise: 1,18,000.00. Display only; the figures were computed with Decimal. */
export const docAmount = (v: Dec | string | number) => fmt.format(Number(v.toString()));
const pct = (v: Dec) => `${Number(v.toString())}%`;

export type Billing = {
  name: string;
  type: "DOMESTIC" | "INTERNATIONAL";
  gstin: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
};

export const billingAddress = (b: Billing) =>
  [b.addressLine1, b.addressLine2, b.city, `${b.state} ${b.postalCode}`.trim(), b.country].filter(Boolean).join(", ");

type Line = {
  id: string;
  description: string;
  study: string | null;
  filterSize: string | null;
  quantity: Dec;
  unitPrice: Dec;
  discountPct: Dec | null;
  lineTotal: Dec;
};

type Totals = {
  taxType: TaxType;
  gstRate: Dec;
  subtotal: Dec;
  discountTotal: Dec;
  taxableValue: Dec;
  cgst: Dec;
  sgst: Dec;
  igst: Dec;
  roundOff: Dec;
  total: Dec;
  amountInWords: string;
};

/** Omsons letterhead shared by every accounts document. */
export function Letterhead({ company, title, meta }: { company: CompanySettings | null; title: string; meta: [string, ReactNode][] }) {
  return (
    <header className="flex flex-col gap-3 border-b border-slate-400 pb-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6 print:flex-row print:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <Image src="/omsons-logo.png" alt="Omsons" width={48} height={48} className="h-12 w-12 shrink-0 object-contain" loading="eager" />
        <div className="min-w-0 wrap-anywhere">
          <p className="text-base font-semibold tracking-wide">{company?.legalName ?? "OMSONS GLASSWARE PVT. LTD."}</p>
          {company && (
            <div className="mt-0.5 text-slate-700">
              <p className="whitespace-pre-line">{company.address}</p>
              <p className="tabular-nums">GSTIN {company.gstin} · PAN {company.pan}</p>
              <p>{company.email} · {company.phone}</p>
            </div>
          )}
        </div>
      </div>
      <div className="sm:shrink-0 sm:text-right print:shrink-0 print:text-right">
        <p className="text-base font-semibold">{title}</p>
        <dl className="mt-1 grid grid-cols-[auto_auto] justify-start gap-x-3 gap-y-0.5 tabular-nums sm:justify-end print:justify-end">
          {meta.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-slate-600">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </header>
  );
}

/** Diagonal word across the page: DRAFT, SUPERSEDED, CANCELLED. */
export function Watermark({ text }: { text: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden print:fixed">
      <span className="-rotate-[30deg] text-[110px] font-semibold tracking-[0.2em] text-slate-200/70 select-none">{text}</span>
    </div>
  );
}

const cell = "border border-slate-400 px-2 py-1";

/**
 * A quotation or proforma invoice as a printed A4 document (also the PDF, rendered by a headless browser).
 * Dates print DD/MM/YYYY (ui_design.md §6).
 */
export function TaxDocument({
  title,
  meta,
  watermark,
  company,
  customer,
  placeOfSupply,
  reference,
  lines,
  totals,
  terms,
}: {
  title: string;
  meta: [string, ReactNode][];
  watermark?: string | null;
  company: CompanySettings | null;
  customer: Billing;
  placeOfSupply: string;
  reference: [string, ReactNode][];
  lines: Line[];
  totals: Totals;
  terms: string;
}) {
  const t = totals;
  const half = t.gstRate.dividedBy(2);
  const anyDiscount = lines.some((l) => l.discountPct && !l.discountPct.isZero());
  const taxRows: [string, Dec][] =
    t.taxType === "CGST_SGST" ? [[`CGST @ ${pct(half)}`, t.cgst], [`SGST @ ${pct(half)}`, t.sgst]]
    : t.taxType === "IGST" ? [[`IGST @ ${pct(t.gstRate)}`, t.igst]]
    : [["IGST @ 0% (zero-rated export)", t.igst]];

  return (
    <article data-accounts-doc className="relative mx-auto max-w-[210mm] bg-white p-[14mm] text-[12px] leading-snug text-slate-900 print:max-w-none print:p-0">
      {watermark && <Watermark text={watermark} />}
      <div className="relative space-y-4">
        <Letterhead company={company} title={title} meta={meta} />

        <div className="grid grid-cols-2 gap-4">
          <section className="border border-slate-400 p-2">
            <h2 className="mb-1 font-semibold">Bill to</h2>
            <p className="font-medium">{customer.name}</p>
            <p className="text-slate-700">{billingAddress(customer)}</p>
            {customer.gstin && <p className="tabular-nums">GSTIN {customer.gstin}</p>}
            <p>Place of supply: {placeOfSupply}</p>
          </section>
          <section className="border border-slate-400 p-2">
            <h2 className="mb-1 font-semibold">Reference</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
              {reference.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-slate-600">{k}</dt>
                  <dd className="tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        <table className="w-full border-collapse">
          <thead>
            <tr>
              {["#", "Description", "SAC", "Qty", "Rate (₹)", ...(anyDiscount ? ["Disc."] : []), "Amount (₹)"].map((h, i) => (
                <th key={h} scope="col" className={`${cell} bg-slate-50 font-medium ${i >= 3 ? "text-right" : "text-left"}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id} className="break-inside-avoid-page align-top">
                <td className={`${cell} w-8 tabular-nums`}>{i + 1}</td>
                <td className={cell}>
                  {l.description}
                  {l.filterSize && <span className="block text-slate-600">Filter size: {l.filterSize}</span>}
                </td>
                <td className={`${cell} w-16 tabular-nums`}>{company?.sacCode ?? ""}</td>
                <td className={`${cell} w-12 text-right tabular-nums`}>{l.quantity.toString()}</td>
                <td className={`${cell} w-24 text-right tabular-nums`}>{docAmount(l.unitPrice)}</td>
                {anyDiscount && <td className={`${cell} w-14 text-right tabular-nums`}>{l.discountPct && !l.discountPct.isZero() ? pct(l.discountPct) : ""}</td>}
                <td className={`${cell} w-28 text-right tabular-nums`}>{docAmount(l.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-end">
          <dl className="w-80 divide-y divide-slate-300 border border-slate-400 tabular-nums">
            {([
              ["Subtotal", t.subtotal],
              ...(t.discountTotal.isZero() ? [] : [["Discount", t.discountTotal.negated()]]),
              ["Taxable value", t.taxableValue],
              ...taxRows,
              ["Round off", t.roundOff],
            ] as [string, Dec][]).map(([k, v]) => (
              <div key={k} className="flex justify-between px-2 py-1">
                <dt>{k}</dt>
                <dd>{docAmount(v)}</dd>
              </div>
            ))}
            <div className="flex justify-between px-2 py-1.5 text-[13px] font-semibold">
              <dt>Total (₹)</dt>
              <dd>{docAmount(t.total)}</dd>
            </div>
          </dl>
        </div>
        <p><span className="text-slate-600">Amount in words:</span> <span className="font-medium">{t.amountInWords}</span></p>
        {t.taxType === "ZERO_RATED_EXPORT" && (
          <p>Supply meant for export under LUT without payment of IGST{company?.lutNumber ? ` (LUT ${company.lutNumber})` : ""}.</p>
        )}

        <div className="grid grid-cols-2 gap-4 break-inside-avoid-page">
          {company && (
            <section className="border border-slate-400 p-2">
              <h2 className="mb-1 font-semibold">Bank details</h2>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 tabular-nums">
                {([
                  ["Account name", company.accountName],
                  ["Bank", company.bankName],
                  ["Account no.", company.accountNumber],
                  ["IFSC", company.ifsc],
                  ["Branch", company.branch],
                  ...(company.swift ? [["SWIFT", company.swift]] : []),
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-slate-600">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          <section className="flex flex-col justify-between border border-slate-400 p-2 text-right">
            <p>For {company?.legalName ?? "Omsons Glassware Pvt. Ltd."}</p>
            <p className="mt-12 border-t border-slate-400 pt-1">Authorised signatory</p>
          </section>
        </div>

        <section className="break-inside-avoid-page">
          <h2 className="mb-1 font-semibold">Terms and conditions</h2>
          <p className="whitespace-pre-line text-slate-700">{terms}</p>
        </section>
      </div>
    </article>
  );
}

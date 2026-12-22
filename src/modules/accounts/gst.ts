// GST for quotations and proforma invoices. Pure Decimal maths (never JS floats): the server stores what this
// returns; the quotation builder runs the same function for its live preview only.
import { Prisma } from "@/src/generated/prisma/browser";
import type { CustomerType, TaxType } from "@/src/generated/prisma/enums";

const D = Prisma.Decimal;
export type Decimal = InstanceType<typeof Prisma.Decimal>;
type Value = Decimal | string | number;

/** Rupees and paise, half up (2.345 → 2.35). */
export const toPaise = (v: Value): Decimal => new D(v).toDecimalPlaces(2, D.ROUND_HALF_UP);

/**
 * Same state as Omsons → CGST + SGST; another Indian state → IGST; outside India → zero-rated export.
 * PROVISIONAL for exports: TODO confirm the treatment (LUT, 0%) with the Omsons accountant.
 */
export function taxTypeFor(customer: { type: CustomerType; state: string }, companyState: string): TaxType {
  if (customer.type === "INTERNATIONAL") return "ZERO_RATED_EXPORT";
  return customer.state.trim().toLowerCase() === companyState.trim().toLowerCase() ? "CGST_SGST" : "IGST";
}

/** Place of supply = the customer's state (with its GST code); exports are supplied outside India. */
export function placeOfSupply(customer: { type: CustomerType; state: string; country: string }, gstCode: string | null): string {
  if (customer.type === "INTERNATIONAL") return `Outside India (${customer.country})`;
  return gstCode ? `${customer.state} (${gstCode})` : customer.state;
}

export type LineInput = { quantity: Value; unitPrice: Value; discountPct?: Value | null };

export type LineAmounts = { gross: Decimal; discount: Decimal; lineTotal: Decimal };

export type Totals = {
  lines: LineAmounts[];
  subtotal: Decimal;
  discountTotal: Decimal;
  taxableValue: Decimal;
  cgst: Decimal;
  sgst: Decimal;
  igst: Decimal;
  /** total − (taxable value + tax): the separate "Round off" line, within ±0.50. */
  roundOff: Decimal;
  /** Whole rupees. */
  total: Decimal;
  amountInWords: string;
};

/**
 * Line: gross = qty × price, discount = gross × pct, both to the paisa. Tax on the taxable value, each component
 * rounded to the paisa (CGST and SGST are half the rate each). Total rounded to the nearest rupee.
 */
export function computeTotals(lines: LineInput[], taxType: TaxType, gstRate: Value): Totals {
  const zero = new D(0);
  const amounts = lines.map((l): LineAmounts => {
    const gross = toPaise(new D(l.quantity).times(l.unitPrice));
    const discount = l.discountPct == null || l.discountPct === "" ? zero : toPaise(gross.times(l.discountPct).dividedBy(100));
    return { gross, discount, lineTotal: gross.minus(discount) };
  });
  const sum = (pick: (a: LineAmounts) => Decimal) => amounts.reduce((s, a) => s.plus(pick(a)), zero);
  const subtotal = sum((a) => a.gross);
  const discountTotal = sum((a) => a.discount);
  const taxableValue = sum((a) => a.lineTotal);

  const rate = new D(gstRate);
  const half = toPaise(taxableValue.times(rate).dividedBy(200));
  const cgst = taxType === "CGST_SGST" ? half : zero;
  const sgst = taxType === "CGST_SGST" ? half : zero;
  const igst = taxType === "IGST" ? toPaise(taxableValue.times(rate).dividedBy(100)) : zero;

  const exact = taxableValue.plus(cgst).plus(sgst).plus(igst);
  const total = exact.toDecimalPlaces(0, D.ROUND_HALF_UP);
  return {
    lines: amounts,
    subtotal,
    discountTotal,
    taxableValue,
    cgst,
    sgst,
    igst,
    roundOff: total.minus(exact),
    total,
    amountInWords: amountInWords(total),
  };
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

const upTo99 = (n: number) => (n < 20 ? ONES[n] : [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" "));
const upTo999 = (n: number) =>
  [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : "", upTo99(n % 100)].filter(Boolean).join(" ");

/** Indian grouping: 1,20,00,000 → "One Crore Twenty Lakh". Beyond 99 crore the crore count repeats the scheme. */
function words(n: number): string {
  if (n === 0) return "Zero";
  const crore = Math.floor(n / 1e7);
  const lakh = Math.floor(n / 1e5) % 100;
  const thousand = Math.floor(n / 1e3) % 100;
  const rest = n % 1000;
  return [
    crore ? `${words(crore)} Crore` : "",
    lakh ? `${upTo99(lakh)} Lakh` : "",
    thousand ? `${upTo99(thousand)} Thousand` : "",
    rest ? upTo999(rest) : "",
  ].filter(Boolean).join(" ");
}

/** "Rupees One Lakh Twenty Thousand Only"; paise when present ("… and Fifty Paise Only"). */
export function amountInWords(amount: Value): string {
  const v = toPaise(amount).abs();
  const rupees = v.floor().toNumber();
  const paise = v.minus(v.floor()).times(100).toNumber();
  return `Rupees ${words(rupees)}${paise ? ` and ${upTo99(paise)} Paise` : ""} Only`;
}

export const TAX_TYPE_LABELS: Record<TaxType, string> = {
  CGST_SGST: "CGST + SGST (intra-state)",
  IGST: "IGST (inter-state)",
  ZERO_RATED_EXPORT: "Zero-rated export",
};

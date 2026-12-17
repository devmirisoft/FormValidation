// Run: npx tsx --test tests/accounts.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { ageLedger, balanceOf, effectiveEntries, withRunningBalance, type LedgerLine } from "../src/modules/accounts/ageing";
import { isCommerciallyCleared } from "../src/modules/accounts/commercial-clearance";
import { amountInWords, computeTotals, placeOfSupply, taxTypeFor } from "../src/modules/accounts/gst";
import { financialYear, formatDocumentNumber } from "../src/modules/accounts/numbering";

const s = (d: { toFixed: (n: number) => string }) => d.toFixed(2);

test("intra-state: CGST + SGST at half the rate each", () => {
  const type = taxTypeFor({ type: "DOMESTIC", state: "Haryana" }, "Haryana");
  assert.equal(type, "CGST_SGST");
  const t = computeTotals([{ quantity: 1, unitPrice: "100000" }], type, 18);
  assert.deepEqual([s(t.taxableValue), s(t.cgst), s(t.sgst), s(t.igst), s(t.roundOff), s(t.total)],
    ["100000.00", "9000.00", "9000.00", "0.00", "0.00", "118000.00"]);
  assert.equal(t.amountInWords, "Rupees One Lakh Eighteen Thousand Only");
});

test("inter-state: IGST, line discounts, round off", () => {
  const type = taxTypeFor({ type: "DOMESTIC", state: "Punjab" }, "Haryana");
  assert.equal(type, "IGST");
  const t = computeTotals([
    { quantity: 2, unitPrice: "25000", discountPct: "10" },
    { quantity: 1, unitPrice: "1234.56", discountPct: null },
  ], type, "18");
  assert.deepEqual(t.lines.map((l) => [s(l.gross), s(l.discount), s(l.lineTotal)]), [["50000.00", "5000.00", "45000.00"], ["1234.56", "0.00", "1234.56"]]);
  assert.deepEqual([s(t.subtotal), s(t.discountTotal), s(t.taxableValue)], ["51234.56", "5000.00", "46234.56"]);
  assert.equal(s(t.igst), "8322.22"); // 8322.2208
  assert.deepEqual([s(t.cgst), s(t.sgst)], ["0.00", "0.00"]);
  assert.equal(s(t.total), "54557.00"); // 54556.78
  assert.equal(s(t.roundOff), "0.22");
});

test("export: zero-rated, total rounded both ways", () => {
  const type = taxTypeFor({ type: "INTERNATIONAL", state: "Cairo Governorate" }, "Haryana");
  assert.equal(type, "ZERO_RATED_EXPORT");
  const up = computeTotals([{ quantity: 1, unitPrice: "1234.56" }], type, 18);
  assert.deepEqual([s(up.cgst), s(up.sgst), s(up.igst), s(up.total), s(up.roundOff)], ["0.00", "0.00", "0.00", "1235.00", "0.44"]);
  const down = computeTotals([{ quantity: 1, unitPrice: "1234.49" }], type, 18);
  assert.deepEqual([s(down.total), s(down.roundOff)], ["1234.00", "-0.49"]);
  assert.equal(placeOfSupply({ type: "INTERNATIONAL", state: "Cairo Governorate", country: "Egypt" }, null), "Outside India (Egypt)");
  assert.equal(placeOfSupply({ type: "DOMESTIC", state: "Punjab", country: "India" }, "03"), "Punjab (03)");
});

test("rounding: each tax component to the paisa, half up, no float drift", () => {
  const t = computeTotals([{ quantity: 1, unitPrice: "1234.56" }], "CGST_SGST", 18);
  assert.deepEqual([s(t.cgst), s(t.sgst), s(t.total), s(t.roundOff)], ["111.11", "111.11", "1457.00", "0.22"]); // 111.1104 each
  const half = computeTotals([{ quantity: 1, unitPrice: "0.50" }], "CGST_SGST", 18);
  assert.equal(s(half.cgst), "0.05"); // 0.045 rounds up
  const floaty = computeTotals([{ quantity: "3", unitPrice: "0.1" }, { quantity: 1, unitPrice: "0.2" }], "IGST", 0);
  assert.equal(floaty.taxableValue.toString(), "0.5"); // 0.1 × 3 + 0.2 is 0.5000000000000001 in floats
  const qty = computeTotals([{ quantity: "2.5", unitPrice: "333.33", discountPct: "12.5" }], "IGST", 18);
  assert.deepEqual([s(qty.subtotal), s(qty.discountTotal), s(qty.taxableValue)], ["833.33", "104.17", "729.16"]);
});

test("amount in words, Indian format", () => {
  assert.equal(amountInWords(120000), "Rupees One Lakh Twenty Thousand Only");
  assert.equal(amountInWords(0), "Rupees Zero Only");
  assert.equal(amountInWords(101), "Rupees One Hundred One Only");
  assert.equal(amountInWords("1050.50"), "Rupees One Thousand Fifty and Fifty Paise Only");
  assert.equal(amountInWords(10000000), "Rupees One Crore Only");
  assert.equal(
    amountInWords(1234567890),
    "Rupees One Hundred Twenty Three Crore Forty Five Lakh Sixty Seven Thousand Eight Hundred Ninety Only",
  );
});

test("numbering: Indian financial year in IST", () => {
  assert.equal(financialYear(new Date("2026-12-16T10:00:00Z")), "2026-27");
  assert.equal(financialYear(new Date("2027-03-31T18:29:59Z")), "2026-27"); // 23:59 IST on 31 Mar
  assert.equal(financialYear(new Date("2027-03-31T18:30:00Z")), "2027-28"); // 00:00 IST on 1 Apr
  assert.equal(financialYear(new Date("2099-06-01T00:00:00Z")), "2099-00");
  assert.equal(formatDocumentNumber("QT", "2026-27", 1), "QT/2026-27/0001");
});

const line = (id: string, date: string, type: LedgerLine["type"], debit: number, credit: number, extra: Partial<LedgerLine> = {}): LedgerLine =>
  ({ id, date, dueDate: null, type, debit, credit, reversesId: null, ...extra });

test("ledger: balance, running balance, reversals", () => {
  const rows = [
    line("i1", "2026-08-01", "INVOICE", 10000, 0),
    line("p1", "2026-08-20", "PAYMENT", 0, 4000),
    line("i2", "2026-09-01", "INVOICE", 2500.5, 0),
    line("r2", "2026-09-02", "INVOICE", 0, 2500.5, { reversesId: "i2" }),
  ];
  assert.equal(s(balanceOf(rows)), "6000.00");
  assert.deepEqual(withRunningBalance(rows, 1000).map((r) => s(r.balance)), ["11000.00", "7000.00", "9500.50", "7000.00"]);
  assert.deepEqual(effectiveEntries(rows).map((r) => r.id), ["i1", "p1"]);
});

test("ageing: FIFO by invoice date, buckets by due date, overdue = invoices only", () => {
  const rows = [
    line("i2", "2026-10-01", "INVOICE", 20000, 0, { dueDate: "2026-10-31" }),
    line("i1", "2026-08-01", "INVOICE", 10000, 0, { dueDate: "2026-08-31" }),
    line("i3", "2026-12-01", "INVOICE", 5000, 0, { dueDate: "2026-12-31" }),
    line("p1", "2026-11-05", "PAYMENT", 0, 15000),
    line("x", "2026-11-06", "INVOICE", 7000, 0, { dueDate: "2026-07-01" }),
    line("rx", "2026-11-07", "INVOICE", 0, 7000, { reversesId: "x" }),
  ];
  const a = ageLedger(rows, "2026-12-16");
  assert.equal(s(a.balance), "20000.00");
  // i1 fully paid first; 5,000 of i2 paid; i3 not due yet.
  assert.deepEqual(a.open.map((o) => [o.id, s(o.unpaid), o.daysOverdue]), [["i2", "15000.00", 46], ["i3", "5000.00", -15]]);
  assert.deepEqual(Object.fromEntries(Object.entries(a.buckets).map(([k, v]) => [k, s(v)])),
    { notDue: "5000.00", d1_30: "0.00", d31_60: "15000.00", d61_90: "0.00", d90: "0.00" });
  assert.deepEqual([s(a.overdue.amount), a.overdue.count], ["15000.00", 1]);
  assert.equal(s(a.advance), "0.00");

  const paidAhead = ageLedger([line("i", "2026-01-01", "INVOICE", 100, 0, { dueDate: "2026-01-31" }), line("p", "2026-01-02", "PAYMENT", 0, 150)], "2026-12-16");
  assert.deepEqual([s(paidAhead.balance), s(paidAhead.advance), paidAhead.open.length, paidAhead.overdue.count], ["-50.00", "50.00", 0, 0]);
  // An overdue opening balance ages, but only invoices count as overdue invoices.
  const opening = ageLedger([line("o", "2026-01-01", "OPENING_BALANCE", 900, 0)], "2026-12-16");
  assert.deepEqual([s(opening.buckets.d90), opening.overdue.count], ["900.00", 0]);
});

test("commercially cleared (provisional rule)", () => {
  assert.equal(isCommerciallyCleared({ paymentTerms: "CREDIT", poAccepted: false, paid: 0, proformaTotal: 100 }), false);
  assert.equal(isCommerciallyCleared({ paymentTerms: "CREDIT", poAccepted: true, paid: 0, proformaTotal: null }), true);
  assert.equal(isCommerciallyCleared({ paymentTerms: "ADVANCE", poAccepted: true, paid: "99.99", proformaTotal: "100" }), false);
  assert.equal(isCommerciallyCleared({ paymentTerms: "ADVANCE", poAccepted: true, paid: "100", proformaTotal: "100" }), true);
  assert.equal(isCommerciallyCleared({ paymentTerms: "ADVANCE", poAccepted: true, paid: "500", proformaTotal: null }), false);
});

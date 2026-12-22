// Accounts inputs and labels. Pure: the client uses it for feedback, the server for enforcement.
import { z } from "zod";
import type {
  LedgerEntryType,
  PaymentMode,
  PaymentStatus,
  ProformaStatus,
  PurchaseOrderStatus,
  QuotationStatus,
} from "@/src/generated/prisma/enums";
import { isYmd } from "@/src/modules/reports/dates";
import { FILTER_TYPE_LABELS, INTEGRITY_TEST_LABELS, STUDIES, STUDY_LABELS, type IntegrityTest, type Study } from "@/src/modules/request-form/options";
import { reasonSchema, type RequestDraft } from "@/src/modules/request-form/schema";

export { issuesToErrors } from "@/src/modules/request-form/schema";
export { reasonSchema };

type Tone = "neutral" | "success" | "warning" | "danger";

export const QUOTATION_STATUS: Record<QuotationStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  SENT: { label: "Sent", tone: "warning" },
  ACCEPTED: { label: "Accepted", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
  REVISION_REQUESTED: { label: "Revision requested", tone: "warning" },
  SUPERSEDED: { label: "Superseded", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};
export const PROFORMA_STATUS: Record<ProformaStatus, { label: string; tone: Tone }> = {
  ISSUED: { label: "Issued", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};
export const PO_STATUS: Record<PurchaseOrderStatus, { label: string; tone: Tone }> = {
  SUBMITTED: { label: "Awaiting review", tone: "warning" },
  ACCEPTED: { label: "Accepted", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
};
export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; tone: Tone }> = {
  PENDING: { label: "Awaiting review", tone: "warning" },
  ACCEPTED: { label: "Accepted", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
};
export const PAYMENT_MODES = ["NEFT", "RTGS", "IMPS", "UPI", "CHEQUE", "DD", "WIRE", "OTHER"] as const satisfies readonly PaymentMode[];
export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  NEFT: "NEFT", RTGS: "RTGS", IMPS: "IMPS", UPI: "UPI", CHEQUE: "Cheque", DD: "Demand draft", WIRE: "Wire transfer", OTHER: "Other",
};
export const LEDGER_TYPE_LABELS: Record<LedgerEntryType, string> = {
  INVOICE: "Tax invoice",
  PAYMENT: "Payment",
  CREDIT_NOTE: "Credit note",
  ADJUSTMENT: "Adjustment",
  OPENING_BALANCE: "Opening balance",
};

/** Purchase orders are PDFs; payment proof may also be a photo. Checked again from the bytes on the server. */
export const MAX_ACCOUNTS_UPLOAD_BYTES = 20 * 1024 * 1024;

const id = z.string().min(1).max(64);
const text = (label: string, max: number) =>
  z.string({ error: `Enter the ${label}.` }).trim().min(1, `Enter the ${label}.`).max(max, `Use at most ${max} characters.`);
const optionalText = (max: number) =>
  z.string().trim().max(max, `Use at most ${max} characters.`).nullish().transform((v) => v || null);
const ymd = (what: string) =>
  z.string({ error: `Enter the ${what}.` }).refine((v) => isYmd(v), `Enter the ${what}.`);

/** Rupees as a decimal string with up to 2 decimals ("25000.50"). Stays a string: the server makes a Decimal of it. */
export const money = (label = "amount", opts: { allowZero?: boolean } = {}) =>
  z
    .string({ error: `Enter the ${label}.` })
    .trim()
    .transform((v) => v.replace(/,/g, ""))
    .refine((v) => v !== "", `Enter the ${label}.`)
    .refine((v) => /^\d{1,12}(\.\d{1,2})?$/.test(v), "Enter rupees with up to 2 decimals, e.g. 25000.50.")
    .refine((v) => opts.allowZero || Number(v) > 0, `The ${label} must be more than 0.`);

const quantity = z
  .string({ error: "Enter the quantity." })
  .trim()
  .refine((v) => /^\d{1,8}(\.\d{1,2})?$/.test(v) && Number(v) > 0, "Enter a quantity above 0, up to 2 decimals.");
const percent = z
  .string()
  .trim()
  .nullish()
  .transform((v) => v || null)
  .refine((v) => v === null || (/^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) <= 100), "Enter a discount from 0 to 100%.");

export const quotationLineSchema = z.object({
  description: text("description", 300),
  study: optionalText(40),
  filterSize: optionalText(100),
  quantity,
  unitPrice: money("unit price", { allowZero: true }),
  discountPct: percent,
});
export type QuotationLineInput = z.output<typeof quotationLineSchema>;

export const MAX_QUOTATION_LINES = 50;

/** A line as the builder edits it: every field a string. */
export type LineDraft = { description: string; study: string; filterSize: string; quantity: string; unitPrice: string; discountPct: string };

export const studyLabel = (key: string | null) =>
  key ? (STUDY_LABELS[key as Study] ?? INTEGRITY_TEST_LABELS[key as IntegrityTest] ?? key) : null;

/**
 * Builder prefill from the signed request: one line per study in form order, each integrity sub-test its own line,
 * with the filter sizes. Prices are left for staff to fill in.
 */
export function linesFromRequest(d: RequestDraft): LineDraft[] {
  const filter = [d.filter.membraneType, d.filter.filterType && FILTER_TYPE_LABELS[d.filter.filterType].toLowerCase()].filter(Boolean).join(", ");
  const line = (label: string, study: string): LineDraft => ({
    description: filter ? `${label} (${filter})` : label,
    study,
    filterSize: d.filter.sizes.join(", "),
    quantity: "1",
    unitPrice: "",
    discountPct: "",
  });
  return STUDIES.filter((s) => d.studies.selected.includes(s)).flatMap((s) =>
    s === "INTEGRITY" && d.studies.integrityTests.length
      ? d.studies.integrityTests.map((t) => line(`${STUDY_LABELS.INTEGRITY}: ${INTEGRITY_TEST_LABELS[t].toLowerCase()}`, t))
      : [line(STUDY_LABELS[s], s)],
  );
}

export const quotationSchema = z.object({
  projectId: id,
  /** Present when editing a draft. */
  quotationId: id.nullish(),
  validUntil: ymd("validity date"),
  terms: text("terms", 5000),
  internalNote: optionalText(2000),
  lines: z
    .array(quotationLineSchema)
    .min(1, "Add at least one line.")
    .max(MAX_QUOTATION_LINES, `Use at most ${MAX_QUOTATION_LINES} lines.`),
});
export type QuotationInput = z.input<typeof quotationSchema>;

export const decisionSchema = z
  .object({
    quotationId: id,
    decision: z.enum(["ACCEPT", "REJECT", "REVISION"]),
    comment: optionalText(1000),
  })
  .refine((d) => d.decision === "ACCEPT" || (d.comment?.length ?? 0) >= 3, {
    path: ["comment"],
    message: "Tell Omsons why (at least 3 characters).",
  });

export const reviewSchema = z
  .object({ id, decision: z.enum(["ACCEPT", "REJECT"]), note: optionalText(1000) })
  .refine((d) => d.decision === "ACCEPT" || (d.note?.length ?? 0) >= 3, {
    path: ["note"],
    message: "Enter a reason (at least 3 characters).",
  });

export const purchaseOrderSchema = z.object({
  projectId: id,
  poNumber: text("PO number", 60),
  poDate: ymd("PO date"),
  amount: money("PO amount"),
});

export const paymentSchema = z.object({
  projectId: id.nullish().or(z.literal("").transform(() => null)),
  amount: money("amount paid"),
  paidOn: ymd("payment date"),
  mode: z.enum(PAYMENT_MODES, { error: "Choose how you paid." }),
  reference: text("UTR, cheque or reference number", 60),
});

export const taxInvoiceSchema = z.object({
  customerId: id,
  projectId: id.nullish().or(z.literal("").transform(() => null)),
  reference: text("tax invoice number", 60),
  date: ymd("invoice date"),
  amount: money("invoice amount"),
  narration: optionalText(300),
});

export const adjustmentSchema = z.object({
  customerId: id,
  type: z.enum(["ADJUSTMENT", "CREDIT_NOTE", "OPENING_BALANCE"]),
  side: z.enum(["DEBIT", "CREDIT"]),
  date: ymd("entry date"),
  amount: money(),
  reference: optionalText(60),
  reason: reasonSchema,
});

export const reverseSchema = z.object({ entryId: id, reason: reasonSchema });

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export const companySettingsSchema = z.object({
  legalName: text("legal name", 200),
  address: text("address", 500),
  state: text("state", 100),
  gstin: z.string().trim().toUpperCase().refine((v) => GSTIN_RE.test(v), "Enter a valid 15-character GSTIN."),
  pan: z.string().trim().toUpperCase().refine((v) => PAN_RE.test(v), "Enter a valid 10-character PAN."),
  email: z.email("Enter a valid email address.").trim().toLowerCase().max(254),
  phone: text("phone number", 40),
  bankName: text("bank name", 100),
  accountName: text("account name", 200),
  accountNumber: z.string().trim().refine((v) => /^[0-9]{6,20}$/.test(v), "Enter 6 to 20 digits."),
  ifsc: z.string().trim().toUpperCase().refine((v) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v), "Enter a valid 11-character IFSC, e.g. SBIN0001234."),
  branch: text("branch", 200),
  swift: optionalText(11),
  defaultTerms: text("default terms", 5000),
  sacCode: z.string().trim().refine((v) => /^[0-9]{6}$/.test(v), "Enter the 6-digit SAC."),
  gstRate: z.string().trim().refine((v) => /^\d{1,2}(\.\d{1,2})?$/.test(v) && Number(v) <= 28, "Enter a rate from 0 to 28%."),
  quotationValidityDays: z.coerce.number({ error: "Enter whole days." }).int("Enter whole days.").min(1, "Enter 1 to 365 days.").max(365, "Enter 1 to 365 days."),
  lutNumber: optionalText(60),
});
export type CompanySettingsInput = z.input<typeof companySettingsSchema>;

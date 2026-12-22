import { z } from "zod";
import {
  COUNTRIES,
  CUSTOMER_TYPES,
  DESIGNATIONS,
  DOCUMENT_TYPES,
  INDIAN_STATES,
  PAYMENT_TERMS,
  gstCodeFor,
} from "./options";

// Pure module: the client uses it for live feedback, the server for enforcement.

export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const E164_RE = /^\+[1-9][0-9]{6,14}$/;
/** Domestic customers' contacts: +91 and a 10-digit mobile number. International ones keep any E.164 number. */
export const INDIAN_PHONE_RE = /^\+91[0-9]{10}$/;
export const INDIAN_PHONE_MESSAGE = "Enter the 10-digit mobile number after +91.";
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;

/** Trimmed optional text: "", null and undefined all become null. */
const optionalText = (max: number) =>
  z
    .preprocess((v) => (v == null ? "" : v), z.string().trim().max(max, `Use at most ${max} characters.`))
    .transform((v) => (v === "" ? null : v));
const requiredText = (message: string, max: number) =>
  z.string({ error: message }).trim().min(1, message).max(max, `Use at most ${max} characters.`);
const upper = (max: number) => optionalText(max).transform((v) => v?.toUpperCase() ?? null);

const customerShape = z.object({
  /** ADMIN-only override; otherwise generated. */
  customerCode: upper(20).pipe(
    z
      .string()
      .regex(/^[A-Z0-9][A-Z0-9-]{2,19}$/, "Use 3–20 letters, numbers or dashes, e.g. OMC-0042.")
      .nullable(),
  ),
  name: z.string({ error: "Enter the company name." }).trim().min(2, "Use at least 2 characters.").max(200, "Use at most 200 characters."),
  type: z.enum(CUSTOMER_TYPES, { error: "Choose domestic or international." }),
  gstin: upper(15),
  pan: upper(10),
  addressLine1: requiredText("Enter the address.", 200),
  addressLine2: optionalText(200),
  city: requiredText("Enter the city.", 100),
  state: requiredText("Enter the state or region.", 100),
  country: optionalText(100),
  postalCode: requiredText("Enter the postal code.", 20),
  paymentTerms: z.enum(PAYMENT_TERMS, { error: "Choose credit or advance." }),
  /** Rupees as a decimal string; Prisma stores it as Decimal. */
  creditLimit: optionalText(20),
  creditDays: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().nullable()),
  remarks: optionalText(5000),
  assignedStaffId: requiredText("Choose who this customer is assigned to.", 64),
});

type CustomerShape = z.output<typeof customerShape>;

function checkCustomer(c: CustomerShape, ctx: z.RefinementCtx) {
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });

  if (c.type === "DOMESTIC") {
    const stateCode = gstCodeFor(c.state);
    if (!stateCode) issue("state", "Choose a state or union territory.");
    if (!c.gstin) issue("gstin", "Enter the GSTIN.");
    else if (!GSTIN_RE.test(c.gstin)) issue("gstin", "Enter a valid 15-character GSTIN, e.g. 27AABCU9603R1ZM.");
    else if (stateCode && c.gstin.slice(0, 2) !== stateCode) {
      issue("gstin", `This GSTIN is registered in state code ${c.gstin.slice(0, 2)}, but ${c.state} is ${stateCode}. Check the GSTIN or the state.`);
    }
    if (!c.pan) issue("pan", "Enter the PAN.");
    else if (!PAN_RE.test(c.pan)) issue("pan", "Enter a valid 10-character PAN, e.g. AABCU9603R.");
    else if (c.gstin && GSTIN_RE.test(c.gstin) && c.pan !== c.gstin.slice(2, 12)) {
      issue("pan", `PAN must match characters 3–12 of the GSTIN (${c.gstin.slice(2, 12)}).`);
    }
    if (!/^[0-9]{6}$/.test(c.postalCode)) issue("postalCode", "Enter a 6-digit PIN code.");
  } else if (!c.country || !COUNTRIES.includes(c.country)) {
    issue("country", "Choose a country.");
  }

  if (c.paymentTerms === "CREDIT") {
    if (!c.creditLimit) issue("creditLimit", "Enter the credit limit.");
    else if (!/^[0-9]{1,12}(\.[0-9]{1,2})?$/.test(c.creditLimit) || Number(c.creditLimit) <= 0) {
      issue("creditLimit", "Enter an amount in rupees greater than 0, e.g. 500000.");
    }
    if (c.creditDays == null) issue("creditDays", "Enter the credit period in days.");
    else if (!Number.isInteger(c.creditDays) || c.creditDays < 1 || c.creditDays > 365) {
      issue("creditDays", "Enter whole days from 1 to 365.");
    }
  }
}

/** Fields hidden by the form are stored null; domestic country is always India. */
function normalizeCustomer<T extends CustomerShape>(c: T): T {
  const domestic = c.type === "DOMESTIC";
  const credit = c.paymentTerms === "CREDIT";
  return {
    ...c,
    country: domestic ? "India" : c.country,
    gstin: domestic ? c.gstin : null,
    pan: domestic ? c.pan : null,
    // Canonical form ("500000.5") so it compares equal to the stored Decimal's toString().
    creditLimit: credit && c.creditLimit ? String(Number(c.creditLimit)) : null,
    creditDays: credit ? c.creditDays : null,
  };
}

export const contactSchema = z
  .object({
    /** Present for an existing contact. */
    id: z.string().min(1).optional(),
    name: z.string({ error: "Enter the contact's name." }).trim().min(2, "Use at least 2 characters.").max(120, "Use at most 120 characters."),
    designation: z.enum(DESIGNATIONS, { error: "Choose a designation." }),
    designationOther: optionalText(80),
    phone: z.preprocess(
      (v) => (typeof v === "string" ? v.replace(/[\s().-]/g, "") : v),
      z.string({ error: "Enter a phone number." }).regex(E164_RE, "Enter the number with its country code, e.g. +91 98765 43210."),
    ),
    email: z.string({ error: "Enter an email address." }).trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
    isDecisionMaker: z.boolean().default(false),
  })
  .superRefine((c, ctx) => {
    if (c.designation === "OTHER" && !c.designationOther) {
      ctx.addIssue({ code: "custom", path: ["designationOther"], message: "Describe the designation." });
    }
  })
  .transform((c) => ({ ...c, designationOther: c.designation === "OTHER" ? c.designationOther : null }));

export type ContactInput = z.output<typeof contactSchema>;

/** Active contacts in priority order (index 0 = priority 1). */
export const contactsSchema = z
  .array(contactSchema)
  .min(1, "Add at least one contact.")
  .max(50)
  .superRefine((list, ctx) => {
    const seen = new Map<string, number>();
    list.forEach((c, i) => {
      if (seen.has(c.email)) {
        ctx.addIssue({ code: "custom", path: [i, "email"], message: "Another contact already uses this email." });
      }
      seen.set(c.email, i);
    });
  });

export const customerSchema = customerShape.superRefine(checkCustomer).transform(normalizeCustomer);
export type CustomerInput = z.output<typeof customerSchema>;

const withContacts = customerShape.extend({
  contacts: contactsSchema,
  /** Set when the user chose "Save anyway" after a warning (similar name). */
  confirmWarnings: z.boolean().default(false),
});
function checkContactPhones(c: z.output<typeof withContacts>, ctx: z.RefinementCtx) {
  if (c.type !== "DOMESTIC") return;
  c.contacts.forEach((x, i) => {
    if (!INDIAN_PHONE_RE.test(x.phone)) ctx.addIssue({ code: "custom", path: ["contacts", i, "phone"], message: INDIAN_PHONE_MESSAGE });
  });
}

export const customerCreateSchema = withContacts.superRefine(checkCustomer).superRefine(checkContactPhones).transform(normalizeCustomer);
export const customerUpdateSchema = withContacts
  .extend({ id: z.string().min(1) })
  .superRefine(checkCustomer)
  .superRefine(checkContactPhones)
  .transform(normalizeCustomer);
export type CustomerCreateInput = z.output<typeof customerCreateSchema>;

const ymd = z
  .preprocess((v) => (v === "" || v == null ? null : v), z.iso.date("Enter a valid date.").nullable())
  .transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null));

export const documentSchema = z
  .object({
    customerId: z.string().min(1),
    type: z.enum(DOCUMENT_TYPES, { error: "Choose a document type." }),
    title: requiredText("Enter a title.", 200),
    signedOn: ymd,
    validUntil: ymd,
  })
  .refine((d) => !d.signedOn || !d.validUntil || d.validUntil >= d.signedOn, {
    path: ["validUntil"],
    message: "Valid until can't be before the signing date.",
  });

/** Fields a customer may ask to change. Business terms and assignment stay with Omsons. */
export const CUSTOMER_CHANGE_FIELDS = [
  "name",
  "addressLine1",
  "addressLine2",
  "city",
  "state",
  "country",
  "postalCode",
  "gstin",
  "pan",
] as const;
export const CONTACT_CHANGE_FIELDS = ["name", "designation", "designationOther", "phone", "email"] as const;

export const CUSTOMER_CHANGE_ENTITIES = ["Customer", "CustomerContact"] as const;

export const changeRequestSchema = z.object({
  entity: z.enum(CUSTOMER_CHANGE_ENTITIES),
  entityId: z.string().min(1),
  values: z.record(z.string(), z.string().max(5000)),
});

/** { field: { from, to } } stored on PendingChange. */
export type FieldDiff = Record<string, { from: string | null; to: string | null }>;

export const deactivateSchema = z.object({
  id: z.string().min(1),
  reason: z.string({ error: "Enter a reason." }).trim().min(3, "Enter a reason (at least 3 characters).").max(500),
});

const SUFFIXES = new Set(["pvt", "private", "ltd", "limited", "llp", "inc", "co", "company", "corp", "corporation", "the", "plc", "llc", "gmbh"]);

/** Comparable company name: lowercase words without punctuation or legal suffixes. */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter((w) => w && !SUFFIXES.has(w))
    .join("");
}

// ponytail: exact/containment match on normalised names; use pg_trgm similarity if typos need catching.
export function isSimilarName(a: string, b: string): boolean {
  const [x, y] = [nameKey(a), nameKey(b)].sort((p, q) => p.length - q.length);
  if (!x) return false;
  return x === y || (x.length >= 6 && y.includes(x));
}

export const stateNames = INDIAN_STATES.map((s) => s.name);

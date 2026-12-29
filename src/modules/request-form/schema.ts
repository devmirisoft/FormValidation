import { z } from "zod";
import {
  CYCLE_OPTIONS,
  FILTER_SIZES,
  FILTER_TYPES,
  FILTER_TYPE_LABELS,
  GAMMA_DOSES,
  GAS_TYPES,
  INTEGRITY_TESTS,
  MAX_COMPONENTS,
  MAX_SIGNATORIES,
  PORE_SIZES,
  STERILIZATION_METHODS,
  STUDIES,
  UNITS,
  isQsUnit,
  type SectionKey,
} from "./options";

// Pure module: the client uses it for live feedback, the server for enforcement.
// draftSchema checks shape and types only, so a half-filled form always saves.
// submitSchema adds every rule of File B on top and normalises fields hidden by the form.

/** Trimmed text; "" becomes null. */
const text = (max?: number) =>
  (max ? z.string().trim().max(max, `Use at most ${max} characters.`) : z.string().trim())
    .nullable()
    .default(null)
    .transform((v) => v || null);
const num = z.number({ error: "Enter a number." }).finite("Enter a number.").nullable().default(null);
const choice = <T extends readonly [string, ...string[]]>(values: T) => z.enum(values).nullable().default(null);

const fileRef = z.object({ id: z.string().min(1).max(64), name: z.string().max(255), size: z.number().int().nonnegative() });
export type FileRef = z.infer<typeof fileRef>;

/** The customer as it was when the revision was submitted. Filled by the server, never by the client. */
const customerSnapshot = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  address: z.string(),
  salesRep: z.object({ name: z.string(), level: z.string().nullable() }).nullable(),
});
export type CustomerSnapshot = z.infer<typeof customerSnapshot>;

const range = z.object({ min: num, max: num }).prefault({});
const timeParts = z.object({ hours: num, minutes: num });
export type TimeParts = z.output<typeof timeParts>;

function totalMinutes(parts: TimeParts | undefined, stored: number | null) {
  if (!parts) return stored;
  if (parts.hours == null && parts.minutes == null) return null;
  const total = (parts.hours ?? 0) * 60 + (parts.minutes ?? 0);
  return Number.isFinite(total) ? total : null;
}

const timeRange = z.object({ min: num, max: num, minParts: timeParts.optional(), maxParts: timeParts.optional() })
  .prefault({})
  .transform((time) => ({
    ...time,
    min: totalMinutes(time.minParts, time.min),
    max: totalMinutes(time.maxParts, time.max),
  }));

const component = z.object({ name: text(200), value: num, unit: choice(UNITS) });
const signatory = z.object({
  name: text(120),
  designation: text(120),
  email: z.string().trim().toLowerCase().max(254).nullable().default(null).transform((v) => v || null),
  /** Set when picked from the customer's contacts. */
  contactId: z.string().max(64).nullable().default(null),
  /** Optional picture of the signature. Shown beside the name; the emailed code is still what signs. */
  signature: fileRef.nullable().default(null),
});

export const draftSchema = z.object({
  customer: customerSnapshot.nullable().default(null),
  studies: z
    .object({
      selected: z.array(z.enum(STUDIES)).default([]),
      integrityTests: z.array(z.enum(INTEGRITY_TESTS)).default([]),
      remarks: text(),
    })
    .prefault({}),
  filter: z
    .object({
      /** A built-in MEMBRANE_TYPES label or a CustomOption value (checked on the server at submit). */
      membraneType: text(60),
      poreSizes: z.array(z.enum(PORE_SIZES)).default([]),
      filterType: choice(FILTER_TYPES),
      sizes: z.array(z.string().max(20)).max(20).default([]),
      catNo: text(100),
      sterilization: choice(STERILIZATION_METHODS),
      autoclaveTempC: num,
      autoclaveTimeMin: num,
      gammaDoseKGy: z.literal(GAMMA_DOSES).nullable().default(null),
      cycles: z.array(z.enum(CYCLE_OPTIONS)).default([]),
      otherCycles: num,
    })
    .prefault({}),
  product: z
    .object({
      name: text(200),
      components: z.array(component).max(MAX_COMPONENTS).default([]),
      ph: num,
      storageTempC: num,
      specificInfo: text(),
      unprepared: z.boolean().default(false),
      manufacturingText: text(),
      manufacturingFile: fileRef.nullable().default(null),
    })
    .prefault({}),
  filtration: z
    .object({
      /** Minutes. */
      time: timeRange,
      temperatureC: range,
      pressurePsi: range,
      flowRateMlMin: range,
      gasType: choice(GAS_TYPES),
    })
    .prefault({}),
  disposition: z.object({ text: text(), file: fileRef.nullable().default(null) }).prefault({}),
  signatories: z.array(signatory).max(MAX_SIGNATORIES, `Add at most ${MAX_SIGNATORIES} signatories.`).default([]),
});

export type RequestDraft = z.output<typeof draftSchema>;
export type ComponentRow = RequestDraft["product"]["components"][number];
export type SignatoryRow = RequestDraft["signatories"][number];

const twoDecimals = (n: number) => /^-?\d+(\.\d{1,2})?$/.test(String(n));
const EMAIL = z.email();

function checkSubmit(d: RequestDraft, ctx: z.RefinementCtx) {
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });

  if (!d.customer) issue(["customer"], "Choose the customer.");

  const s = d.studies;
  const integrity = s.selected.includes("INTEGRITY");
  if (s.selected.length === 0) issue(["studies", "selected"], "Select at least one study.");
  if (integrity && s.integrityTests.length === 0) {
    issue(["studies", "integrityTests"], "Choose bubble point test, diffusion flow test or both.");
  }
  if (!integrity && s.integrityTests.length > 0) issue(["studies", "integrityTests"], "Tick integrity study to choose its tests.");

  const f = d.filter;
  if (!f.membraneType) issue(["filter", "membraneType"], "Choose the type of membrane.");
  if (f.poreSizes.length === 0) issue(["filter", "poreSizes"], "Choose at least one pore size.");
  if (!f.filterType) issue(["filter", "filterType"], "Choose the type of filter.");
  if (f.sizes.length === 0) issue(["filter", "sizes"], "Choose at least one size.");
  else if (f.filterType && f.sizes.some((x) => !FILTER_SIZES[f.filterType!].includes(x))) {
    issue(["filter", "sizes"], `Choose sizes available for a ${FILTER_TYPE_LABELS[f.filterType].toLowerCase()}.`);
  }
  if (!f.sterilization) issue(["filter", "sterilization"], "Choose the sterilization condition.");
  if (f.sterilization === "AUTOCLAVE") {
    if (f.autoclaveTempC == null) issue(["filter", "autoclaveTempC"], "Enter the autoclave temperature.");
    else if (f.autoclaveTempC <= 0 || f.autoclaveTempC > 200) issue(["filter", "autoclaveTempC"], "Enter a temperature from 1 to 200 °C.");
    if (f.autoclaveTimeMin == null) issue(["filter", "autoclaveTimeMin"], "Enter the autoclave time.");
    else if (!Number.isInteger(f.autoclaveTimeMin) || f.autoclaveTimeMin < 1 || f.autoclaveTimeMin > 1440) {
      issue(["filter", "autoclaveTimeMin"], "Enter whole minutes from 1 to 1,440.");
    }
    if (f.cycles.length === 0) issue(["filter", "cycles"], "Select at least one number of cycles.");
    if (f.cycles.includes("OTHER")) {
      if (f.otherCycles == null) issue(["filter", "otherCycles"], "Enter the number of cycles.");
      else if (!Number.isInteger(f.otherCycles) || f.otherCycles < 1 || f.otherCycles > 999) {
        issue(["filter", "otherCycles"], "Enter a whole number from 1 to 999.");
      }
    }
  }
  if (f.sterilization === "GAMMA" && f.gammaDoseKGy == null) issue(["filter", "gammaDoseKGy"], "Choose 25 kGy or 50 kGy.");

  const p = d.product;
  if (!p.name) issue(["product", "name"], "Enter the name of the test product.");
  if (p.components.length === 0) issue(["product", "components"], "Add at least one component.");
  p.components.forEach((c, i) => {
    if (!c.name) issue(["product", "components", i, "name"], "Enter the component name.");
    if (!isQsUnit(c.unit) && (c.value == null || c.value < 0)) issue(["product", "components", i, "value"], "Enter a value of 0 or more.");
    if (!c.unit) issue(["product", "components", i, "unit"], "Choose the units.");
  });
  if (p.ph == null) issue(["product", "ph"], "Enter the pH of the test product.");
  else if (p.ph < 0 || p.ph > 14 || !twoDecimals(p.ph)) issue(["product", "ph"], "Enter a pH from 0 to 14, with up to 2 decimals.");
  if (p.storageTempC == null) issue(["product", "storageTempC"], "Enter the storage temperature.");
  else if (p.storageTempC < -80 || p.storageTempC > 60) issue(["product", "storageTempC"], "Enter a temperature from −80 to 60 °C.");
  if (p.unprepared && !p.manufacturingText && !p.manufacturingFile) {
    issue(["product", "manufacturingText"], "Write the manufacturing procedure or attach a file.");
  }

  const t = d.filtration;
  for (const bound of ["min", "max"] as const) {
    const parts = t.time[`${bound}Parts`];
    if (parts?.hours != null && (!Number.isSafeInteger(parts.hours) || parts.hours < 0)) {
      issue(["filtration", "time", bound], "Enter a non-negative whole number of hours.");
    }
    if (parts?.minutes != null && (!Number.isInteger(parts.minutes) || parts.minutes < 0 || parts.minutes > 59)) {
      issue(["filtration", "time", bound], "Enter whole minutes from 0 to 59.");
    }
    if (!parts && t.time[bound] != null && !Number.isSafeInteger(t.time[bound])) {
      issue(["filtration", "time", bound], "Enter a whole number of minutes.");
    }
  }
  for (const key of ["time", "temperatureC", "pressurePsi", "flowRateMlMin"] as const) {
    const { min, max } = t[key];
    if (min == null) issue(["filtration", key, "min"], "Enter the minimum.");
    else if (min < 0) issue(["filtration", key, "min"], "Enter 0 or more.");
    if (max == null) issue(["filtration", key, "max"], "Enter the maximum.");
    else if (max < 0) issue(["filtration", key, "max"], "Enter 0 or more.");
    else if (min != null && max < min) issue(["filtration", key, "max"], "The maximum can't be below the minimum.");
  }
  if (!t.gasType) issue(["filtration", "gasType"], "Choose the gas type.");

  if (!d.disposition.text && !d.disposition.file) {
    issue(["disposition", "text"], "Write the drug disposition procedure or attach a PDF.");
  }

  if (d.signatories.length === 0) issue(["signatories"], "Add at least one signatory.");
  const seen = new Set<string>();
  d.signatories.forEach((x, i) => {
    if (!x.name) issue(["signatories", i, "name"], "Enter the name.");
    if (!x.designation) issue(["signatories", i, "designation"], "Enter the designation.");
    if (!x.email) issue(["signatories", i, "email"], "Enter the email address.");
    else if (!EMAIL.safeParse(x.email).success) issue(["signatories", i, "email"], "Enter a valid email address.");
    else if (seen.has(x.email)) issue(["signatories", i, "email"], "Another signatory already uses this email.");
    if (x.email) seen.add(x.email);
  });
}

/** Clears values the form hides, so a submitted snapshot never carries contradictory fields. */
function normalize(d: RequestDraft): RequestDraft {
  const { studies: s, filter: f, product: p } = d;
  return {
    ...d,
    filtration: { ...d.filtration, time: { min: d.filtration.time.min, max: d.filtration.time.max } },
    studies: { ...s, integrityTests: s.selected.includes("INTEGRITY") ? s.integrityTests : [] },
    filter: {
      ...f,
      autoclaveTempC: f.sterilization === "AUTOCLAVE" ? f.autoclaveTempC : null,
      autoclaveTimeMin: f.sterilization === "AUTOCLAVE" ? f.autoclaveTimeMin : null,
      gammaDoseKGy: f.sterilization === "GAMMA" ? f.gammaDoseKGy : null,
      cycles: f.sterilization === "AUTOCLAVE" ? f.cycles : [],
      otherCycles: f.sterilization === "AUTOCLAVE" && f.cycles.includes("OTHER") ? f.otherCycles : null,
    },
    product: {
      ...p,
      components: p.components.map((c) => (isQsUnit(c.unit) ? { ...c, value: null } : c)),
      manufacturingText: p.unprepared ? p.manufacturingText : null,
      manufacturingFile: p.unprepared ? p.manufacturingFile : null,
    },
  };
}

/**
 * Everything a submitted revision must satisfy. Its output is the snapshot stored on RequestRevision.data.
 * Guarantees beyond the types: customer is set; conditional fields (autoclave, gamma, other cycles,
 * integrity tests, manufacturing procedure) are non-null exactly when their condition holds;
 * a component's value is null exactly when its unit is q.s. (isQsUnit).
 */
export const submitSchema = draftSchema.superRefine(checkSubmit).transform(normalize);

/** A submitted request form. Protocol generation reads this; keep it stable (bump SCHEMA_VERSION on change). */
export type RequestFormData = z.infer<typeof submitSchema>;

/** Zod issues → { "filter.sizes": message }, first message per path. */
export function issuesToErrors(issues: readonly z.core.$ZodIssue[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) out[i.path.join(".")] ??= i.message;
  return out;
}

export const sectionOf = (path: string) => path.split(".")[0] as SectionKey;

/** DOM id for a field path: "product.components.0.unit" → "product-components-0-unit". */
export const fieldId = (path: string) => path.replaceAll(".", "-");

export const reasonSchema = z
  .string({ error: "Enter a reason." })
  .trim()
  .min(3, "Enter a reason (at least 3 characters).")
  .max(1000, "Use at most 1,000 characters.");

export const customOptionSchema = z.object({
  field: z.literal("membraneType"),
  value: z.string({ error: "Enter a name." }).trim().min(2, "Use at least 2 characters.").max(60, "Use at most 60 characters.")
    .refine((value) => value !== "+ Add", "Choose a name for the membrane type."),
});

/** Draft data as stored, or an empty draft if it can't be read (e.g. an older schema version). */
export function readDraft(data: unknown): RequestDraft {
  const parsed = draftSchema.safeParse(data);
  return parsed.success ? parsed.data : draftSchema.parse({});
}

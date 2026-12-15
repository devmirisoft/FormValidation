// Shared report types. Pure (no Prisma, no DB): safe in client components.
import type { Role } from "@/src/generated/prisma/enums";

/**
 * Modules reports read from that aren't built yet. Their measures, dimensions and date bases are declared
 * `pending` and come back as null, and the UI says "Available once {module} is live" instead of a fake 0.
 * When a module ships, replace `pending` with real SQL in measures.ts / dimensions.ts.
 */
export const PENDING_MODULES = {
  accounts: "Accounts",
  validationProcess: "Validation Process",
  finalClosure: "Final Closure",
} as const;
export type PendingModule = keyof typeof PENDING_MODULES;

/** "Available once Accounts is live", "Available once Validation Process and Final Closure are live". */
export function availableOnce(modules: readonly PendingModule[]): string {
  // Always in PENDING_MODULES order, so the same modules read the same everywhere.
  const names = (Object.keys(PENDING_MODULES) as PendingModule[]).filter((m) => modules.includes(m)).map((m) => PENDING_MODULES[m]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return `Available once ${list} ${names.length > 1 ? "are" : "is"} live`;
}

/** A label inside a sentence: "Drug name" → "drug name", but "PO value" keeps its acronym. */
export const lowerFirst = (s: string) => s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

export type DimensionId =
  | "month"
  | "year"
  | "dealer"
  | "drugName"
  | "state"
  | "region"
  | "city"
  | "stage"
  | "outcome"
  | "assignedStaff"
  | "filterType"
  | "study"
  | "valueBand"
  | "ageingBucket";

export type MeasureId =
  | "projects"
  | "active"
  | "closed"
  | "passed"
  | "failed"
  | "passRate"
  | "avgTurnaroundDays"
  | "quotedValue"
  | "poValue"
  | "receivedValue"
  | "outstanding";

export type DateBasisId = "submitted" | "closure" | "po";

/** Measure values of one row; null = not available yet (pending module), never a stand-in 0. */
export type MeasureValues = Partial<Record<MeasureId, number | null>>;

export type ReportSection = "time" | "dealers" | "outcomes" | "geography" | "finance" | "operations";

/** QC Head works on validations, not commercials: no money measures or money reports, enforced by the engine. */
export const canSeeMoney = (role: Role): boolean => role !== "QC_HEAD";

/** "No value" group key in URLs, e.g. projects without a test product name. */
export const NONE = "~none";

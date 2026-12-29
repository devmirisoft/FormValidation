// Every list and label of the filter validation request form (File B). Pure: safe in client components.
import type { ProjectStage, RequestStatus } from "@/src/generated/prisma/enums";
import { STAGE_LABELS as OPEN_STAGE_LABELS } from "@/src/modules/dashboard/admin/types";

export const SCHEMA_VERSION = 4;
/** Server-enforced upload limit for attachments (shown as "100 MB"). */
export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
export const MAX_SIGNATORIES = 3;
export const MAX_COMPONENTS = 100;

export const SECTIONS = [
  { key: "customer", nav: "Customer", title: "Details of the customer", description: "Who the validation is for. Taken from the customer master." },
  { key: "studies", nav: "Studies", title: "Selection of the studies to be validated", description: "Tick mark on the studies to be performed under Process Specific Validation." },
  { key: "filter", nav: "Filter", title: "Details of filter to be used for filtration", description: "Membrane, pore size, filter type and size, and how the filter is sterilized." },
  { key: "product", nav: "Test product", title: "Details of the test product to be validated", description: "Composition and properties of the drug or test product." },
  { key: "filtration", nav: "Filtration", title: "Parameters for filtration", description: "Minimum and maximum process conditions. The maximum can't be below the minimum." },
  { key: "disposition", nav: "Drug disposition", title: "Drug disposition procedure", description: "How the remaining drug is disposed of. Write it, attach a PDF, or both." },
  { key: "signatories", nav: "Signatories", title: "Signatories (customer)", description: "One to three people who sign by email with a one-time code once Omsons approves the request." },
] as const;
export type SectionKey = (typeof SECTIONS)[number]["key"];
export const sectionAnchor = (key: SectionKey) => `section-${key}`;

export const STUDIES = ["ADSORPTION", "PHYSICOCHEMICAL", "THROUGHPUT", "BACTERIAL_RETENTION", "EXTRACTABLE", "INTEGRITY"] as const;
export type Study = (typeof STUDIES)[number];
export const STUDY_LABELS: Record<Study, string> = {
  ADSORPTION: "Adsorption study",
  PHYSICOCHEMICAL: "Physicochemical compatibility study",
  THROUGHPUT: "Throughput study",
  BACTERIAL_RETENTION: "Bacterial retention study",
  EXTRACTABLE: "Extractable study",
  INTEGRITY: "Integrity study",
};

export const INTEGRITY_TESTS = ["BUBBLE_POINT", "DIFFUSION_FLOW"] as const;
export type IntegrityTest = (typeof INTEGRITY_TESTS)[number];
export const INTEGRITY_TEST_LABELS: Record<IntegrityTest, string> = {
  BUBBLE_POINT: "Bubble point test",
  DIFFUSION_FLOW: "Diffusion flow test",
};

/** Built-in membrane types. Users add more through CustomOption (field "membraneType"). Stored as the label. */
export const MEMBRANE_TYPES = [
  "PES – Hydrophilic",
  "PVDF – Hydrophilic",
  "PVDF – Hydrophobic",
  "PTFE – Hydrophobic",
  "PTFE – Hydrophilic",
  "NYLON – Hydrophilic",
] as const;
export const CUSTOM_OPTION_FIELDS = ["membraneType"] as const;

export const PORE_SIZES = ["0.2 µm", "0.45 µm", "0.8 µm"] as const;
export type PoreSize = (typeof PORE_SIZES)[number];
/** Pore sizes Omsons recommends for a study; studies not listed have no recommendation. */
const RECOMMENDED_PORE_SIZES: Partial<Record<Study, readonly PoreSize[]>> = {
  ADSORPTION: ["0.2 µm", "0.45 µm"],
  BACTERIAL_RETENTION: ["0.2 µm"],
  EXTRACTABLE: ["0.2 µm", "0.45 µm"],
};
/** Recommended if any of the selected studies recommends it. */
export const isRecommendedPoreSize = (size: PoreSize, studies: readonly Study[]) =>
  studies.some((s) => RECOMMENDED_PORE_SIZES[s]?.includes(size) ?? false);

export const FILTER_TYPES = ["CAPSULE", "CARTRIDGE", "MEMBRANE"] as const;
export type FilterType = (typeof FILTER_TYPES)[number];
export const FILTER_TYPE_LABELS: Record<FilterType, string> = { CAPSULE: "Capsule", CARTRIDGE: "Cartridge", MEMBRANE: "Membrane" };
/** Sizes depend on the filter type (File B red text). */
export const FILTER_SIZES: Record<FilterType, readonly string[]> = {
  MEMBRANE: ["293 mm"],
  CAPSULE: ['1"', '2"', '5" large', '5" mini', '10"', '10" large', '20"', '30"'],
  CARTRIDGE: ['2.5"', '5"', '10"', '20"', '30"'],
};

export const STERILIZATION_METHODS = ["AUTOCLAVE", "GAMMA", "EO"] as const;
export type SterilizationMethod = (typeof STERILIZATION_METHODS)[number];
export const STERILIZATION_LABELS: Record<SterilizationMethod, string> = {
  AUTOCLAVE: "Autoclave",
  GAMMA: "Gamma",
  EO: "EO sterilized",
};
export const GAMMA_DOSES = [25, 50] as const;

export const CYCLE_OPTIONS = ["1", "5", "10", "25", "OTHER"] as const;
export type CycleOption = (typeof CYCLE_OPTIONS)[number];
export const CYCLE_LABELS: Record<CycleOption, string> = { "1": "1", "5": "5", "10": "10", "25": "25", OTHER: "Other" };

// TODO: Replace with approved Omsons units list
export const UNITS = ["mg/mL", "µg/mL", "g/L", "mg/L", "% w/v", "% v/v", "% w/w", "mM", "M", "IU/mL", "ppm", "mOsm/kg", "cP"] as const;
export type Unit = (typeof UNITS)[number];

export const GAS_TYPES = ["AIR", "NITROGEN"] as const;
export type GasType = (typeof GAS_TYPES)[number];
export const GAS_LABELS: Record<GasType, string> = { AIR: "Air", NITROGEN: "Nitrogen" };

/** Filtration parameters in File B order, with their units. */
export const FILTRATION_PARAMS = [
  { key: "time", label: "Filtration time", unit: "hours / minutes" },
  { key: "temperatureC", label: "Filtration temperature", unit: "°C" },
  { key: "pressurePsi", label: "Filtration pressure", unit: "psi" },
  { key: "flowRateMlMin", label: "Flow rate", unit: "mL/min" },
] as const;
export type FiltrationParam = (typeof FILTRATION_PARAMS)[number]["key"];

/** Allowed attachment types per field (checked from the file's bytes on the server). */
export const UPLOAD_KINDS = {
  manufacturing: { mimes: ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], accept: ".pdf,.doc,.docx", label: "PDF, DOC or DOCX" },
  disposition: { mimes: ["application/pdf"], accept: ".pdf,application/pdf", label: "PDF" },
} as const;
export type UploadKind = keyof typeof UPLOAD_KINDS;

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  AWAITING_SIGNATURES: "Awaiting signatures",
  SIGNED: "Signed",
  REVISION_PENDING_APPROVAL: "Pending approval",
  CANCELLED: "Cancelled",
};
export const REQUEST_STATUSES = Object.keys(REQUEST_STATUS_LABELS) as RequestStatus[];
export const REQUEST_STATUS_TONES: Record<RequestStatus, "neutral" | "success" | "warning"> = {
  DRAFT: "neutral",
  SUBMITTED: "neutral",
  AWAITING_SIGNATURES: "warning",
  SIGNED: "success",
  REVISION_PENDING_APPROVAL: "warning",
  CANCELLED: "neutral",
};

export const STAGE_LABELS: Record<ProjectStage, string> = { ...OPEN_STAGE_LABELS, CANCELLED: "Cancelled" };
export const PROJECT_STAGES = Object.keys(STAGE_LABELS) as ProjectStage[];

export type RevisionState = "DRAFT" | "PENDING" | "CURRENT" | "REJECTED" | "SUPERSEDED";
export const REVISION_STATE_LABELS: Record<RevisionState, string> = {
  DRAFT: "Draft",
  PENDING: "Pending approval",
  CURRENT: "Current",
  REJECTED: "Rejected",
  SUPERSEDED: "Superseded",
};

/** Where a revision stands, from its own timestamps and the form it belongs to. */
export function revisionState(
  rev: { id: string; submittedAt: Date | null; rejectedAt: Date | null },
  form: { currentRevisionId: string | null; status: RequestStatus },
  isLatest: boolean,
): RevisionState {
  if (!rev.submittedAt) return "DRAFT";
  if (rev.rejectedAt) return "REJECTED";
  if (form.currentRevisionId === rev.id) return "CURRENT";
  if (isLatest && form.status === "REVISION_PENDING_APPROVAL") return "PENDING";
  return "SUPERSEDED";
}

export const revisionLabel = (n: number) => `R${n}`;

/** 150 → "2 h 30 min". */
export function formatMinutes(total: number | null): string {
  if (total == null) return "";
  const h = Math.floor(total / 60);
  const m = total % 60;
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(" ");
}

export function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

const TZ = "Asia/Kolkata";
const stamp = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TZ });
const time24 = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TZ });
/** Printed documents: 28/11/2026. */
export const formatPrintDate = (d: Date) => stamp.format(d);
/** 14:32 (IST). */
export const formatTime24 = (d: Date) => time24.format(d);

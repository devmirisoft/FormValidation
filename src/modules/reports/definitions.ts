// The reports of the Excel "Reports" sheet, each a preset of the engine. Adding a report = adding one object to REPORTS.
import {
  Building2,
  CalendarDays,
  CalendarRange,
  CalendarSearch,
  CircleCheck,
  CircleX,
  Hourglass,
  IndianRupee,
  MapIcon,
  MapPin,
  MapPinned,
  Pill,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/src/generated/prisma/client";
import type { RangeKey } from "./dates";
import { DIMENSIONS, dimensionUsableBy } from "./dimensions";
import { MEASURES } from "./measures";
import { canSeeMoney, type DateBasisId, type DimensionId, type MeasureId, type ReportSection } from "./types";

type Filters = Partial<Record<DimensionId, string>>;

type Common = {
  /** Tab of its section page, /reports/{section}?view={id}; also the export URL, /api/reports/{id}/export. */
  id: string;
  title: string;
  /** One line, on the hub card and under the page title. */
  description: string;
  section: ReportSection;
  icon: LucideIcon;
  defaultRange: RangeKey;
  defaultBasis: DateBasisId;
  /** Always applied and not clearable, e.g. outcome = passed. */
  fixed?: Filters;
  /** Ignores the period (no date controls); figures are "As of today". */
  asOfToday?: boolean;
};

export type GroupedReport = Common & {
  kind: "grouped";
  dimension: DimensionId;
  /** Table columns after the dimension. Money measures are dropped for roles without money access. */
  measures: readonly MeasureId[];
  /** Summary tiles, max 4: period totals. */
  tiles: readonly MeasureId[];
  /** This report's names for measures, e.g. "Open projects". */
  labels?: Partial<Record<MeasureId, string>>;
  /** One single-series chart. "bar" = horizontal; `top` keeps the biggest groups and adds "Other". */
  chart: { measure: MeasureId; type: "column" | "bar"; top?: number } | null;
  /** A project list under the table. */
  list?: { title: string; filters: Filters };
};

/** A project list (no grouping). */
export type ListReport = Common & { kind: "list" };

export type ReportDefinition = GroupedReport | ListReport;

const commercial = ["projects", "closed", "passed", "failed", "poValue"] as const satisfies readonly MeasureId[];

export const REPORTS = [
  {
    id: "month-wise",
    title: "Month-wise",
    description: "Projects per month, with closures and results.",
    section: "time",
    icon: CalendarDays,
    kind: "grouped",
    dimension: "month",
    measures: commercial,
    tiles: ["projects", "closed", "passRate", "poValue"],
    chart: { measure: "projects", type: "column" },
    defaultRange: "12m",
    defaultBasis: "submitted",
  },
  {
    id: "yearly",
    title: "Yearly",
    description: "Projects per year, with closures and results.",
    section: "time",
    icon: CalendarRange,
    kind: "grouped",
    dimension: "year",
    measures: commercial,
    tiles: ["projects", "closed", "passRate", "poValue"],
    chart: { measure: "projects", type: "column" },
    defaultRange: "all",
    defaultBasis: "submitted",
  },
  {
    id: "custom-dates",
    title: "Custom date range",
    description: "Every project in a period you choose.",
    section: "time",
    icon: CalendarSearch,
    kind: "list",
    defaultRange: "custom",
    defaultBasis: "submitted",
  },
  {
    id: "customer-wise",
    title: "Customer-wise",
    description: "Projects and results per customer.",
    section: "customers",
    icon: Building2,
    kind: "grouped",
    dimension: "customer",
    measures: ["projects", "active", "closed", "passRate", "poValue", "outstanding"],
    tiles: ["projects", "active", "passRate", "outstanding"],
    chart: { measure: "projects", type: "bar", top: 10 },
    defaultRange: "year",
    defaultBasis: "submitted",
  },
  {
    id: "drug-wise",
    title: "Drug name-wise",
    description: "Projects and results per test product.",
    section: "customers",
    icon: Pill,
    kind: "grouped",
    dimension: "drugName",
    measures: ["projects", "passed", "failed", "passRate"],
    tiles: ["projects", "passed", "failed", "passRate"],
    chart: { measure: "projects", type: "bar", top: 10 },
    defaultRange: "year",
    defaultBasis: "submitted",
  },
  {
    id: "passed",
    title: "Passed validations",
    description: "Projects whose validation passed.",
    section: "outcomes",
    icon: CircleCheck,
    kind: "list",
    fixed: { outcome: "passed" },
    defaultRange: "year",
    defaultBasis: "closure",
  },
  {
    id: "failed",
    title: "Failed validations",
    description: "Projects whose validation failed.",
    section: "outcomes",
    icon: CircleX,
    kind: "list",
    fixed: { outcome: "failed" },
    defaultRange: "year",
    defaultBasis: "closure",
  },
  {
    id: "state-wise",
    title: "State-wise",
    description: "Projects per customer state.",
    section: "geography",
    icon: MapIcon,
    kind: "grouped",
    dimension: "state",
    measures: ["projects", "active", "closed", "poValue"],
    tiles: ["projects", "active", "closed", "poValue"],
    chart: { measure: "projects", type: "bar", top: 10 },
    defaultRange: "year",
    defaultBasis: "submitted",
  },
  {
    id: "region-wise",
    title: "Region-wise",
    description: "Projects per region of India, and international.",
    section: "geography",
    icon: MapPinned,
    kind: "grouped",
    dimension: "region",
    measures: ["projects", "active", "closed", "poValue"],
    tiles: ["projects", "active", "closed", "poValue"],
    chart: { measure: "projects", type: "bar" },
    defaultRange: "year",
    defaultBasis: "submitted",
  },
  {
    id: "city-wise",
    title: "City-wise",
    description: "Projects per customer city.",
    section: "geography",
    icon: MapPin,
    kind: "grouped",
    dimension: "city",
    measures: ["projects", "active", "closed"],
    tiles: ["projects", "active", "closed"],
    chart: { measure: "projects", type: "bar", top: 10 },
    defaultRange: "year",
    defaultBasis: "submitted",
  },
  {
    id: "value-wise",
    title: "Value-wise",
    description: "Projects and money by PO value band.",
    section: "finance",
    icon: IndianRupee,
    kind: "grouped",
    dimension: "valueBand",
    measures: ["projects", "poValue", "receivedValue", "outstanding"],
    tiles: ["projects", "poValue", "receivedValue", "outstanding"],
    chart: { measure: "projects", type: "column" },
    defaultRange: "year",
    defaultBasis: "po",
  },
  {
    id: "ageing",
    title: "Ageing",
    description: "Open projects by days since the request was submitted.",
    section: "operations",
    icon: Hourglass,
    kind: "grouped",
    dimension: "ageingBucket",
    measures: ["projects"],
    labels: { projects: "Open projects" },
    tiles: ["projects"],
    chart: { measure: "projects", type: "column" },
    fixed: { outcome: "open" },
    asOfToday: true,
    list: { title: "Open for more than 90 days", filters: { ageingBucket: "90-plus" } },
    defaultRange: "all",
    defaultBasis: "submitted",
  },
] as const satisfies readonly ReportDefinition[];

/**
 * A section is one hub card and one page, /reports/{section}; with more than one report for the role, its reports are tabs.
 * A section with a single report shows that report's own title and description instead.
 */
export const SECTIONS: Record<ReportSection, { title: string; description: string }> = {
  time: { title: "Time", description: "Projects per month or per year, or every project in a period you choose." },
  customers: { title: "Customers and products", description: "Projects and results per customer or per test product." },
  outcomes: { title: "Outcomes", description: "Projects whose validation passed or failed." },
  geography: { title: "Geography", description: "Projects per customer state, region or city." },
  finance: { title: "Finance", description: "Projects and money by PO value band." },
  operations: { title: "Operations", description: "Open projects by days since the request was submitted." },
};

/** The list preset that drill-downs and tile links open. */
export const LIST_REPORT_ID = "custom-dates";

/** Whether `role` may open the report at all: every dimension it groups or filters by must be theirs. */
function canOpen(def: ReportDefinition, role: Role): boolean {
  const dims: DimensionId[] = [
    ...(def.kind === "grouped" ? [def.dimension] : []),
    ...(Object.keys(def.fixed ?? {}) as DimensionId[]),
  ];
  return dims.every((d) => dimensionUsableBy(DIMENSIONS[d], role));
}

/**
 * The report as `role` gets it, or null if they may not open it (pages answer 404).
 * Money measures are removed here, so no query, tile, table or export ever computes them for QC Head.
 */
export function reportFor(id: string, role: Role): ReportDefinition | null {
  const def: ReportDefinition | undefined = REPORTS.find((r) => r.id === id);
  if (!def || !canOpen(def, role)) return null;
  if (def.kind === "list" || canSeeMoney(role)) return def;
  const keep = (m: MeasureId) => !MEASURES[m].money;
  return {
    ...def,
    measures: def.measures.filter(keep),
    tiles: def.tiles.filter(keep),
    chart: def.chart && keep(def.chart.measure) ? def.chart : null,
  };
}

/** Reports `role` can open, in hub order. */
export const reportsFor = (role: Role): ReportDefinition[] =>
  REPORTS.flatMap((r) => reportFor(r.id, role) ?? []);

/** The role's reports grouped by section, in hub order. */
export function sectionsFor(role: Role): ReportDefinition[][] {
  const reports = reportsFor(role);
  return [...new Set(reports.map((r) => r.section))].map((s) => reports.filter((r) => r.section === s));
}

/** The role's reports in `section` (a URL segment), in hub order: the tabs of /reports/{section}. */
export const sectionViews = (section: string, role: Role): ReportDefinition[] =>
  reportsFor(role).filter((r) => r.section === section);

/** The report /reports/{section}?view={view} shows `role`, or null (404). No view = the section's first tab. */
export function reportAt(section: string, view: string | null | undefined, role: Role): ReportDefinition | null {
  const views = sectionViews(section, role);
  return (view ? views.find((r) => r.id === view) : views[0]) ?? null;
}

/** Page title of a section: its own with several tabs, else its one report's. */
export const sectionTitle = (views: ReportDefinition[]): string | undefined =>
  views.length > 1 ? SECTIONS[views[0].section].title : views[0]?.title;

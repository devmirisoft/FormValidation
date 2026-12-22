// What a report can group by (and filter on). Server-only: builds SQL fragments.
// Every report query uses these aliases: p = "Project", d = "Customer", rf = "RequestForm", s = the customer's
// assigned staff ("User"). See engine.ts.
import { Prisma, type Role } from "@/src/generated/prisma/client";
import {
  FILTER_TYPES,
  FILTER_TYPE_LABELS,
  PROJECT_STAGES,
  STAGE_LABELS,
  STUDIES,
  STUDY_LABELS,
} from "@/src/modules/request-form/options";
import { monthLabel, monthShort, monthsBetween, type DateRange } from "./dates";
import { INTERNATIONAL, REPORT_REGIONS, UNMAPPED, regionLabel } from "@/src/lib/territory";
import { NONE, type DateBasisId, type DimensionId, type PendingModule } from "./types";

export type SqlContext = {
  /** The date-basis column (e.g. rf."submittedAt"); month/year group on it. */
  basis: Prisma.Sql;
  /** Today in India, YYYY-MM-DD; ageing counts from it. */
  today: string;
};

export type Value = { key: string; label: string };

const ALL: readonly Role[] = ["ADMIN", "STAFF", "CUSTOMER", "QC_HEAD"];
/** Customer-wide breakdowns: a customer only ever sees its own data, so these are meaningless (and hidden) for CUSTOMER. */
const INTERNAL: readonly Role[] = ["ADMIN", "STAFF", "QC_HEAD"];
/** Money-derived: never for QC_HEAD (types.ts canSeeMoney). */
const MONEY: readonly Role[] = ["ADMIN", "STAFF", "CUSTOMER"];

type Common = {
  id: DimensionId;
  /** Column header and filter-chip label. */
  label: string;
  /** URL parameter for filtering by this dimension (drill-down, chips). */
  param: string;
  /** For the row count under the table: "12 months". */
  noun: [singular: string, plural: string];
  /** Who may group or filter by it. The engine drops it for anyone else. */
  roles: readonly Role[];
  /** Row order when the table isn't sorted: the known values' order / by key, or the biggest groups first. */
  order: "natural" | "largest";
  /** Known values, in order: filter options, labels, and the rows of fixed buckets. */
  values?: readonly Value[];
  /** Values that need a module not built yet (e.g. outcome Passed). */
  pendingValues?: Partial<Record<string, PendingModule>>;
};

export type Dimension = Common &
  (
    | { pending: PendingModule }
    | {
        pending?: undefined;
        /** GROUP BY expression. NULL groups show as "Not set". */
        group: (ctx: SqlContext) => Prisma.Sql;
        /** Aggregate giving each group's URL value when it isn't the group itself (e.g. a readable drug name). */
        keySql?: Prisma.Sql;
        /** Aggregate giving each group's display label (e.g. the customer name for a customer id). */
        labelSql?: Prisma.Sql;
        /** WHERE fragment for ?param=value, NONE included. Default: group = value (NONE: group IS NULL). */
        filter?: (value: string) => Prisma.Sql;
        /** Extra FROM clause, only when grouping (study unnests the studies array). */
        join?: Prisma.Sql;
        /** One project can fall in several groups, so rows don't add up to the total. */
        multi?: string;
        /** Every key to show, even with no projects (continuous months, fixed buckets). */
        fill?: (range: DateRange, present: string[]) => string[];
        labelOf?: (key: string) => string;
        shortLabelOf?: (key: string) => string;
      }
  );

/** Trim, collapse inner whitespace, lowercase; blank → NULL. Groups "Paracetamol  IV" with "paracetamol iv". */
// [[:space:]] rather than \s: a backslash inside Prisma.sql`` is a JS escape and would be lost.
const norm = (x: Prisma.Sql) => Prisma.sql`NULLIF(lower(regexp_replace(btrim(${x}), '[[:space:]]+', ' ', 'g')), '')`;
/** Trim and collapse whitespace, keeping the case: the readable form of a normalised group. */
export const tidy = (x: Prisma.Sql) => Prisma.sql`NULLIF(regexp_replace(btrim(${x}), '[[:space:]]+', ' ', 'g'), '')`;
/** Filter for a normalised group: the URL value is normalised the same way, NONE = blank. */
const matchesNorm = (col: Prisma.Sql) => (value: string) =>
  value === NONE ? Prisma.sql`${norm(col)} IS NULL` : Prisma.sql`${norm(col)} = ${norm(Prisma.sql`${value}::text`)}`;
/** A TIMESTAMP(3) column (UTC) as India local time. */
export const local = (col: Prisma.Sql) => Prisma.sql`(${col} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')`;

/** Not closed and not cancelled. */
export const OPEN = Prisma.sql`p.stage NOT IN ('CLOSURE_SIGNED', 'LOCKED', 'CANCELLED')`;

/** A customer's region from the admin-set state map (/staff/regions). Same rule as regionOf in lib/territory.ts. */
const regionSql = Prisma.sql`CASE WHEN d.type = 'INTERNATIONAL' THEN ${INTERNATIONAL}::text
  ELSE COALESCE((SELECT rs.region::text FROM "RegionState" rs WHERE rs.state = d.state), ${UNMAPPED}::text) END`;

const AGEING: readonly Value[] = [
  { key: "0-30", label: "0–30 days" },
  { key: "31-60", label: "31–60 days" },
  { key: "61-90", label: "61–90 days" },
  { key: "90-plus", label: "90+ days" },
];

// TODO: confirm with Omsons. PROVISIONAL bands; needs PO values from Accounts.
const VALUE_BANDS: readonly Value[] = [
  { key: "under-1l", label: "Under ₹1 L" },
  { key: "1-5l", label: "₹1–5 L" },
  { key: "5-10l", label: "₹5–10 L" },
  { key: "10l-plus", label: "₹10 L+" },
  { key: "no-po", label: "No PO yet" },
];

const labelFrom = (values: readonly Value[]) => (key: string) => values.find((v) => v.key === key)?.label ?? key;
const keysOf = (values: readonly Value[]) => () => values.map((v) => v.key);

const yearsBetween = (from: string, to: string) => {
  const out: string[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) out.push(String(y));
  return out;
};

const stageValues = PROJECT_STAGES.map((s) => ({ key: s, label: STAGE_LABELS[s] }));
const outcomeValues: Value[] = [
  { key: "passed", label: "Passed" },
  { key: "failed", label: "Failed" },
  { key: "open", label: "Open" },
  { key: "cancelled", label: "Cancelled" },
];
const filterTypeValues = FILTER_TYPES.map((t) => ({ key: t, label: FILTER_TYPE_LABELS[t] }));
const studyValues = STUDIES.map((s) => ({ key: s, label: STUDY_LABELS[s] }));
const regionValues = REPORT_REGIONS.map((r) => ({ key: r, label: regionLabel(r) }));

export const DIMENSIONS: Record<DimensionId, Dimension> = {
  month: {
    id: "month",
    label: "Month",
    param: "month",
    noun: ["month", "months"],
    roles: ALL,
    order: "natural",
    group: ({ basis }) => Prisma.sql`to_char(${local(basis)}, 'YYYY-MM')`,
    fill: (range, present) => {
      const from = range.from ?? [...present].sort()[0];
      return from ? monthsBetween(from, range.to) : [];
    },
    labelOf: monthLabel,
    shortLabelOf: monthShort,
  },
  year: {
    id: "year",
    label: "Year",
    param: "year",
    noun: ["year", "years"],
    roles: ALL,
    order: "natural",
    group: ({ basis }) => Prisma.sql`to_char(${local(basis)}, 'YYYY')`,
    fill: (range, present) => {
      const from = range.from ?? [...present].sort()[0];
      return from ? yearsBetween(from, range.to) : [];
    },
  },
  customer: {
    id: "customer",
    label: "Customer",
    param: "customer",
    noun: ["customer", "customers"],
    roles: INTERNAL,
    order: "largest",
    group: () => Prisma.sql`d.id`,
    labelSql: Prisma.sql`min(d.name)`,
  },
  drugName: {
    id: "drugName",
    label: "Drug name",
    param: "drug",
    noun: ["drug", "drugs"],
    roles: ALL,
    order: "largest",
    group: () => norm(Prisma.sql`p."testProductName"`),
    // The URL carries a readable name; the filter normalises it the same way as the group.
    keySql: Prisma.sql`min(${tidy(Prisma.sql`p."testProductName"`)})`,
    filter: matchesNorm(Prisma.sql`p."testProductName"`),
  },
  state: {
    id: "state",
    label: "State",
    param: "state",
    noun: ["state", "states"],
    roles: INTERNAL,
    order: "largest",
    group: () => tidy(Prisma.sql`d.state`),
  },
  region: {
    id: "region",
    label: "Region",
    param: "region",
    noun: ["region", "regions"],
    roles: INTERNAL,
    order: "largest",
    values: regionValues,
    group: () => regionSql,
  },
  city: {
    id: "city",
    label: "City",
    param: "city",
    noun: ["city", "cities"],
    roles: INTERNAL,
    order: "largest",
    group: () => norm(Prisma.sql`d.city`),
    keySql: Prisma.sql`min(${tidy(Prisma.sql`d.city`)})`,
    filter: matchesNorm(Prisma.sql`d.city`),
  },
  stage: {
    id: "stage",
    label: "Stage",
    param: "stage",
    noun: ["stage", "stages"],
    roles: ALL,
    order: "natural",
    values: stageValues,
    group: () => Prisma.sql`p.stage::text`,
    labelOf: labelFrom(stageValues),
  },
  outcome: {
    id: "outcome",
    label: "Outcome",
    param: "outcome",
    noun: ["outcome", "outcomes"],
    roles: ALL,
    order: "natural",
    values: outcomeValues,
    // TODO: when Validation Process is live, CASE on its result for closed projects: 'passed' / 'failed'.
    pendingValues: { passed: "validationProcess", failed: "validationProcess" },
    group: () => Prisma.sql`CASE WHEN p.stage = 'CANCELLED' THEN 'cancelled' WHEN ${OPEN} THEN 'open' END`,
    labelOf: labelFrom(outcomeValues),
  },
  assignedStaff: {
    id: "assignedStaff",
    label: "Assigned staff",
    param: "staff",
    noun: ["staff member", "staff members"],
    roles: ["ADMIN", "STAFF"],
    order: "largest",
    group: () => Prisma.sql`d."assignedStaffId"`,
    labelSql: Prisma.sql`min(s.name)`,
  },
  filterType: {
    id: "filterType",
    label: "Filter type",
    param: "filterType",
    noun: ["filter type", "filter types"],
    roles: ALL,
    order: "natural",
    values: filterTypeValues,
    group: () => Prisma.sql`p."filterType"`,
    labelOf: labelFrom(filterTypeValues),
  },
  study: {
    id: "study",
    label: "Study",
    param: "study",
    noun: ["study", "studies"],
    roles: ALL,
    order: "natural",
    values: studyValues,
    join: Prisma.sql`LEFT JOIN LATERAL unnest(p.studies) AS st(study) ON TRUE`,
    group: () => Prisma.sql`st.study`,
    filter: (value) => (value === NONE ? Prisma.sql`cardinality(p.studies) = 0` : Prisma.sql`${value} = ANY(p.studies)`),
    multi: "A project with several studies counts once under each; the total counts it once.",
    labelOf: labelFrom(studyValues),
  },
  valueBand: {
    id: "valueBand",
    label: "PO value",
    param: "value",
    noun: ["value band", "value bands"],
    roles: MONEY,
    order: "natural",
    values: VALUE_BANDS,
    pending: "accounts",
  },
  ageingBucket: {
    id: "ageingBucket",
    label: "Days since submitted",
    param: "ageing",
    noun: ["age band", "age bands"],
    roles: ALL,
    order: "natural",
    values: AGEING,
    // Open projects only; others have no bucket.
    group: ({ today }) => {
      const age = Prisma.sql`(${today}::date - ${local(Prisma.sql`rf."submittedAt"`)}::date)`;
      return Prisma.sql`CASE WHEN ${OPEN} THEN CASE WHEN ${age} <= 30 THEN '0-30' WHEN ${age} <= 60 THEN '31-60' WHEN ${age} <= 90 THEN '61-90' ELSE '90-plus' END END`;
    },
    fill: keysOf(AGEING),
    labelOf: labelFrom(AGEING),
  },
};

/** The date a report's period is measured on. */
export const DATE_BASES: Record<DateBasisId, { label: string } & ({ column: Prisma.Sql } | { pending: PendingModule })> = {
  submitted: { label: "Request submitted", column: Prisma.sql`rf."submittedAt"` },
  closure: { label: "Closure signed", pending: "finalClosure" },
  po: { label: "PO received", pending: "accounts" },
};

export const dimensionUsableBy = (dim: Dimension, role: Role) => dim.roles.includes(role);

/** Display label of a group key (also for filter chips). */
export function labelOfKey(dim: Dimension, key: string): string {
  if (!("group" in dim)) return dim.values?.find((v) => v.key === key)?.label ?? key;
  return dim.labelOf?.(key) ?? dim.values?.find((v) => v.key === key)?.label ?? key;
}

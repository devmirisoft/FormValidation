// The report engine: dimension × measures × filters × date basis → rows, totals and a chart series.
// Everything aggregates in Postgres; scope and role rules are applied here, never left to the UI.
import type { BarDatum } from "@/src/components/ui/BarChart";
import { Prisma, type ProjectStage, type Role } from "@/src/generated/prisma/client";
import { db } from "@/src/lib/db";
import { customerScopeSql, customerScopeWhere, type ScopeUser } from "@/src/lib/scope";
import { listFilterStaff } from "@/src/modules/customers/queries";
import { addDays, istDayStartUtc, RANGE_KEYS, rangeCaption, resolveRange, todayIst, type DateRange } from "./dates";
import { LIST_REPORT_ID, REPORTS, type GroupedReport, type ReportDefinition } from "./definitions";
import {
  DATE_BASES,
  DIMENSIONS,
  dimensionUsableBy,
  labelOfKey,
  tidy,
  type Dimension,
  type SqlContext,
  type Value,
} from "./dimensions";
import { MEASURES, pendingModulesOf } from "./measures";
import { REPORT_REGIONS, regionLabel, regionOf } from "@/src/lib/territory";
import { NONE, type DateBasisId, type DimensionId, type MeasureId, type MeasureValues, type PendingModule } from "./types";

export type Filters = Partial<Record<DimensionId, string>>;
type SearchParams = Record<string, string | string[] | undefined>;

export type ReportQuery = {
  /** Today in India (YYYY-MM-DD): ranges and ageing are relative to it. */
  today: string;
  range: DateRange;
  basis: DateBasisId;
  /** From the URL, already checked against the role. The report's fixed filters are added in the engine. */
  filters: Filters;
  /** Grouped: "label" or a measure id. List: one of LIST_SORTS. "" = the report's default order. */
  sort: string;
  dir: "asc" | "desc" | "";
  page: number;
};

export type GroupRow = { key: string; label: string; shortLabel?: string; values: MeasureValues };

export type ListRow = {
  id: string;
  number: string;
  customer: string;
  product: string | null;
  filterType: string | null;
  studies: string[];
  stage: ProjectStage;
  submitted: Date;
  staff: string | null;
  /** "open" | "cancelled" until Validation Process records results. */
  outcome: string | null;
};

export type GroupedResult = {
  kind: "grouped";
  rows: GroupRow[];
  totals: MeasureValues;
  series: BarDatum[] | null;
  /** The report's extra project list (e.g. ageing's 90+). */
  list: { rows: ListRow[]; total: number } | null;
};
export type ListResult = { kind: "list"; rows: ListRow[]; total: number };
export type ReportResult = { status: "unavailable"; modules: PendingModule[] } | ({ status: "ok" } & (GroupedResult | ListResult));

export const MAX_EXPORT_ROWS = 50_000;
export const LIST_PAGE_SIZE = 50;
export const LIST_SORTS = ["number", "customer", "product", "filterType", "stage", "submitted", "staff"] as const;
const LIST_ORDER: Record<(typeof LIST_SORTS)[number], Prisma.Sql> = {
  number: Prisma.sql`p.number`,
  customer: Prisma.sql`d.name`,
  product: Prisma.sql`p."testProductName"`,
  filterType: Prisma.sql`p."filterType"`,
  stage: Prisma.sql`p.stage`,
  submitted: Prisma.sql`rf."submittedAt"`,
  staff: Prisma.sql`s.name`,
};

const DIMENSION_IDS = Object.keys(DIMENSIONS) as DimensionId[];
const BASIS_IDS = Object.keys(DATE_BASES) as DateBasisId[];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pick = <T extends string>(v: string | undefined, allowed: readonly T[]): T | undefined =>
  (allowed as readonly string[]).includes(v ?? "") ? (v as T) : undefined;

// ---- Query (URL) ----------------------------------------------------------------------------------

function validValue(dim: Dimension, v: string): boolean {
  if (v === NONE) return true;
  if (dim.values) return dim.values.some((x) => x.key === v);
  if (dim.id === "month") return /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
  if (dim.id === "year") return /^\d{4}$/.test(v);
  return v.length <= 200;
}

/**
 * Untrusted search params → a query. Filters on dimensions the role may not use (e.g. customer or state for a
 * CUSTOMER, staff for QC Head) are dropped, as are values that can't exist.
 */
export function parseQuery(def: ReportDefinition, role: Role, sp: SearchParams, today = todayIst()): ReportQuery {
  const rangeKey = def.asOfToday ? "all" : (pick(one(sp.range), RANGE_KEYS) ?? def.defaultRange);
  const filters: Filters = {};
  for (const id of DIMENSION_IDS) {
    const dim = DIMENSIONS[id];
    const v = one(sp[dim.param])?.trim();
    if (!v || def.fixed?.[id] !== undefined || !dimensionUsableBy(dim, role) || !validValue(dim, v)) continue;
    filters[id] = v;
  }
  const sorts: readonly string[] = def.kind === "grouped" ? ["label", ...def.measures] : LIST_SORTS;
  const sort = pick(one(sp.sort), sorts) ?? "";
  const page = Number(one(sp.page));
  return {
    today,
    range: resolveRange(rangeKey, one(sp.from), one(sp.to), today),
    basis: def.asOfToday ? "submitted" : (pick(one(sp.basis), BASIS_IDS) ?? def.defaultBasis),
    filters,
    sort,
    dir: sort ? (pick(one(sp.dir), ["asc", "desc"] as const) ?? "asc") : "",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** URL params for `q` on `def`, leaving out defaults: the bare URL is the default view. */
export function toParams(def: ReportDefinition, q: ReportQuery, filters: Filters = q.filters): Record<string, string> {
  const p: Record<string, string> = {};
  if (!def.asOfToday) {
    const dflt = resolveRange(def.defaultRange, undefined, undefined, q.today);
    if (q.range.key !== dflt.key || q.range.from !== dflt.from || q.range.to !== dflt.to) {
      p.range = q.range.key;
      if (q.range.key === "custom" && q.range.from) {
        p.from = q.range.from;
        p.to = q.range.to;
      }
    }
    if (q.basis !== def.defaultBasis) p.basis = q.basis;
  }
  for (const id of DIMENSION_IDS) {
    const v = filters[id];
    if (v !== undefined && def.fixed?.[id] === undefined) p[DIMENSIONS[id].param] = v;
  }
  return p;
}

export const withParams = (path: string, params: Record<string, string>) => {
  const qs = new URLSearchParams(params).toString();
  return qs ? `${path}?${qs}` : path;
};

/** `?view=` of a report's tab; none for its section's first report, so /reports/{section} opens it. */
export const viewParam = (def: ReportDefinition): Record<string, string> =>
  REPORTS.find((r) => r.section === def.section)?.id === def.id ? {} : { view: def.id };

/** A report's page URL: its section page, on its tab, with `params`. */
export const reportHref = (def: ReportDefinition, params: Record<string, string> = {}) =>
  withParams(`/reports/${def.section}`, { ...viewParam(def), ...params });

const LIST_REPORT = REPORTS.find((r) => r.id === LIST_REPORT_ID) as ReportDefinition;

/** The project list behind a group or figure: same period, basis and filters, plus `add`. */
export function drillHref(source: ReportDefinition, q: ReportQuery, add: Filters): string {
  const filters = { ...source.fixed, ...q.filters, ...add };
  return reportHref(LIST_REPORT, toParams(LIST_REPORT, { ...q, sort: "", dir: "", page: 1 }, filters));
}

/** Modules the report waits for with this query: its basis, its dimension, or a filter value (outcome Passed). */
export function pendingFor(def: ReportDefinition, q: ReportQuery): PendingModule[] {
  const out: PendingModule[] = [];
  const basis = DATE_BASES[q.basis];
  if ("pending" in basis) out.push(basis.pending);
  if (def.kind === "grouped") {
    const dim = DIMENSIONS[def.dimension];
    if (dim.pending) out.push(dim.pending);
  }
  for (const [id, value] of Object.entries({ ...def.fixed, ...q.filters }) as [DimensionId, string][]) {
    const dim = DIMENSIONS[id];
    const waits = dim.pending ?? dim.pendingValues?.[value];
    if (waits) out.push(waits);
  }
  return [...new Set(out)];
}

// ---- SQL ------------------------------------------------------------------------------------------

/** Every report query: aliases p (Project), d (Customer), rf (RequestForm), s (customer's assigned staff). */
const FROM = Prisma.sql`
  FROM "Project" p
  JOIN "Customer" d ON d.id = p."customerId"
  JOIN "RequestForm" rf ON rf."projectId" = p.id
  LEFT JOIN "User" s ON s.id = d."assignedStaffId"`;

function sqlContext(q: ReportQuery): SqlContext {
  const basis = DATE_BASES[q.basis];
  if (!("column" in basis)) throw new Error(`Date basis ${q.basis} is not available yet`); // pendingFor answers first
  return { basis: basis.column, today: q.today };
}

function filterSql(dim: Dimension, value: string, ctx: SqlContext): Prisma.Sql {
  if (dim.pending) throw new Error(`${dim.id} is not available yet`); // pendingFor answers first
  if (dim.filter) return dim.filter(value);
  const group = dim.group(ctx);
  return value === NONE ? Prisma.sql`${group} IS NULL` : Prisma.sql`${group} = ${value}`;
}

/** Scope + submitted requests only (drafts never count) + period on the date basis + filters. */
async function whereSql(user: ScopeUser, def: ReportDefinition, q: ReportQuery, ctx: SqlContext, extra: Filters = {}) {
  const parts: Prisma.Sql[] = [
    await customerScopeSql(user),
    Prisma.sql`rf."submittedAt" IS NOT NULL`,
    Prisma.sql`${ctx.basis} IS NOT NULL`,
    Prisma.sql`${ctx.basis} < ${istDayStartUtc(addDays(q.range.to, 1))}::timestamp`,
  ];
  if (q.range.from) parts.push(Prisma.sql`${ctx.basis} >= ${istDayStartUtc(q.range.from)}::timestamp`);
  for (const [id, value] of Object.entries({ ...q.filters, ...def.fixed, ...extra }) as [DimensionId, string][]) {
    parts.push(filterSql(DIMENSIONS[id], value, ctx));
  }
  return Prisma.sql`WHERE ${Prisma.join(parts, " AND ")}`;
}

/** The measures a grouped report needs: columns, tiles, chart, the parts of ratios, and always projects. */
function neededMeasures(def: GroupedReport): MeasureId[] {
  const ids = new Set<MeasureId>(["projects", ...def.measures, ...def.tiles, ...(def.chart ? [def.chart.measure] : [])]);
  for (const id of [...ids]) {
    const m = MEASURES[id];
    if (m.kind === "ratio") ids.add(m.part).add(m.rest);
  }
  return [...ids];
}

function selects(ids: MeasureId[]): Prisma.Sql {
  return Prisma.join(
    ids.flatMap((id) => {
      const m = MEASURES[id];
      // Measure ids are our own constants, safe as quoted identifiers.
      return m.kind === "sql" ? [Prisma.sql`${m.sql} AS ${Prisma.raw(`"${m.id}"`)}`] : [];
    }),
    ", ",
  );
}

/** A query row → measure values. Pending measures are null, never 0. */
function valuesFrom(raw: Record<string, unknown>, ids: MeasureId[]): MeasureValues {
  const out: MeasureValues = {};
  for (const id of ids) {
    const m = MEASURES[id];
    if (m.kind === "sql") out[id] = Number(raw[id] ?? 0);
    else if (m.kind === "pending") out[id] = null;
  }
  for (const id of ids) {
    const m = MEASURES[id];
    if (m.kind !== "ratio") continue;
    const part = out[m.part];
    const rest = out[m.rest];
    out[id] = part == null || rest == null || part + rest === 0 ? null : part / (part + rest);
  }
  return out;
}

// ---- Grouped reports ------------------------------------------------------------------------------

type RawGroup = { g: string | null; key: string | null; label: string | null } & Record<string, unknown>;

/** The report's default order: known values' order or by key, else biggest first; "Not set" always last. */
function naturalCompare(dim: Dimension) {
  const index = (k: string) => dim.values?.findIndex((v) => v.key === k) ?? -1;
  return (a: GroupRow, b: GroupRow) =>
    Number(a.key === NONE) - Number(b.key === NONE) ||
    (dim.order === "largest"
      ? (b.values.projects ?? 0) - (a.values.projects ?? 0) || a.label.localeCompare(b.label, "en-IN", { numeric: true })
      : dim.values
        ? index(a.key) - index(b.key)
        : a.key.localeCompare(b.key));
}

function sortRows(rows: GroupRow[], dim: Dimension, sort: string, dir: "asc" | "desc" | ""): GroupRow[] {
  const natural = naturalCompare(dim);
  if (!sort) return [...rows].sort(natural);
  const f = dir === "desc" ? -1 : 1;
  const byLabel = (a: GroupRow, b: GroupRow) =>
    dim.order === "natural" ? natural(a, b) : a.label.localeCompare(b.label, "en-IN", { numeric: true });
  const id = sort as MeasureId;
  return [...rows].sort(
    (a, b) =>
      Number(a.key === NONE) - Number(b.key === NONE) ||
      f * (sort === "label" ? byLabel(a, b) : (a.values[id] ?? -Infinity) - (b.values[id] ?? -Infinity)) ||
      natural(a, b),
  );
}

function seriesFor(def: GroupedReport, rows: GroupRow[], q: ReportQuery): BarDatum[] | null {
  if (!def.chart) return null;
  const m = MEASURES[def.chart.measure];
  if (pendingModulesOf(m).length) return null;
  const data: BarDatum[] = rows.map((r) => ({
    label: r.label,
    shortLabel: r.shortLabel,
    value: r.values[m.id] ?? 0,
    href: drillHref(def, q, { [def.dimension]: r.key, ...m.drill }),
  }));
  if (def.chart.type !== "bar") return data;
  data.sort((a, b) => b.value - a.value);
  const top = def.chart.top;
  if (!top || data.length <= top + 1) return data;
  const other = data.slice(top).reduce((sum, d) => sum + d.value, 0);
  // "Other" has no single filter; it leads to the full table instead.
  return [...data.slice(0, top), { label: "Other", value: other, href: `#${reportTableId(def)}` }];
}

/** Per report: pages you switched away from stay in the DOM (hidden), so a shared id would repeat. */
export const reportTableId = (def: ReportDefinition) => `report-table-${def.id}`;

async function runGrouped(user: ScopeUser, def: GroupedReport, q: ReportQuery): Promise<GroupedResult> {
  const dim = DIMENSIONS[def.dimension];
  if (dim.pending) throw new Error(`${dim.id} is not available yet`);
  const ctx = sqlContext(q);
  const ids = neededMeasures(def);
  const where = await whereSql(user, def, q, ctx);
  const [raw, [totalsRaw], list] = await Promise.all([
    db.$queryRaw<RawGroup[]>(Prisma.sql`
      SELECT ${dim.group(ctx)} AS g, ${dim.keySql ?? Prisma.sql`NULL`} AS key, ${dim.labelSql ?? Prisma.sql`NULL`} AS label, ${selects(ids)}
      ${FROM} ${dim.join ?? Prisma.empty} ${where}
      GROUP BY 1`),
    // Separate query: rows of a multi-valued dimension (studies) overlap, so they can't be summed.
    db.$queryRaw<Record<string, unknown>[]>(Prisma.sql`SELECT ${selects(ids)} ${FROM} ${where}`),
    def.list
      ? runList(user, def, q, { extra: def.list.filters, limit: 25, offset: 0, sort: "submitted", dir: "asc" })
      : null,
  ]);

  const rows: GroupRow[] = raw.map((r) => {
    const key = r.g === null ? NONE : (r.key ?? r.g);
    return {
      key,
      label: r.g === null ? "Not set" : (r.label ?? labelOfKey(dim, key)),
      shortLabel: r.g === null ? undefined : dim.shortLabelOf?.(key),
      values: valuesFrom(r, ids),
    };
  });
  if (dim.fill) {
    const present = new Set(rows.map((r) => r.key));
    for (const key of dim.fill(q.range, [...present].filter((k) => k !== NONE))) {
      if (!present.has(key)) rows.push({ key, label: labelOfKey(dim, key), shortLabel: dim.shortLabelOf?.(key), values: valuesFrom({}, ids) });
    }
  }
  const natural = sortRows(rows, dim, "", "");
  return {
    kind: "grouped",
    rows: sortRows(rows, dim, q.sort, q.dir),
    totals: valuesFrom(totalsRaw ?? {}, ids),
    series: seriesFor(def, natural, q),
    list,
  };
}

// ---- Project lists --------------------------------------------------------------------------------

type ListOptions = { extra?: Filters; limit: number; offset: number; sort: string; dir: "asc" | "desc" | "" };

async function runList(user: ScopeUser, def: ReportDefinition, q: ReportQuery, o: ListOptions) {
  const ctx = sqlContext(q);
  const where = await whereSql(user, def, q, ctx, o.extra);
  const sort = pick(o.sort, LIST_SORTS);
  const order = sort ? LIST_ORDER[sort] : LIST_ORDER.submitted;
  const dir = Prisma.raw(sort ? (o.dir === "desc" ? "DESC" : "ASC") : "DESC");
  const [rows, [count]] = await Promise.all([
    db.$queryRaw<ListRow[]>(Prisma.sql`
      SELECT p.id, p.number, d.name AS customer, ${tidy(Prisma.sql`p."testProductName"`)} AS product,
        p."filterType" AS "filterType", p.studies, p.stage::text AS stage, rf."submittedAt" AS submitted,
        s.name AS staff, ${DIMENSIONS.outcome.pending ? Prisma.sql`NULL` : DIMENSIONS.outcome.group(ctx)} AS outcome
      ${FROM} ${where}
      ORDER BY ${order} ${dir} NULLS LAST, p.number DESC
      LIMIT ${Prisma.raw(String(Math.trunc(o.limit)))} OFFSET ${Prisma.raw(String(Math.trunc(o.offset)))}`),
    db.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT count(*)::int AS n ${FROM} ${where}`),
  ]);
  return { rows, total: count?.n ?? 0 };
}

/**
 * Runs a report for `user`. `pageSize` applies to list reports (exports pass MAX_EXPORT_ROWS).
 * A report whose basis, dimension or filters need an unbuilt module is "unavailable", never zeros.
 */
export async function runReport(user: ScopeUser, def: ReportDefinition, q: ReportQuery, pageSize = LIST_PAGE_SIZE): Promise<ReportResult> {
  const modules = pendingFor(def, q);
  if (modules.length) return { status: "unavailable", modules };
  if (def.kind === "grouped") return { status: "ok", ...(await runGrouped(user, def, q)) };
  const { rows, total } = await runList(user, def, q, { limit: pageSize, offset: (q.page - 1) * pageSize, sort: q.sort, dir: q.dir });
  return { status: "ok", kind: "list", rows, total };
}

/** Rows an export of a list report would hold, to refuse oversized exports before loading them. */
export async function countListRows(user: ScopeUser, def: ReportDefinition, q: ReportQuery): Promise<number> {
  const ctx = sqlContext(q);
  const [count] = await db.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT count(*)::int AS n ${FROM} ${await whereSql(user, def, q, ctx)}`);
  return count?.n ?? 0;
}

// ---- Filter options and descriptions --------------------------------------------------------------

export type FilterOptions = {
  customers: Value[] | null;
  staff: Value[] | null;
  states: Value[] | null;
  regions: Value[] | null;
};

/** Choices for the filter bar, within the user's scope. null = the role doesn't get that filter. */
export async function loadFilterOptions(user: ScopeUser): Promise<FilterOptions> {
  const usable = (id: DimensionId) => dimensionUsableBy(DIMENSIONS[id], user.role);
  const [customers, staff, regionStates] = await Promise.all([
    usable("customer")
      ? (async () =>
          db.customer.findMany({
            where: await customerScopeWhere(user),
            select: { id: true, name: true, state: true, type: true },
            orderBy: { name: "asc" },
          }))()
      : null,
    usable("assignedStaff") ? listFilterStaff(user) : null,
    usable("region") ? db.regionState.findMany() : null,
  ]);
  const states = customers && [...new Set(customers.map((d) => d.state.trim()).filter(Boolean))].sort();
  const regionByState = new Map(regionStates?.map((r) => [r.state, r.region]));
  const regions = customers && new Set(customers.map((d) => regionOf(d.type, d.state, regionByState)));
  return {
    customers: customers?.map((d) => ({ key: d.id, label: d.name })) ?? null,
    // A filter with one choice (an SM without a team) filters nothing.
    staff: staff && staff.length > 1 ? staff.map((s) => ({ key: s.id, label: s.name })) : null,
    states: usable("state") && states ? states.map((s) => ({ key: s, label: s })) : null,
    regions: usable("region") && regions ? REPORT_REGIONS.filter((r) => regions.has(r)).map((r) => ({ key: r, label: regionLabel(r) })) : null,
  };
}

/** Label of a filter value: names for customer and staff ids (within the user's scope), else the dimension's label. */
async function filterValueLabel(user: ScopeUser, id: DimensionId, value: string): Promise<string> {
  if (value === NONE) return "Not set";
  if (id === "customer") {
    const customer = await db.customer.findFirst({ where: { AND: [await customerScopeWhere(user), { id: value }] }, select: { name: true } });
    return customer?.name ?? "Unknown customer";
  }
  if (id === "assignedStaff") return (await listFilterStaff(user)).find((s) => s.id === value)?.name ?? "Unknown staff";
  return labelOfKey(DIMENSIONS[id], value);
}

/** AuditLog meta of a REPORT_EXPORTED entry: which report, with exactly which filters, how many rows. */
export function auditMeta(def: ReportDefinition, q: ReportQuery, format: "csv" | "xlsx" | "print", rowCount: number | null) {
  return {
    reportId: def.id,
    format,
    filters: { range: q.range, basis: q.basis, ...def.fixed, ...q.filters },
    sort: q.sort ? `${q.sort} ${q.dir}` : null,
    rowCount,
  };
}

export type FilterLine = { label: string; value: string };

/** Period, date basis and every filter, for print headers and export files. */
export async function describeFilters(user: ScopeUser, def: ReportDefinition, q: ReportQuery): Promise<FilterLine[]> {
  const lines: FilterLine[] = def.asOfToday
    ? [{ label: "Period", value: "As of today" }]
    : [
        { label: "Period", value: rangeCaption(q.range) },
        { label: "Date basis", value: DATE_BASES[q.basis].label },
      ];
  const all = Object.entries({ ...def.fixed, ...q.filters }) as [DimensionId, string][];
  const values = await Promise.all(all.map(([id, v]) => filterValueLabel(user, id, v)));
  return [...lines, ...all.map(([id], i) => ({ label: DIMENSIONS[id].label, value: values[i] }))];
}

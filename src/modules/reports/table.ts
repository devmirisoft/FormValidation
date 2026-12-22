// One table model for the screen, CSV and XLSX, so an export always holds exactly the rows and columns shown.
import type { Role } from "@/src/generated/prisma/client";
import { formatDate, formatINR, formatPercent } from "@/src/modules/dashboard/admin/types";
import { FILTER_TYPE_LABELS, STAGE_LABELS, STUDY_LABELS, type FilterType, type Study } from "@/src/modules/request-form/options";
import type { GroupedReport } from "./definitions";
import { DIMENSIONS, labelOfKey } from "./dimensions";
import type { GroupedResult, ListRow } from "./engine";
import { MEASURES, pendingModulesOf, type Measure } from "./measures";
import { availableOnce, canSeeMoney, type MeasureValues, type PendingModule } from "./types";

export type Cell =
  | { t: "text"; v: string | null }
  | { t: "count"; v: number }
  | { t: "money"; v: number }
  | { t: "days"; v: number }
  /** Ratio with the counts it's made of ("85.7% (6 of 7)"); null when there is nothing to divide. */
  | { t: "percent"; v: number | null; part: number; whole: number }
  | { t: "date"; v: Date | null }
  /** Not available yet: shown as a dash, explained under the table. */
  | { t: "pending"; module: PendingModule };

export type TableColumn = {
  key: string;
  header: string;
  numeric: boolean;
  /** Sort parameter value, when the column sorts. */
  sort?: string;
  /** Long text that may be truncated on screen (full text on hover). */
  wide?: boolean;
  /** Shown on screen as a status badge, like the projects list. */
  badge?: "stage" | "outcome";
};

export type TableModel = {
  columns: TableColumn[];
  rows: { key: string; href: string; cells: Cell[] }[];
  totals: Cell[] | null;
  /** "Closed: available once Final Closure is live" for every column waiting on a module. */
  notes: string[];
};

const countFmt = new Intl.NumberFormat("en-IN");

/** The text of a cell, exactly as on screen (also the CSV value). */
export function formatCell(c: Cell): string {
  switch (c.t) {
    case "text":
      return c.v ?? "Not set";
    case "count":
      return countFmt.format(c.v);
    case "money":
      return formatINR(c.v);
    case "days":
      return c.v.toFixed(1);
    case "percent":
      return c.v === null ? "—" : `${formatPercent(c.v)} (${c.part} of ${c.whole})`;
    case "date":
      return c.v ? formatDate(c.v) : "—";
    case "pending":
      return "—";
  }
}

function measureCell(m: Measure, values: MeasureValues): Cell {
  const pending = pendingModulesOf(m);
  if (pending.length) return { t: "pending", module: pending[0] };
  const v = values[m.id];
  if (m.kind === "ratio") {
    const part = values[m.part] ?? 0;
    return { t: "percent", v: v ?? null, part, whole: part + (values[m.rest] ?? 0) };
  }
  if (v == null) return { t: "text", v: "—" }; // the engine always fills available measures
  return m.format === "money" ? { t: "money", v } : m.format === "days" ? { t: "days", v } : { t: "count", v };
}

/** "Closed: available once Final Closure is live", one per module, naming its columns. */
function notesFor(pending: { header: string; modules: PendingModule[] }[]): string[] {
  const byModules = new Map<string, { headers: string[]; modules: PendingModule[] }>();
  for (const p of pending) {
    const k = p.modules.join("+");
    const entry = byModules.get(k) ?? { headers: [], modules: p.modules };
    entry.headers.push(p.header);
    byModules.set(k, entry);
  }
  return [...byModules.values()].map((e) => `${e.headers.join(", ")}: ${availableOnce(e.modules).replace(/^Available/, "available")}`);
}

export const measureLabel = (def: GroupedReport, m: Measure) => def.labels?.[m.id] ?? m.label;

export function groupedTable(def: GroupedReport, result: GroupedResult, hrefFor: (key: string) => string): TableModel {
  const dim = DIMENSIONS[def.dimension];
  const measures = def.measures.map((id) => MEASURES[id]);
  return {
    columns: [
      { key: "label", header: dim.label, numeric: false, sort: "label" },
      ...measures.map((m) => ({ key: m.id, header: measureLabel(def, m), numeric: true, sort: m.id })),
    ],
    rows: result.rows.map((r) => ({
      key: r.key,
      href: hrefFor(r.key),
      cells: [{ t: "text", v: r.label }, ...measures.map((m) => measureCell(m, r.values))],
    })),
    totals: [{ t: "text", v: "Total" }, ...measures.map((m) => measureCell(m, result.totals))],
    notes: notesFor(
      measures.flatMap((m) => {
        const modules = pendingModulesOf(m);
        return modules.length ? [{ header: measureLabel(def, m), modules }] : [];
      }),
    ),
  };
}

type ListColumn = TableColumn & { money?: boolean; pending?: PendingModule; cell: (r: ListRow) => Cell };

const studyName = (s: string) => (STUDY_LABELS[s as Study] ?? s).replace(/ study$/, "");

/** Columns of every project list. Closed and PO value wait for Final Closure and Accounts. */
const LIST_COLUMNS: ListColumn[] = [
  { key: "number", header: "Request no.", numeric: false, sort: "number", cell: (r) => ({ t: "text", v: r.number }) },
  { key: "customer", header: "Customer", numeric: false, sort: "customer", cell: (r) => ({ t: "text", v: r.customer }) },
  { key: "product", header: "Test product", numeric: false, sort: "product", wide: true, cell: (r) => ({ t: "text", v: r.product }) },
  {
    key: "filterType",
    header: "Filter type",
    numeric: false,
    sort: "filterType",
    cell: (r) => ({ t: "text", v: r.filterType ? (FILTER_TYPE_LABELS[r.filterType as FilterType] ?? r.filterType) : null }),
  },
  { key: "studies", header: "Studies", numeric: false, wide: true, cell: (r) => ({ t: "text", v: r.studies.map(studyName).join(", ") || null }) },
  { key: "stage", header: "Stage", numeric: false, sort: "stage", badge: "stage", cell: (r) => ({ t: "text", v: STAGE_LABELS[r.stage] ?? r.stage }) },
  { key: "submitted", header: "Submitted", numeric: false, sort: "submitted", cell: (r) => ({ t: "date", v: r.submitted }) },
  { key: "closed", header: "Closed", numeric: false, pending: "finalClosure", cell: () => ({ t: "pending", module: "finalClosure" }) },
  {
    key: "outcome",
    header: "Outcome",
    numeric: false,
    badge: "outcome",
    cell: (r) => ({ t: "text", v: r.outcome ? labelOfKey(DIMENSIONS.outcome, r.outcome) : null }),
  },
  { key: "staff", header: "Assigned staff", numeric: false, sort: "staff", cell: (r) => ({ t: "text", v: r.staff }) },
  { key: "poValue", header: "PO value", numeric: true, money: true, pending: "accounts", cell: () => ({ t: "pending", module: "accounts" }) },
];

export function listTable(role: Role, rows: ListRow[]): TableModel {
  const columns = LIST_COLUMNS.filter((c) => !c.money || canSeeMoney(role));
  return {
    columns: columns.map(({ key, header, numeric, sort, wide, badge }) => ({ key, header, numeric, sort, wide, badge })),
    rows: rows.map((r) => ({ key: r.id, href: `/projects/${r.id}/request`, cells: columns.map((c) => c.cell(r)) })),
    totals: null,
    notes: notesFor(columns.flatMap((c) => (c.pending ? [{ header: c.header, modules: [c.pending] }] : []))),
  };
}

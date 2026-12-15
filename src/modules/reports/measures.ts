// What a report can count or sum. Server-only: builds SQL aggregates (aliases as in dimensions.ts).
import { Prisma } from "@/src/generated/prisma/client";
import { OPEN } from "./dimensions";
import type { DimensionId, MeasureId, PendingModule } from "./types";

export type MeasureFormat = "count" | "money" | "percent" | "days";

type Common = {
  id: MeasureId;
  label: string;
  /** Money is never shown to (or computed for) roles without money access: types.ts canSeeMoney. */
  money: boolean;
  format: MeasureFormat;
  /** Narrows the project list behind a figure (tile and drill-down links). */
  drill?: Partial<Record<DimensionId, string>>;
};

export type Measure = Common &
  (
    | { kind: "sql"; sql: Prisma.Sql }
    /** part / (part + rest), e.g. pass rate = passed / (passed + failed). Shown with both counts. */
    | { kind: "ratio"; part: MeasureId; rest: MeasureId }
    | { kind: "pending"; module: PendingModule }
  );

export const MEASURES: Record<MeasureId, Measure> = {
  projects: { id: "projects", label: "Projects", money: false, format: "count", kind: "sql", sql: Prisma.sql`count(*)::int` },
  active: {
    id: "active",
    label: "Active",
    money: false,
    format: "count",
    drill: { outcome: "open" },
    kind: "sql",
    sql: Prisma.sql`(count(*) FILTER (WHERE ${OPEN}))::int`,
  },
  // TODO: Final Closure → count(*) FILTER (WHERE closure signed).
  closed: { id: "closed", label: "Closed", money: false, format: "count", kind: "pending", module: "finalClosure" },
  // TODO: Validation Process → counts of closed projects by result.
  passed: { id: "passed", label: "Passed", money: false, format: "count", drill: { outcome: "passed" }, kind: "pending", module: "validationProcess" },
  failed: { id: "failed", label: "Failed", money: false, format: "count", drill: { outcome: "failed" }, kind: "pending", module: "validationProcess" },
  passRate: { id: "passRate", label: "Pass rate", money: false, format: "percent", kind: "ratio", part: "passed", rest: "failed" },
  // TODO: Final Closure → avg(closure signed − request submitted) in days.
  avgTurnaroundDays: { id: "avgTurnaroundDays", label: "Avg. turnaround (days)", money: false, format: "days", kind: "pending", module: "finalClosure" },
  // TODO: Accounts → sums of quotation / PO / payment amounts; outstanding = PO value − received.
  quotedValue: { id: "quotedValue", label: "Quoted value", money: true, format: "money", kind: "pending", module: "accounts" },
  poValue: { id: "poValue", label: "PO value", money: true, format: "money", kind: "pending", module: "accounts" },
  receivedValue: { id: "receivedValue", label: "Received", money: true, format: "money", kind: "pending", module: "accounts" },
  outstanding: { id: "outstanding", label: "Outstanding", money: true, format: "money", kind: "pending", module: "accounts" },
};

/** Modules a measure still waits for (a ratio waits for both of its parts). Empty = available. */
export function pendingModulesOf(m: Measure): PendingModule[] {
  if (m.kind === "pending") return [m.module];
  if (m.kind === "ratio") return [...pendingModulesOf(MEASURES[m.part]), ...pendingModulesOf(MEASURES[m.rest])];
  return [];
}

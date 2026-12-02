export const STAGES = [
  "REQUEST",
  "QUOTED",
  "PO_RECEIVED",
  "PROTOCOL_APPROVED",
  "DRUG_RECEIVED",
  "IN_VALIDATION",
  "CLOSURE_SIGNED",
  "LOCKED",
] as const;

export type Stage = (typeof STAGES)[number];
export type ProjectStatus = Stage | "CANCELLED";

export const STAGE_LABELS: Record<Stage, string> = {
  REQUEST: "Request",
  QUOTED: "Quoted",
  PO_RECEIVED: "PO received",
  PROTOCOL_APPROVED: "Protocol approved",
  DRUG_RECEIVED: "Drug received",
  IN_VALIDATION: "In validation",
  CLOSURE_SIGNED: "Closure signed",
  LOCKED: "Locked",
};

export type DateRangeKey = "month" | "3m" | "year" | "custom";

export type DateRange = {
  key: DateRangeKey;
  from: Date;
  to: Date;
};

export type ActionItem = {
  key: "edits" | "payments" | "stuck" | "drugRejected" | "invited";
  label: string;
  count: number;
  href: string;
};

export type KpiSummary = {
  activeProjects: number;
  newRequests: number;
  closed: number;
  passed: number;
  failed: number;
};

export type MoneySummaryData = {
  quoted: number;
  po: number;
  received: number;
  outstanding: number;
  overdue: number;
  overdueInvoices: number;
};

export type BarDatum = {
  label: string;
  /** Optional compact axis label (e.g. "Mar" for "Mar 2026"). */
  shortLabel?: string;
  value: number;
  href: string;
};

export type DashboardCharts = {
  byStage: BarDatum[];
  requestsPerMonth: BarDatum[];
  ageing: BarDatum[];
  byState: BarDatum[];
};

export type EtaRiskRow = {
  projectId: string;
  requestNo: string;
  dealer: string;
  stage: Stage;
  eta: Date;
  /** Negative = days past ETA. */
  daysLeft: number;
};

export type ActivityEntry = {
  id: string;
  user: string;
  action: string;
  recordLabel: string;
  recordHref: string;
  at: Date;
};

// Display helpers shared by the dashboard components.
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const TZ = "Asia/Kolkata";
// en-US parts so the month is always "Sep", never en-GB's "Sept".
const dateParts = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: TZ });
const timeFmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: TZ });

/** Full rupees, for tables and tooltips: ₹25,35,000 */
export const formatINR = (n: number) => inr.format(n);

/** Compact Indian units, for tiles: ₹25.35 L, ₹1.36 Cr. Pair with formatINR in a title. */
export function formatINRCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return inr.format(n);
}

/** UI date: 28 Nov 2026 (DD/MM/YYYY is for printed documents only). */
export function formatDate(d: Date): string {
  const p = Object.fromEntries(dateParts.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day} ${p.month} ${p.year}`;
}

/** 28 Nov 2026, 10:42 am — full timestamp for hovers. */
export const formatDateTime = (d: Date) => `${formatDate(d)}, ${timeFmt.format(d)}`;

/** One decimal max: 85.7%, 100%. */
export const formatPercent = (ratio: number) => `${Number((ratio * 100).toFixed(1))}%`;
/** Local date as YYYY-MM-DD, for URLs and <input type="date">. */
export const toYmd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const periodQuery = (r: DateRange) => `from=${toYmd(r.from)}&to=${toYmd(r.to)}`;

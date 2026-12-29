import {
  STAGES,
  STAGE_LABELS,
  periodQuery,
  toYmd,
  type ActionItem,
  type ActivityEntry,
  type DashboardCharts,
  type DateRange,
  type EtaRiskRow,
  type KpiSummary,
  type MoneySummaryData,
  type ProjectStatus,
  type Stage,
} from "./types";

const DAY = 86_400_000;
const ETA_WEEKS = 6;

/** ETA rule: 6 weeks after the LATER of drug receipt and protocol approval. */
export function computeEta(drugReceivedAt: Date, protocolApprovedAt: Date): Date {
  const later = Math.max(drugReceivedAt.getTime(), protocolApprovedAt.getTime());
  return new Date(later + ETA_WEEKS * 7 * DAY);
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (a: Date, b: Date) =>
  Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY);
const inRange = (d: Date | undefined, r: DateRange) =>
  d !== undefined && d >= r.from && d <= r.to;

// ---------------------------------------------------------------------------
// MOCK DATA. Everything below this line up to the exported queries goes away
// when Prisma lands; the exported function signatures stay the same.
// ---------------------------------------------------------------------------

type MockProject = {
  id: string;
  requestNo: string;
  customer: string;
  state: string;
  creditDays: number;
  status: ProjectStatus;
  createdAt: Date;
  stageEnteredAt: Date;
  milestones: Partial<Record<Stage, Date>>;
  result?: "PASS" | "FAIL";
  quoteValue: number;
  poValue: number;
  payments: { at: Date; amount: number }[];
  drugReceiptRejected: boolean;
};

const CUSTOMERS: { name: string; state: string; creditDays: number }[] = [
  { name: "Sabarmati Lifesciences Pvt. Ltd.", state: "Gujarat", creditDays: 30 },
  { name: "Narmada Parenterals Ltd.", state: "Gujarat", creditDays: 45 },
  { name: "Saurashtra Biotech Pvt. Ltd.", state: "Gujarat", creditDays: 30 },
  { name: "Konkan Biologics Pvt. Ltd.", state: "Maharashtra", creditDays: 60 },
  { name: "Sahyadri Pharma Ltd.", state: "Maharashtra", creditDays: 45 },
  { name: "Godavari Sterile Products", state: "Maharashtra", creditDays: 30 },
  { name: "Shivalik Formulations Pvt. Ltd.", state: "Himachal Pradesh", creditDays: 30 },
  { name: "Baddi Injectables Ltd.", state: "Himachal Pradesh", creditDays: 45 },
  { name: "Deccan Biopharma Pvt. Ltd.", state: "Telangana", creditDays: 60 },
  { name: "Genome Valley Therapeutics", state: "Telangana", creditDays: 30 },
  { name: "Kaveri Healthcare Pvt. Ltd.", state: "Karnataka", creditDays: 45 },
  { name: "Krishna Vaccines Ltd.", state: "Andhra Pradesh", creditDays: 30 },
  { name: "Coromandel Remedies Pvt. Ltd.", state: "Tamil Nadu", creditDays: 60 },
  { name: "Malwa Pharmaceuticals", state: "Madhya Pradesh", creditDays: 30 },
  { name: "Doon Valley Lifecare", state: "Uttarakhand", creditDays: 45 },
  { name: "Kanchenjunga Pharma Pvt. Ltd.", state: "Sikkim", creditDays: 30 },
  { name: "Aravalli Generics Ltd.", state: "Haryana", creditDays: 30 },
  { name: "Mandovi Labs Pvt. Ltd.", state: "Goa", creditDays: 45 },
];
// Weighted so the big pharma states dominate, as in real order books.
const CUSTOMER_WEIGHTS = [5, 3, 2, 5, 3, 2, 5, 3, 4, 2, 2, 2, 1, 1, 1, 1, 1, 1];

const STAFF = ["Anil Sharma", "Neha Kulkarni", "Vikram Rao", "Pooja Iyer", "Rohit Thakur"];
const MILESTONE_ACTIONS: Record<Stage, string> = {
  REQUEST: "submitted validation request",
  QUOTED: "issued quotation",
  PO_RECEIVED: "recorded purchase order",
  PROTOCOL_APPROVED: "approved protocol",
  DRUG_RECEIVED: "logged drug receipt",
  IN_VALIDATION: "started validation",
  CLOSURE_SIGNED: "signed closure report",
  LOCKED: "locked project",
};

// Deterministic PRNG so mock numbers don't jump between requests.
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted(rand: () => number) {
  const total = CUSTOMER_WEIGHTS.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < CUSTOMERS.length; i++) {
    r -= CUSTOMER_WEIGHTS[i];
    if (r < 0) return CUSTOMERS[i];
  }
  return CUSTOMERS[0];
}

function buildMockProjects(now: Date): MockProject[] {
  const rand = mulberry32(20261127);
  const today = startOfDay(now);
  const between = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

  const drafts = Array.from({ length: 90 }, () => {
    const c = pickWeighted(rand);
    const createdAt = addDays(today, -Math.floor(rand() ** 1.4 * 400));
    // Occasionally a project sits in a stage far longer than usual.
    const gap = (lo: number, hi: number) => between(lo, hi) + (rand() < 0.12 ? between(20, 45) : 0);

    const m: Partial<Record<Stage, Date>> = { REQUEST: createdAt };
    m.QUOTED = addDays(createdAt, gap(2, 6));
    m.PO_RECEIVED = addDays(m.QUOTED, gap(4, 14));
    m.PROTOCOL_APPROVED = addDays(m.PO_RECEIVED, gap(5, 12));
    m.DRUG_RECEIVED = addDays(m.PROTOCOL_APPROVED, between(-4, 10));
    const etaBase = computeEta(m.DRUG_RECEIVED, m.PROTOCOL_APPROVED);
    // Drug may arrive before protocol approval; validation starts after both.
    const ready = m.DRUG_RECEIVED > m.PROTOCOL_APPROVED ? m.DRUG_RECEIVED : m.PROTOCOL_APPROVED;
    m.IN_VALIDATION = addDays(ready, between(1, 4));
    // About a third of projects slip past their ETA.
    m.CLOSURE_SIGNED = addDays(etaBase, between(-6, 4) + (rand() < 0.35 ? between(6, 35) : 0));
    m.LOCKED = addDays(m.CLOSURE_SIGNED, between(2, 8));

    // Keep only milestones that have happened; current stage = last one reached.
    let stage: Stage = "REQUEST";
    for (const s of STAGES) {
      const at = m[s];
      if (at && at <= today) stage = s;
      else delete m[s];
    }
    const drugReceiptRejected = stage === "PROTOCOL_APPROVED" && rand() < 0.3;
    const cancelled = rand() < 0.05;

    const quoteValue = m.QUOTED ? between(30, 240) * 5000 : 0;
    const poValue = m.PO_RECEIVED ? Math.round((quoteValue * between(88, 100)) / 100 / 1000) * 1000 : 0;
    const payments: { at: Date; amount: number }[] = [];
    if (m.PO_RECEIVED && rand() < 0.8) {
      const advanceAt = addDays(m.PO_RECEIVED, between(3, 15));
      if (advanceAt <= today) payments.push({ at: advanceAt, amount: Math.round(poValue * 0.5) });
    }
    if (m.CLOSURE_SIGNED && rand() < 0.7) {
      const balanceAt = addDays(m.CLOSURE_SIGNED, between(5, c.creditDays + 20));
      if (balanceAt <= today) {
        const paid = payments.reduce((a, p) => a + p.amount, 0);
        payments.push({ at: balanceAt, amount: poValue - paid });
      }
    }

    return {
      customer: c.name,
      state: c.state,
      creditDays: c.creditDays,
      status: cancelled ? ("CANCELLED" as const) : stage,
      createdAt,
      stageEnteredAt: m[stage] ?? createdAt,
      milestones: m,
      result: m.CLOSURE_SIGNED ? (rand() < 0.14 ? ("FAIL" as const) : ("PASS" as const)) : undefined,
      quoteValue,
      poValue,
      payments,
      drugReceiptRejected,
    };
  });

  return drafts
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((p, i) => {
      const n = String(i + 1).padStart(4, "0");
      return { ...p, id: `prj_${n}`, requestNo: `OFV-${n}` };
    });
}

function mockProjects() {
  return buildMockProjects(new Date());
}

const isOpen = (p: MockProject) => p.status !== "LOCKED" && p.status !== "CANCELLED";
const projectHref = (id: string) => `/projects/${id}`;

// ---------------------------------------------------------------------------
// Exported queries: components consume only these.
// ---------------------------------------------------------------------------

/** Days in the current stage before a project counts as stuck. */
export async function getStuckThresholdDays(): Promise<number> {
  // TODO: replace with Prisma (settings table)
  return 14;
}

export async function getActionQueue(): Promise<ActionItem[]> {
  // TODO: replace with Prisma
  const now = new Date();
  const projects = mockProjects();
  const n = await getStuckThresholdDays();
  const stuck = projects.filter((p) => isOpen(p) && daysBetween(p.stageEnteredAt, now) > n).length;
  const drugRejected = projects.filter((p) => p.status !== "CANCELLED" && p.drugReceiptRejected).length;

  return [
    { key: "edits", label: "Customer edits pending approval", count: 3, href: "/approvals" },
    { key: "payments", label: "Payments awaiting review", count: 4, href: "/accounts?status=pending_review" },
    { key: "stuck", label: `Projects stuck in stage > ${n} days`, count: stuck, href: "/projects?stuck=1" },
    { key: "drugRejected", label: "Drug receipts rejected, no follow-up", count: drugRejected, href: "/projects?drugReceipt=rejected" },
    { key: "invited", label: "Users invited but not activated", count: 0, href: "/staff?status=invited" },
  ];
}

export async function getKpiSummary(range: DateRange): Promise<KpiSummary> {
  // TODO: replace with Prisma
  const projects = mockProjects();
  const closedInRange = projects.filter(
    (p) => p.status !== "CANCELLED" && inRange(p.milestones.CLOSURE_SIGNED, range),
  );
  return {
    activeProjects: projects.filter(isOpen).length,
    newRequests: projects.filter((p) => inRange(p.createdAt, range)).length,
    closed: closedInRange.length,
    passed: closedInRange.filter((p) => p.result === "PASS").length,
    failed: closedInRange.filter((p) => p.result === "FAIL").length,
  };
}

export async function getMoneySummary(range: DateRange): Promise<MoneySummaryData> {
  // TODO: replace with Prisma
  const now = new Date();
  const projects = mockProjects().filter((p) => p.status !== "CANCELLED");
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

  let outstanding = 0;
  let overdue = 0;
  let overdueInvoices = 0;
  for (const p of projects) {
    if (!p.milestones.PO_RECEIVED) continue;
    const due = p.poValue - sum(p.payments.map((x) => x.amount));
    if (due <= 0) continue;
    outstanding += due;
    // Invoice raised at closure; overdue once credit days have elapsed.
    const invoicedAt = p.milestones.CLOSURE_SIGNED;
    if (invoicedAt && daysBetween(invoicedAt, now) > p.creditDays) {
      overdue += due;
      overdueInvoices++;
    }
  }

  return {
    quoted: sum(projects.filter((p) => inRange(p.milestones.QUOTED, range)).map((p) => p.quoteValue)),
    po: sum(projects.filter((p) => inRange(p.milestones.PO_RECEIVED, range)).map((p) => p.poValue)),
    received: sum(projects.flatMap((p) => p.payments).filter((x) => inRange(x.at, range)).map((x) => x.amount)),
    outstanding,
    overdue,
    overdueInvoices,
  };
}

export async function getDashboardCharts(range: DateRange): Promise<DashboardCharts> {
  // TODO: replace with Prisma
  const now = new Date();
  const all = mockProjects().filter((p) => p.status !== "CANCELLED");
  const inPeriod = all.filter((p) => inRange(p.createdAt, range));
  const q = periodQuery(range);

  const byStage = STAGES.map((s) => ({
    label: STAGE_LABELS[s],
    value: inPeriod.filter((p) => p.status === s).length,
    href: `/projects?stage=${s}&${q}`,
  }));

  // Fixed window: last 12 calendar months ending this month.
  const monthFmt = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric" });
  const shortFmt = new Intl.DateTimeFormat("en-IN", { month: "short" });
  const requestsPerMonth = Array.from({ length: 12 }, (_, i) => {
    const start = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    return {
      label: monthFmt.format(start),
      shortLabel: shortFmt.format(start),
      value: all.filter((p) => p.createdAt >= start && p.createdAt < end).length,
      line: all.filter(({ milestones: { CLOSURE_SIGNED: at } }) => at && at >= start && at < end).length,
      href: `/projects?requestMonth=${toYmd(start).slice(0, 7)}`,
    };
  });

  const buckets: [string, number, number][] = [
    ["0–30", 0, 30],
    ["31–60", 31, 60],
    ["61–90", 61, 90],
    ["90+", 91, Infinity],
  ];
  const ageingPool = inPeriod.filter(isOpen).map((p) => daysBetween(p.stageEnteredAt, now));
  const ageing = buckets.map(([label, lo, hi]) => ({
    label: `${label} days`,
    shortLabel: label,
    value: ageingPool.filter((d) => d >= lo && d <= hi).length,
    href: `/projects?ageing=${lo}-${hi === Infinity ? "" : hi}&${q}`,
  }));

  const stateCounts = new Map<string, number>();
  for (const p of inPeriod) stateCounts.set(p.state, (stateCounts.get(p.state) ?? 0) + 1);
  const sorted = [...stateCounts].sort((a, b) => b[1] - a[1]);
  const byState = sorted.slice(0, 8).map(([state, value]) => ({
    label: state,
    value,
    href: `/projects?state=${encodeURIComponent(state)}&${q}`,
  }));
  const other = sorted.slice(8).reduce((a, [, v]) => a + v, 0);
  if (other > 0) {
    const top = byState.map((s) => encodeURIComponent(s.label)).join(",");
    byState.push({ label: "Other", value: other, href: `/projects?stateNotIn=${top}&${q}` });
  }

  return { byStage, requestsPerMonth, ageing, byState };
}

/** Open projects due within 7 days or past ETA, soonest first. Not date-filtered. */
export async function getEtaRisk(): Promise<EtaRiskRow[]> {
  // TODO: replace with Prisma
  const now = new Date();
  return mockProjects()
    .filter((p) => p.status !== "CANCELLED" && p.status !== "CLOSURE_SIGNED" && p.status !== "LOCKED")
    .flatMap((p) => {
      const { DRUG_RECEIVED, PROTOCOL_APPROVED } = p.milestones;
      if (!DRUG_RECEIVED || !PROTOCOL_APPROVED || p.status === "CANCELLED") return [];
      const eta = computeEta(DRUG_RECEIVED, PROTOCOL_APPROVED);
      const daysLeft = daysBetween(now, eta);
      if (daysLeft > 7) return [];
      return [{ projectId: p.id, requestNo: p.requestNo, customer: p.customer, stage: p.status, eta, daysLeft }];
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export async function getRecentActivity(limit = 15): Promise<ActivityEntry[]> {
  // TODO: replace with Prisma (audit_log, ORDER BY created_at DESC LIMIT n)
  const now = new Date();
  const rand = mulberry32(7);
  const latest = now.getTime() - 5 * 60_000;
  return mockProjects()
    .flatMap((p) =>
      STAGES.flatMap((s) => {
        const day = p.milestones[s];
        if (!day) return [];
        const at = new Date(Math.min(day.getTime() + (9 + rand() * 9) * 3_600_000, latest));
        return [{
          id: `${p.id}-${s}`,
          user: s === "REQUEST" ? `${p.customer.split(" ")[0]} (customer)` : STAFF[Math.floor(rand() * STAFF.length)],
          action: MILESTONE_ACTIONS[s],
          recordLabel: p.requestNo,
          recordHref: projectHref(p.id),
          at,
        }];
      }),
    )
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
}

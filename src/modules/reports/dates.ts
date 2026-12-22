// Report periods, in India time. IST is UTC+5:30 all year (no DST), so a fixed offset is exact.
// Dates are plain YYYY-MM-DD strings (IST calendar days). Pure: safe in client components.

const IST_OFFSET_MS = 330 * 60_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const RANGE_OPTIONS = [
  { key: "month", label: "This month" },
  { key: "3m", label: "Last 3 months" },
  { key: "12m", label: "Last 12 months" },
  { key: "year", label: "This year" },
  { key: "lastYear", label: "Last year" },
  { key: "all", label: "All time" },
  { key: "custom", label: "Custom" },
] as const;
export type RangeKey = (typeof RANGE_OPTIONS)[number]["key"];
export const RANGE_KEYS = RANGE_OPTIONS.map((o) => o.key) as readonly RangeKey[];

/** Inclusive IST days. `from` null = all time. `to` is never after today. */
export type DateRange = { key: RangeKey; from: string | null; to: string };

const pad = (n: number) => String(n).padStart(2, "0");
/** Normalising: ymd(2026, 0, 1) is 2025-12-01. */
const ymd = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};
const parts = (s: string) => s.split("-").map(Number) as [number, number, number];

export const isYmd = (s: string | undefined): s is string => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = parts(s);
  return ymd(y, m, d) === s;
};

/** Today's date in India. */
export function todayIst(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export const addDays = (s: string, n: number) => {
  const [y, m, d] = parts(s);
  return ymd(y, m, d + n);
};

/** Whole days from `a` to `b`. */
export const daysBetween = (a: string, b: string) => {
  const [ya, ma, da] = parts(a);
  const [yb, mb, db] = parts(b);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
};

/** The IST calendar day of an instant. */
export const istDay = (d: Date) => todayIst(d);

/**
 * UTC wall-clock time ("2026-11-30 18:30:00") at which an IST day starts. Prisma stores DateTime as
 * UTC in TIMESTAMP(3) columns, so this compares directly and keeps the column's index usable.
 */
export function istDayStartUtc(day: string): string {
  const [y, m, d] = parts(day);
  return new Date(Date.UTC(y, m - 1, d) - IST_OFFSET_MS).toISOString().replace("T", " ").slice(0, 19);
}

/** Untrusted key/from/to → a valid range ending no later than today. Bad custom dates fall back to this month. */
export function resolveRange(key: RangeKey, from: string | undefined, to: string | undefined, today: string): DateRange {
  const [y, m] = parts(today);
  switch (key) {
    case "month":
      return { key, from: ymd(y, m, 1), to: today };
    case "3m":
      return { key, from: ymd(y, m - 2, 1), to: today };
    case "12m":
      return { key, from: ymd(y, m - 11, 1), to: today };
    case "year":
      return { key, from: ymd(y, 1, 1), to: today };
    case "lastYear":
      return { key, from: ymd(y - 1, 1, 1), to: ymd(y - 1, 12, 31) };
    case "all":
      return { key, from: null, to: today };
    case "custom": {
      if (!isYmd(from) || !isYmd(to)) return { key, from: ymd(y, m, 1), to: today };
      const [a, b] = from <= to ? [from, to] : [to, from];
      const end = b > today ? today : b;
      return { key, from: a > end ? end : a, to: end };
    }
  }
}

/** UI date for a YYYY-MM-DD day: 28 Nov 2026. */
export function formatDay(day: string): string {
  const [y, m, d] = parts(day);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Printed documents: 28/11/2026. */
export function formatPrintDay(day: string): string {
  const [y, m, d] = parts(day);
  return `${pad(d)}/${pad(m)}/${y}`;
}

/** "1 Dec 2026 – 15 Dec 2026", or "All time · to 15 Dec 2026". */
export function rangeCaption(r: DateRange, fmt: (day: string) => string = formatDay): string {
  return r.from ? `${fmt(r.from)} – ${fmt(r.to)}` : `All time · to ${fmt(r.to)}`;
}

/** "2026-11" → "Nov 2026". */
export const monthLabel = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
/** "2026-11" → "Nov". */
export const monthShort = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1];

/** Month keys (YYYY-MM) from the month of `from` to the month of `to`, inclusive. */
export function monthsBetween(from: string, to: string): string[] {
  const [fy, fm] = parts(from);
  const [ty, tm] = parts(to);
  const out: string[] = [];
  for (let y = fy, m = fm; y < ty || (y === ty && m <= tm); m === 12 ? ((y += 1), (m = 1)) : (m += 1)) {
    out.push(`${y}-${pad(m)}`);
  }
  return out;
}

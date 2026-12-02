import Form from "next/form";
import Link from "next/link";
import { buttonClass } from "@/src/components/ui/Button";
import { focusRing, input } from "@/src/components/ui/styles";
import { toYmd, type DateRange, type DateRangeKey } from "../types";

type SearchParams = Record<string, string | string[] | undefined>;

const OPTIONS: { key: DateRangeKey; label: string }[] = [
  { key: "month", label: "This month" },
  { key: "3m", label: "Last 3 months" },
  { key: "year", label: "This year" },
  { key: "custom", label: "Custom" },
];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

function parseYmd(s: string | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

/** Turns untrusted ?range/from/to into a valid range ending no later than today; bad input falls back to this month. */
export function resolveRange(sp: SearchParams, now: Date): DateRange {
  const key = one(sp.range);
  const today = endOfDay(now);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  if (key === "custom") {
    const a = parseYmd(one(sp.from));
    const b = parseYmd(one(sp.to));
    if (a && b) {
      const [from, to] = a <= b ? [a, b] : [b, a];
      const end = endOfDay(to) > today ? today : endOfDay(to);
      return { key, from: from > end ? monthStart : from, to: end };
    }
    return { key, from: monthStart, to: today };
  }
  if (key === "3m") return { key, from: new Date(now.getFullYear(), now.getMonth() - 2, 1), to: today };
  if (key === "year") return { key, from: new Date(now.getFullYear(), 0, 1), to: today };
  return { key: "month", from: monthStart, to: today };
}

export function DateRangeFilter({ range, today }: { range: DateRange; today: Date }) {
  return (
    <div className="flex flex-col items-start gap-3 sm:items-end">
      <nav aria-label="Date range" className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1">
        {OPTIONS.map((o) => {
          const current = o.key === range.key;
          return (
            <Link
              key={o.key}
              href={`/dashboard?range=${o.key}`}
              aria-current={current ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150 ease-out ${focusRing} ${
                current ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {o.label}
            </Link>
          );
        })}
      </nav>
      {range.key === "custom" && (
        <Form action="/dashboard" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="range" value="custom" />
          <label className="text-sm font-medium text-slate-700">
            <span className="mb-1.5 block">From</span>
            <input type="date" name="from" required max={toYmd(today)} defaultValue={toYmd(range.from)} className={`${input} w-40 tabular-nums`} />
          </label>
          <label className="text-sm font-medium text-slate-700">
            <span className="mb-1.5 block">To</span>
            <input type="date" name="to" required max={toYmd(today)} defaultValue={toYmd(range.to)} className={`${input} w-40 tabular-nums`} />
          </label>
          <button type="submit" className={buttonClass("secondary")}>Apply</button>
        </Form>
      )}
    </div>
  );
}

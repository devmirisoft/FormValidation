import Link from "next/link";
import { Activity } from "lucide-react";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card, textLink } from "@/src/components/ui/styles";
import { formatDateTime, type ActivityEntry } from "../types";

const UNITS: [string, number][] = [
  ["y", 31_536_000],
  ["mo", 2_592_000],
  ["w", 604_800],
  ["d", 86_400],
  ["h", 3_600],
  ["m", 60],
];

/** "2h ago", "3d ago", "just now". */
export function ago(at: Date, now: Date) {
  const s = Math.max(0, (now.getTime() - at.getTime()) / 1000);
  for (const [unit, sec] of UNITS) if (s >= sec) return `${Math.floor(s / sec)}${unit} ago`;
  return "just now";
}

export function ActivityFeed({ entries }: { entries: ActivityEntry[] }) {
  if (entries.length === 0) {
    return (
      <div className={card}>
        <EmptyState icon={Activity} title="No activity yet" description="Changes to projects will show up here." />
      </div>
    );
  }
  const now = new Date();
  return (
    <ol className={`${card} divide-y divide-slate-100`}>
      {entries.map((e) => (
        <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-5 py-3 text-sm">
          <p className="text-slate-700">
            <span className="font-medium text-slate-900">{e.user}</span> {e.action}{" "}
            <Link href={e.recordHref} className={`${textLink} tabular-nums`}>{e.recordLabel}</Link>
          </p>
          <time dateTime={e.at.toISOString()} title={formatDateTime(e.at)} className="shrink-0 text-xs tabular-nums text-slate-500">
            {ago(e.at, now)}
          </time>
        </li>
      ))}
    </ol>
  );
}

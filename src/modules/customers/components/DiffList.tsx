import { ArrowRight } from "lucide-react";
import type { FieldDiff } from "../schema";
import { FIELD_LABELS, displayValue } from "../options";

/** Field-level before → after, for the activity feed and approvals. */
export function DiffList({ changes, staffNames }: { changes: FieldDiff; staffNames?: Record<string, string> }) {
  const entries = Object.entries(changes);
  if (!entries.length) return null;
  return (
    <dl className="mt-2 space-y-1 text-sm">
      {entries.map(([field, { from, to }]) => (
        <div key={field} className="flex flex-wrap items-baseline gap-x-2">
          <dt className="text-slate-500">{FIELD_LABELS[field] ?? field}</dt>
          <dd className="flex flex-wrap items-center gap-x-1.5 text-slate-700">
            <span className="text-slate-500 line-through decoration-slate-300">{displayValue(field, from, staffNames)}</span>
            <ArrowRight size={14} strokeWidth={1.75} className="text-slate-400" aria-label="changed to" />
            <span className="text-slate-900">{displayValue(field, to, staffNames)}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Collects staff ids mentioned in diffs, so callers can look their names up in one query. */
export function staffIdsIn(diffs: FieldDiff[]): string[] {
  const ids = new Set<string>();
  for (const d of diffs) {
    const a = d.assignedStaffId;
    if (a?.from) ids.add(a.from);
    if (a?.to) ids.add(a.to);
  }
  return [...ids];
}

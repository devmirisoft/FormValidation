import { StatTile } from "@/src/components/ui/StatTile";
import { formatINR, formatINRCompact, formatPercent } from "@/src/modules/dashboard/admin/types";
import { rangeCaption } from "../dates";
import type { GroupedReport } from "../definitions";
import { drillHref, type ReportQuery } from "../engine";
import { MEASURES, pendingModulesOf } from "../measures";
import { measureLabel } from "../table";
import { availableOnce, lowerFirst, type MeasureId, type MeasureValues } from "../types";

const countFmt = new Intl.NumberFormat("en-IN");

/** Up to four period totals. A figure that needs an unbuilt module says so instead of showing 0. */
export function ReportSummary({ def, q, totals }: { def: GroupedReport; q: ReportQuery; totals: MeasureValues }) {
  const period = def.asOfToday ? "As of today" : rangeCaption(q.range);
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {def.tiles.slice(0, 4).map((id: MeasureId) => {
        const m = MEASURES[id];
        const label = measureLabel(def, m);
        const pending = pendingModulesOf(m);
        if (pending.length) {
          return <StatTile key={id} label={label} value={<span className="text-slate-500">—</span>} caption={availableOnce(pending)} />;
        }
        const v = totals[id] ?? null;
        const href = drillHref(def, q, m.drill ?? {});
        if (m.kind === "ratio") {
          const part = totals[m.part] ?? 0;
          const rest = totals[m.rest] ?? 0;
          return (
            <StatTile
              key={id}
              label={label}
              value={v === null ? "—" : formatPercent(v)}
              caption={`${part} ${lowerFirst(MEASURES[m.part].label)} · ${rest} ${lowerFirst(MEASURES[m.rest].label)}`}
              href={href}
            />
          );
        }
        if (v === null) return <StatTile key={id} label={label} value="—" caption={period} href={href} />;
        if (m.format === "money") {
          return <StatTile key={id} label={label} value={formatINRCompact(v)} valueTitle={formatINR(v)} caption={period} href={href} />;
        }
        return (
          <StatTile key={id} label={label} value={m.format === "days" ? v.toFixed(1) : countFmt.format(v)} caption={period} href={href} />
        );
      })}
    </div>
  );
}

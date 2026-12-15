import { BarChart, type BarDatum } from "@/src/components/ui/BarChart";
import type { GroupedReport } from "../definitions";
import { DIMENSIONS } from "../dimensions";
import { MEASURES } from "../measures";
import { measureLabel } from "../table";
import { lowerFirst } from "../types";

/** The report's one chart: single series (ui_design.md §7); bars lead to the projects behind them. */
export function ReportChart({ def, series }: { def: GroupedReport; series: BarDatum[] }) {
  if (!def.chart) return null;
  const dim = DIMENSIONS[def.dimension];
  const label = measureLabel(def, MEASURES[def.chart.measure]);
  const top = def.chart.top && series.some((d) => d.label === "Other") ? `, top ${def.chart.top}` : "";
  return (
    <BarChart
      title={`${label} by ${lowerFirst(dim.label)}${top}`}
      data={series}
      orientation={def.chart.type === "bar" ? "horizontal" : "vertical"}
      categoryLabel={dim.label}
      valueLabel={lowerFirst(label)}
    />
  );
}

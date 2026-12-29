"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { ChartColumn, Table } from "lucide-react";
import { buttonClass } from "./Button";
import { EmptyState } from "./EmptyState";
import { card, iconProps, sectionHeading, tableHeadCell, textLink } from "./styles";

export type BarDatum = {
  label: string;
  /** Optional compact axis label (e.g. "Mar" for "Mar 2026"). */
  shortLabel?: string;
  value: number;
  /** Second measure in the same unit, drawn as a line over the bars. Needs `lineLabel`; vertical charts only. */
  line?: number;
  /** Where the bar leads: the records behind it. */
  href: string;
};

/** Bars, optionally with a line over them on the same axis. Tooltip on every mark, legend for two series, "View as table". */
type Props = {
  /** Names the series; a legend appears only with a line. */
  title: string;
  data: BarDatum[];
  orientation: "horizontal" | "vertical";
  /** Table header for the category column, e.g. "Stage". */
  categoryLabel: string;
  /** Unit for values, e.g. "projects". With a line: the name of the bars. */
  valueLabel: string;
  /** Names the line and turns it on, e.g. "closed". Same unit as the bars: they share one axis. */
  lineLabel?: string;
};

const THICK = 24;
const GAP = 2;
const R = 4;
const FONT = 12;
// ponytail: estimated glyph width at 12px; switch to getComputedTextLength if labels ever clip.
const CHAR_W = 6.8;
const textW = (s: string) => s.length * CHAR_W;

function ticksFor(max: number): number[] {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? mag * 10);
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}

function fit(s: string, px: number) {
  const n = Math.floor(px / CHAR_W);
  return s.length <= n ? s : `${s.slice(0, Math.max(1, n - 1))}…`;
}

// Rounded at the data end, square at the baseline.
function hBar(x: number, y: number, len: number, h: number) {
  const r = Math.min(R, len, h / 2);
  return `M${x},${y}H${x + len - r}A${r},${r} 0 0 1 ${x + len},${y + r}V${y + h - r}A${r},${r} 0 0 1 ${x + len - r},${y + h}H${x}Z`;
}
function vBar(x: number, base: number, w: number, len: number) {
  const r = Math.min(R, len, w / 2);
  const top = base - len;
  return `M${x},${base}V${top + r}A${r},${r} 0 0 1 ${x + r},${top}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${top + r}V${base}Z`;
}

/** Smooth line through the points; flat at each one, so it never dips below or overshoots a value. */
function smoothLine(points: { x: number; y: number }[]) {
  return points
    .map((p, i) => {
      if (i === 0) return `M${p.x},${p.y}`;
      const prev = points[i - 1];
      const mid = (prev.x + p.x) / 2;
      return `C${mid},${prev.y} ${mid},${p.y} ${p.x},${p.y}`;
    })
    .join("");
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The path as a CSS property, which browsers can transition; the `d` attribute stays as the fallback. */
const morph = (d: string) => ({ d: `path("${d}")` }) as CSSProperties;

function Legend({ bars, line }: { bars: string; line: string }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
      <li className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-xs bg-chart-1" aria-hidden /> {capitalize(bars)}
      </li>
      <li className="flex items-center gap-1.5">
        <span className="relative flex h-2.5 w-4 items-center" aria-hidden>
          <span className="h-0.5 w-full bg-chart-2" />
          <span className="absolute left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-chart-2" />
        </span>
        {capitalize(line)}
      </li>
    </ul>
  );
}

export function BarChart({ title, data, orientation, categoryLabel, valueLabel, lineLabel }: Props) {
  const [asTable, setAsTable] = useState(false);
  const titleId = useId();
  const empty = data.length === 0 || data.every((d) => d.value === 0 && !d.line);

  return (
    <section aria-labelledby={titleId} className={`${card} p-5`}>
      <div className="mb-4 flex min-h-9 items-center justify-between gap-2">
        <h3 id={titleId} className={sectionHeading}>{title}</h3>
        {!empty && (
          <button
            type="button"
            aria-pressed={asTable}
            onClick={() => setAsTable((v) => !v)}
            className={buttonClass("ghost", "-mr-2 print:hidden")}
          >
            {asTable ? <ChartColumn {...iconProps} /> : <Table {...iconProps} />}
            {asTable ? "View as chart" : "View as table"}
          </button>
        )}
      </div>
      {empty ? (
        <EmptyState icon={ChartColumn} title="No data for this period" description="Try a longer date range." />
      ) : asTable ? (
        <DataTable title={title} data={data} categoryLabel={categoryLabel} valueLabel={valueLabel} lineLabel={lineLabel} />
      ) : (
        <>
          {lineLabel && <Legend bars={valueLabel} line={lineLabel} />}
          <Plot title={title} data={data} orientation={orientation} valueLabel={valueLabel} lineLabel={lineLabel} />
        </>
      )}
    </section>
  );
}

function DataTable({ title, data, categoryLabel, valueLabel, lineLabel }: Omit<Props, "orientation">) {
  return (
    <div className="-mx-5 -mb-5 max-h-80 overflow-auto border-t border-slate-200">
      <table className="w-full text-sm">
        <caption className="sr-only">{title}</caption>
        <thead className="border-b border-slate-200 bg-slate-50 text-left">
          <tr>
            <th scope="col" className={tableHeadCell}>{categoryLabel}</th>
            <th scope="col" className={`${tableHeadCell} text-right`}>{valueLabel}</th>
            {lineLabel && <th scope="col" className={`${tableHeadCell} text-right`}>{lineLabel}</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.map((d) => (
            <tr key={d.label} className="h-11 hover:bg-slate-50">
              <th scope="row" className="px-4 text-left font-normal">
                <Link href={d.href} className={textLink}>{d.label}</Link>
              </th>
              <td className="px-4 text-right tabular-nums text-slate-700">{d.value}</td>
              {lineLabel && <td className="px-4 text-right tabular-nums text-slate-700">{d.line ?? 0}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Line = { x1: number; y1: number; x2: number; y2: number; baseline: boolean; label: string; lx: number; ly: number; anchor: "middle" | "end" };
type Geometry = {
  height: number;
  bars: {
    path: string;
    hit: { x: number; y: number; w: number; h: number };
    tip: { x: number; y: number };
    value?: { x: number; y: number; anchor: "start" | "middle" };
    axis?: { x: number; y: number; text: string };
    point?: { x: number; y: number };
  }[];
  grid: Line[];
};

function layout(data: BarDatum[], orientation: Props["orientation"], w: number): Geometry {
  const ticks = ticksFor(Math.max(...data.map((d) => Math.max(d.value, d.line ?? 0))));
  const top = ticks[ticks.length - 1];
  const maxValueW = Math.max(...data.map((d) => textW(String(d.value))));

  if (orientation === "horizontal") {
    const band = THICK + GAP;
    const labelW = Math.min(Math.max(...data.map((d) => textW(d.label))) + 8, w * 0.4);
    const x0 = labelW;
    const plotW = Math.max(40, w - x0 - maxValueW - 8);
    const plotH = data.length * band;
    const sx = (v: number) => (v / top) * plotW;
    return {
      height: plotH + 20,
      grid: ticks.map((t) => ({
        x1: x0 + sx(t), y1: 0, x2: x0 + sx(t), y2: plotH, baseline: t === 0,
        label: String(t), lx: x0 + sx(t), ly: plotH + 15, anchor: "middle",
      })),
      bars: data.map((d, i) => {
        const y = i * band + GAP / 2;
        const len = sx(d.value);
        return {
          path: hBar(x0, y, len, THICK),
          hit: { x: 0, y: i * band, w, h: band },
          tip: { x: Math.min(Math.max(x0 + len, 70), w - 70), y },
          value: { x: x0 + len + 4, y: y + THICK / 2, anchor: "start" },
          axis: { x: labelW - 8, y: y + THICK / 2, text: fit(d.label, labelW - 8) },
        };
      }),
    };
  }

  const height = 220;
  const x0 = textW(String(top)) + 8;
  const plotTop = 18;
  const base = height - 22;
  const band = (w - x0) / data.length;
  const barW = Math.max(1, Math.min(THICK, band - GAP));
  const sy = (v: number) => (v / (top || 1)) * (base - plotTop);
  const axisLabelW = Math.max(...data.map((d) => textW(d.shortLabel ?? d.label))) + 6;
  const every = Math.ceil(axisLabelW / band); // skip axis labels rather than overlap
  return {
    height,
    grid: ticks.map((t) => ({
      x1: x0, y1: base - sy(t), x2: w, y2: base - sy(t), baseline: t === 0,
      label: String(t), lx: x0 - 6, ly: base - sy(t) + 4, anchor: "end",
    })),
    bars: data.map((d, i) => {
      const cx = x0 + i * band + band / 2;
      const len = sy(d.value);
      const lineLen = d.line === undefined ? 0 : sy(d.line);
      return {
        path: vBar(cx - barW / 2, base, barW, len),
        point: d.line === undefined ? undefined : { x: cx, y: base - lineLen },
        hit: { x: x0 + i * band, y: 0, w: band, h: height },
        tip: { x: Math.min(Math.max(cx, 70), w - 70), y: base - Math.max(len, lineLen) - 6 },
        // With a line the numbers would collide with it; the tooltip and the table have them.
        value: d.line === undefined && textW(String(d.value)) <= band - GAP ? { x: cx, y: base - len - 5, anchor: "middle" } : undefined,
        axis: i % every === 0 ? { x: cx, y: base + 16, text: d.shortLabel ?? d.label } : undefined,
      };
    }),
  };
}

function Plot({ title, data, orientation, valueLabel, lineLabel }: Omit<Props, "categoryLabel">) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  // New data (a filter changed) glides to its new shape; a new width (window, sidebar) must follow at once.
  const [drawn, setDrawn] = useState({ data, width, glide: false });
  if (drawn.data !== data || drawn.width !== width) setDrawn({ data, width, glide: drawn.width === width });
  const glide = drawn.glide ? "transition-[d,cx,cy,opacity] duration-300 ease-smooth" : "transition-opacity duration-150 ease-out";

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const placeholderH = orientation === "horizontal" ? data.length * (THICK + GAP) + 20 : 220;
  const g = width > 0 ? layout(data, orientation, width) : null;
  const mark = active !== null && active < data.length ? active : null; // the data may have shrunk under the pointer
  const tip = g && mark !== null ? g.bars[mark].tip : null;
  const points = g && lineLabel ? g.bars.flatMap((b) => b.point ?? []) : [];
  const linePath = smoothLine(points);
  const middle = orientation === "horizontal" ? "middle" : "auto";

  return (
    <div ref={ref} className="relative" style={{ minHeight: placeholderH }}>
      {g && (
        <svg
          width={width}
          height={g.height}
          // The viewBox lets print (a narrower page) scale the chart down instead of clipping it.
          viewBox={`0 0 ${width} ${g.height}`}
          role="group"
          aria-label={title}
          className="block h-auto max-w-full overflow-visible"
          onKeyDown={(e) => e.key === "Escape" && setActive(null)}
        >
          {/* Gridlines are drawn first; the baseline goes on top of the bars below. */}
          <g aria-hidden fontSize={FONT} className="fill-slate-500">
            {g.grid.map((l) => (
              <g key={l.label}>
                {!l.baseline && <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} className="stroke-slate-100" strokeWidth={1} />}
                <text x={l.lx} y={l.ly} textAnchor={l.anchor} className="tabular-nums">{l.label}</text>
              </g>
            ))}
          </g>
          {data.map((d, i) => {
            const b = g.bars[i];
            return (
              <a
                key={d.label}
                href={d.href}
                aria-label={`${d.label}: ${d.value} ${valueLabel}${lineLabel ? `, ${d.line ?? 0} ${lineLabel}` : ""}`}
                className="group outline-none"
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              >
                <rect
                  x={b.hit.x} y={b.hit.y} width={b.hit.w} height={b.hit.h} rx={4}
                  className="fill-transparent transition-colors duration-150 ease-out group-hover:fill-molten-50 group-focus-visible:fill-molten-50 group-focus-visible:stroke-brand-600/40 group-focus-visible:stroke-2"
                />
                <path
                  d={b.path}
                  style={morph(b.path)}
                  className={`fill-chart-1 [transform-box:fill-box] ${orientation === "horizontal" ? "animate-bar-x origin-left" : "animate-bar-y origin-bottom"} ${glide} ${mark !== null && mark !== i ? "opacity-40" : ""}`}
                />
                {b.value && (
                  <text x={b.value.x} y={b.value.y} textAnchor={b.value.anchor} dominantBaseline={middle} fontSize={FONT} fontWeight={500} className="fill-slate-700 tabular-nums" aria-hidden>
                    {d.value}
                  </text>
                )}
                {b.axis && (
                  <text x={b.axis.x} y={b.axis.y} textAnchor={orientation === "horizontal" ? "end" : "middle"} dominantBaseline={middle} fontSize={FONT} className="fill-slate-500" aria-hidden>
                    {b.axis.text}
                  </text>
                )}
              </a>
            );
          })}
          {g.grid
            .filter((l) => l.baseline)
            .map((l) => (
              <line key="baseline" x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} className="stroke-slate-300" strokeWidth={1} aria-hidden />
            ))}
          {points.length > 0 && (
            <g aria-hidden className="pointer-events-none">
              <path
                d={linePath}
                style={morph(linePath)}
                pathLength={1}
                strokeDasharray={1}
                className={`animate-line fill-none stroke-chart-2 stroke-2 ${glide}`}
              />
              {points.map((p, i) => (
                <circle
                  key={data[i].label}
                  cx={p.x}
                  cy={p.y}
                  r={4}
                  style={{ cx: p.x, cy: p.y, scale: mark === i ? 1.5 : 1 }}
                  className="origin-center animate-marker fill-chart-2 stroke-white stroke-2 transition-[scale,cx,cy] duration-150 ease-out [transform-box:fill-box]"
                />
              ))}
            </g>
          )}
        </svg>
      )}
      {tip && mark !== null && (
        <div
          role="tooltip"
          className="animate-fade-in pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-control bg-slate-900 px-2 py-1 text-xs whitespace-nowrap text-white"
          style={{ left: tip.x, top: tip.y }}
        >
          {data[mark].label}: <span className="font-medium tabular-nums">{data[mark].value}</span> {valueLabel}
          {lineLabel && <> · <span className="font-medium tabular-nums">{data[mark].line ?? 0}</span> {lineLabel}</>}
        </div>
      )}
    </div>
  );
}

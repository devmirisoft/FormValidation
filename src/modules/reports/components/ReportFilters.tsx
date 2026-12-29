"use client";

import { useId, type ReactNode } from "react";
import { LoaderCircle, X } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { segmentedItem, segmentedTrack, useSlidingThumb } from "@/src/components/ui/SegmentedTabs";
import { useFilters } from "@/src/components/ui/TableFilters";
import { focusRing, iconProps, input } from "@/src/components/ui/styles";
import { isYmd, RANGE_OPTIONS, type DateRange, type RangeKey } from "../dates";
import { lowerFirst } from "../types";

export type SelectFilter = { param: string; label: string; options: { key: string; label: string }[] };
export type BasisOption = { id: string; label: string; unavailable?: string };

type Props = {
  today: string;
  /** False for "as of today" reports: no period or date basis. */
  showDates: boolean;
  defaults: { range: RangeKey; basis: string };
  /** The period in effect, to prefill the custom dates. */
  range: DateRange;
  bases: BasisOption[];
  selects: SelectFilter[];
  /** Active filters without a control of their own (from drill-downs): shown as removable chips. */
  chips: { param: string; label: string }[];
};

// Replace rather than append: two width (or colour) utilities on one element don't reliably override.
const compact = `${input.replace("w-full", "w-auto")} max-w-56`;
const unsetSelect = compact.replace("text-slate-900", "text-slate-500");
const dateInput = `${input.replace("w-full", "w-40")} tabular-nums`;

/** Number of filters that differ from the report's defaults (custom from/to count once, with the period). */
function useActiveCount(): number {
  const { values } = useFilters();
  return Object.entries(values).filter(([k, v]) => v && k !== "from" && k !== "to").length + (!values.range && values.from ? 1 : 0);
}

/** The report filter bar (ui_design.md §5): applies live, synced to the URL by the surrounding FiltersProvider. */
export function ReportFilters({ today, showDates, defaults, range, bases, selects, chips }: Props) {
  const { values, set, setMany, pending } = useFilters();
  // Not fixed ids: a report page you switched away from stays in the DOM, hidden, with its own filter bar.
  const uid = useId();
  const active = useActiveCount();
  const rangeKey = (values.range || defaults.range) as RangeKey;
  const { thumbEl, itemRef, itemClass } = useSlidingThumb(RANGE_OPTIONS.findIndex((o) => o.key === rangeKey));

  const chooseRange = (key: RangeKey) =>
    setMany({
      range: key === defaults.range ? "" : key,
      ...(key === "custom" ? { from: range.from ?? `${today.slice(0, 8)}01`, to: range.to } : { from: "", to: "" }),
    });
  const setDate = (which: "from" | "to", value: string) => {
    // Typing a year fires 0002…, 0020…, 0202… on the way to 2026: wait for a plausible, past date.
    if (!isYmd(value) || value < "2000-01-01" || value > today) return;
    setMany({ range: defaults.range === "custom" ? "" : "custom", from: range.from ?? value, to: range.to, [which]: value });
  };

  return (
    <div className="mb-6 flex flex-wrap items-center gap-2 print:hidden">
      {showDates && (
        <>
          <fieldset>
            <legend className="sr-only">Period</legend>
            <div className={segmentedTrack}>
              {thumbEl}
              {RANGE_OPTIONS.map((o, i) => (
                <label
                  key={o.key}
                  ref={itemRef(i)}
                  className={`${segmentedItem} has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-600/40 ${itemClass(rangeKey === o.key)}`}
                >
                  <input
                    type="radio"
                    name={`${uid}range`}
                    value={o.key}
                    checked={rangeKey === o.key}
                    onChange={() => chooseRange(o.key)}
                    className="sr-only"
                  />
                  {o.label}
                </label>
              ))}
            </div>
          </fieldset>
          {rangeKey === "custom" && (
            <div className="flex items-center gap-2">
              <DateInput label="From" value={range.from ?? ""} max={range.to} onChange={(v) => setDate("from", v)} />
              <span className="text-sm text-slate-500" aria-hidden>–</span>
              <DateInput label="To" value={range.to} max={today} onChange={(v) => setDate("to", v)} />
            </div>
          )}
          <div>
            <label htmlFor={`${uid}basis`} className="sr-only">Date basis</label>
            <select
              id={`${uid}basis`}
              value={values.basis || defaults.basis}
              onChange={(e) => set("basis", e.target.value === defaults.basis ? "" : e.target.value)}
              className={compact.replace("max-w-56", "max-w-full")}
            >
              {/* The module that's missing is named in the page body; here a short note keeps the control narrow. */}
              {bases.map((b) => (
                <option key={b.id} value={b.id} disabled={!!b.unavailable} title={b.unavailable}>
                  {`By ${lowerFirst(b.label)}${b.unavailable ? " (not available yet)" : ""}`}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      {selects.map((s) => {
        const value = values[s.param] ?? "";
        return (
          <div key={s.param}>
            <label htmlFor={`${uid}${s.param}`} className="sr-only">{`Filter by ${lowerFirst(s.label)}`}</label>
            <select
              id={`${uid}${s.param}`}
              value={value}
              onChange={(e) => set(s.param, e.target.value)}
              // Unset, the control shows its name (like a table header filter), in body-text grey.
              className={value ? compact : unsetSelect}
            >
              <option value="">{s.label}</option>
              {s.options.map((o) => (
                <option key={o.key} value={o.key}>{o.label}</option>
              ))}
              {value && !s.options.some((o) => o.key === value) && <option value={value}>{value}</option>}
            </select>
          </div>
        );
      })}

      {chips.map((c) => (
        <span key={c.param} className="inline-flex h-9 items-center gap-1 rounded-full bg-slate-100 pr-1 pl-3 text-sm text-slate-700">
          {c.label}
          <button
            type="button"
            onClick={() => set(c.param, "")}
            aria-label={`Remove filter ${c.label}`}
            className={`rounded-full p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 ${focusRing}`}
          >
            <X size={14} strokeWidth={1.75} aria-hidden />
          </button>
        </span>
      ))}

      {active > 0 && <ClearFiltersButton />}
      {pending && <LoaderCircle {...iconProps} className="animate-spin text-slate-400" aria-label="Updating report" />}
    </div>
  );
}

function DateInput({ label, value, max, onChange }: { label: string; value: string; max: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="sr-only">{label}</label>
      {/* Uncontrolled, so applying a date never re-mounts the input (and steals focus) mid-typing. */}
      <input
        id={id}
        type="date"
        defaultValue={value}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className={dateInput}
      />
    </div>
  );
}

/** "Clear N filters": back to the report's default view. */
export function ClearFiltersButton({ variant = "ghost" }: { variant?: "ghost" | "secondary" }) {
  const { clear } = useFilters();
  const active = useActiveCount();
  return (
    <Button variant={variant} icon={<X {...iconProps} />} onClick={clear}>
      {variant === "ghost" ? `Clear ${active} ${active === 1 ? "filter" : "filters"}` : "Clear filters"}
    </Button>
  );
}

/** Results area: while new results load, the previous ones stay in place, dimmed (no layout jump). */
export function ReportBody({ children }: { children: ReactNode }) {
  const { pending } = useFilters();
  return (
    <div aria-busy={pending || undefined} className={`transition-opacity duration-150 ease-out ${pending ? "opacity-60" : ""}`}>
      {children}
    </div>
  );
}

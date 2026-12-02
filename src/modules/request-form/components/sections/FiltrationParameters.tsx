"use client";

import { RadioGrid } from "@/src/components/ui/CheckboxGrid";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { focusRing, input, tableHeadCell } from "@/src/components/ui/styles";
import { FILTRATION_PARAMS, GAS_LABELS, GAS_TYPES } from "../../options";
import { fieldId, type TimeParts } from "../../schema";
import { NumberInput, type SectionProps } from "./fields";

/** Time is entered as hours plus minutes and compared in minutes. */
export function FiltrationParameters({ value, onChange, errors }: SectionProps<"filtration">) {
  return (
    <div tabIndex={0} role="region" aria-label="Filtration parameters table" className={`relative overflow-x-auto rounded-control border border-slate-200 ${focusRing}`}>
      <table className="w-full min-w-[530px] text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50">
          <tr>
            <th scope="col" className={tableHeadCell}>Parameter</th>
            <th scope="col" className={`${tableHeadCell} w-[35%]`}>Minimum</th>
            <th scope="col" className={`${tableHeadCell} w-[35%]`}>Maximum</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {FILTRATION_PARAMS.map((p) => (
            <tr key={p.key} className="align-top">
              <th scope="row" className="px-4 py-4 font-medium text-slate-700">
                {p.label}<span className="ml-0.5 text-slate-400" aria-hidden>*</span>
              </th>
              {(["min", "max"] as const).map((bound) => {
                const path = `filtration.${p.key}.${bound}`;
                const id = fieldId(path);
                const error = errors[path];
                const label = `${p.label}, ${bound === "min" ? "minimum" : "maximum"}`;
                const range = value[p.key];
                const amount = range[bound];
                return (
                  <td key={bound} className="px-3 py-2">
                    {p.key === "time" ? (
                      <TimeInputs
                        id={id}
                        label={label}
                        error={error}
                        parts={value.time[`${bound}Parts`] ??
                          { hours: amount == null ? null : Math.floor(amount / 60), minutes: amount == null ? null : amount % 60 }}
                        onChange={(parts) => onChange({ time: { ...value.time, [`${bound}Parts`]: parts } })}
                      />
                    ) : (
                      <div className="flex items-center gap-2">
                        <NumberInput id={id} label={`${label} (${p.unit})`} error={error} value={amount} min={0}
                          onChange={(number) => onChange({ [p.key]: { ...range, [bound]: number } })} />
                        <span className="w-12 shrink-0 text-xs text-slate-600">{p.unit}</span>
                      </div>
                    )}
                    {error && <div className="mt-1.5"><InlineMessage tone="danger" size="xs" id={`${id}-error`}>{error}</InlineMessage></div>}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr>
            <th scope="row" className="px-4 py-4 font-medium text-slate-700">
              Gas type<span className="ml-0.5 text-slate-400" aria-hidden>*</span>
            </th>
            <td colSpan={2} className="px-3 py-2">
              <RadioGrid
                id="filtration-gasType"
                name="gasType"
                legend="Gas type"
                hideLegend
                required
                columns="grid-cols-2"
                error={errors["filtration.gasType"]}
                value={value.gasType}
                options={GAS_TYPES.map((gas) => ({ value: gas, label: GAS_LABELS[gas] }))}
                onChange={(gasType) => onChange({ gasType })}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function TimeInputs({ id, label, error, parts, onChange }: {
  id: string;
  label: string;
  error?: string;
  parts: TimeParts;
  onChange: (parts: TimeParts) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <NumberInput id={id} label={`${label} hours`} error={error} value={parts.hours} min={0} step="1"
        onChange={(hours) => onChange({ ...parts, hours })} />
      <span className="shrink-0 text-xs text-slate-600">h</span>
      <input id={`${id}-minutes`} type="number" inputMode="numeric" min={0} max={59} step="1" value={parts.minutes ?? ""}
        aria-label={`${label} minutes`} aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onChange({ ...parts, minutes: Number.isNaN(e.target.valueAsNumber) ? null : e.target.valueAsNumber })}
        className={numberClass} />
      <span className="shrink-0 text-xs text-slate-600">min</span>
    </div>
  );
}

const numberClass = `${input} tabular-nums`;

"use client";

import type { ReactNode } from "react";
import { InlineMessage } from "./InlineMessage";
import { focusRing } from "./styles";

type Option<T extends string> = { value: T; label: ReactNode; disabled?: boolean; below?: ReactNode };

type GroupProps = {
  /** Id of the first control; the error summary links and focuses it. */
  id: string;
  legend: string;
  required?: boolean;
  hideLegend?: boolean;
  hint?: string;
  error?: string;
  /** Tailwind grid columns, e.g. "sm:grid-cols-2". */
  columns?: string;
  children?: ReactNode;
};

const control = `h-4 w-4 shrink-0 rounded border-slate-300 accent-brand-600 disabled:cursor-not-allowed ${focusRing}`;

function Group({ id, legend, required, hideLegend, hint, error, columns = "sm:grid-cols-2", options, render, all, children }: GroupProps & {
  options: Option<string>[];
  all?: ReactNode;
  render: (o: Option<string>, i: number, a11y: { id?: string; "aria-invalid"?: true }) => ReactNode;
}) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <fieldset aria-describedby={describedBy}>
      <legend className={hideLegend ? "sr-only" : "mb-1.5 block text-sm font-medium text-slate-700"}>
        {legend}
        {required && <span className="ml-0.5 text-slate-400" aria-hidden>*</span>}
      </legend>
      <div className={`grid gap-x-6 gap-y-2 ${columns}`}>
        {all && <div className="col-span-full">{all}</div>}
        {options.map((o, i) => (
          <div key={o.value} className="min-w-0">
            <label className={`flex min-h-9 items-center gap-2.5 text-sm ${o.disabled ? "cursor-not-allowed text-slate-400" : "cursor-pointer text-slate-700"}`}>
              {render(o, i, i === 0 ? { id, "aria-invalid": error ? true : undefined } : {})}
              {o.label}
            </label>
            {o.below}
          </div>
        ))}
      </div>
      {hint && !error && <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">{hint}</p>}
      {error && (
        <div className="mt-1.5">
          <InlineMessage tone="danger" size="xs" id={`${id}-error`}>{error}</InlineMessage>
        </div>
      )}
      {children}
    </fieldset>
  );
}

/**
 * Multi-select as native checkboxes in a grid. `allLabel` adds a first checkbox that ticks or clears every option;
 * `viaAll` tells onChange the change came from it.
 */
export function CheckboxGrid<T extends string>({
  value,
  options,
  onChange,
  allLabel,
  ...group
}: GroupProps & {
  value: readonly T[];
  options: readonly Option<T>[];
  onChange: (next: T[], viaAll: boolean) => void;
  allLabel?: string;
}) {
  const toggle = (v: T, on: boolean) => onChange(on ? [...value.filter((x) => x !== v), v] : value.filter((x) => x !== v), false);
  const everyOption = options.filter((o) => !o.disabled).map((o) => o.value);
  const allOn = everyOption.every((x) => value.includes(x));
  return (
    <Group
      {...group}
      all={allLabel && (
        <label className="flex min-h-9 w-fit cursor-pointer items-center gap-2.5 text-sm text-slate-700">
          <input
            ref={(el) => {
              if (el) el.indeterminate = value.length > 0 && !allOn;
            }}
            type="checkbox"
            checked={allOn}
            onChange={(e) => onChange(e.target.checked ? everyOption : [], true)}
            className={control}
          />
          {allLabel}
        </label>
      )}
      options={[...options]}
      render={(o, _i, a11y) => (
        <input
          {...a11y}
          type="checkbox"
          checked={value.includes(o.value as T)}
          disabled={o.disabled}
          onChange={(e) => toggle(o.value as T, e.target.checked)}
          className={control}
        />
      )}
    />
  );
}

/** Single choice as native radios (arrow keys move between them). */
export function RadioGrid<T extends string>({
  name,
  value,
  options,
  onChange,
  ...group
}: GroupProps & { name: string; value: T | null; options: readonly Option<T>[]; onChange: (next: T) => void }) {
  return (
    <Group
      {...group}
      options={[...options]}
      render={(o, _i, a11y) => (
        <input
          {...a11y}
          type="radio"
          name={name}
          checked={value === o.value}
          disabled={o.disabled}
          onChange={() => onChange(o.value as T)}
          className={`${control} rounded-full`}
        />
      )}
    />
  );
}

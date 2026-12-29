"use client";

import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { input } from "@/src/components/ui/styles";
import { fieldId, type RequestDraft } from "../../schema";

// Small controls shared by the sections. Errors are keyed by schema path ("filter.autoclaveTempC"),
// DOM ids are the same path with dashes, so the error summary can link and focus them.

export type Errors = Record<string, string>;
export type ObjectSection = "studies" | "filter" | "product" | "filtration" | "disposition";
export type SectionProps<K extends ObjectSection> = {
  value: RequestDraft[K];
  onChange: (patch: Partial<RequestDraft[K]>) => void;
  errors: Errors;
};

type Common = { path: string; label: string; errors: Errors; required?: boolean; hint?: string; className?: string; fullWidth?: boolean };

export function TextField({ value, onChange, maxLength, autoComplete = "off", ...c }: Common & {
  value: string | null;
  onChange: (v: string) => void;
  maxLength?: number;
  autoComplete?: string;
}) {
  const id = fieldId(c.path);
  const error = c.errors[c.path];
  return (
    <FieldRow id={id} label={c.label} required={c.required} hint={c.hint} error={error} className={c.className} horizontal={!c.fullWidth}>
      <input
        {...fieldProps(id, error, c.hint)}
        value={value ?? ""}
        maxLength={maxLength}
        aria-required={c.required || undefined}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        className={input}
      />
    </FieldRow>
  );
}

/** Native number input; empty or invalid text is null. */
export function NumberField({ value, onChange, min, max, step = "any", ...c }: Common & {
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: string;
}) {
  const id = fieldId(c.path);
  const error = c.errors[c.path];
  return (
    <FieldRow id={id} label={c.label} required={c.required} hint={c.hint} error={error} className={c.className} horizontal={!c.fullWidth}>
      <NumberInput id={id} error={error} hint={c.hint} required={c.required} value={value} onChange={onChange} min={min} max={max} step={step} />
    </FieldRow>
  );
}

export function NumberInput({ id, error, hint, required, value, onChange, min, max, step = "any", label, disabled }: {
  id: string;
  disabled?: boolean;
  error?: string;
  hint?: string;
  required?: boolean;
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: string;
  /** For inputs without a visible <label>. */
  label?: string;
}) {
  return (
    <input
      {...fieldProps(id, error, hint)}
      type="number"
      inputMode="decimal"
      aria-label={label}
      aria-required={required || undefined}
      value={value ?? ""}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onChange={(e) => onChange(Number.isNaN(e.target.valueAsNumber) ? null : e.target.valueAsNumber)}
      className={`${input} tabular-nums disabled:cursor-not-allowed disabled:bg-slate-50 disabled:hover:border-slate-300`}
    />
  );
}

export function TextArea({ value, onChange, rows = 4, ...c }: Common & { value: string | null; onChange: (v: string) => void; rows?: number }) {
  const id = fieldId(c.path);
  const error = c.errors[c.path];
  return (
    <FieldRow id={id} label={c.label} required={c.required} hint={c.hint} error={error} className={c.className} horizontal={!c.fullWidth}>
      <textarea
        {...fieldProps(id, error, c.hint)}
        rows={rows}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className={`${input} h-auto resize-y py-2`}
      />
    </FieldRow>
  );
}

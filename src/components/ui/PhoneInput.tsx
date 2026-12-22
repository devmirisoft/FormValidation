"use client";

import type { InputHTMLAttributes } from "react";
import { input } from "./styles";

const MAX = 10;

/**
 * A 10-digit mobile number: digits only, typing stops at 10. Pasting "+91 98765 43210" or "098765 43210" keeps
 * the last 10 digits. With `prefix` (e.g. "+91") the code shows as fixed text and `value`/`onChange` carry it:
 * "+919876543210".
 */
export function PhoneInput({
  value,
  onChange,
  prefix = "",
  className = "",
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: string;
  onChange: (value: string) => void;
  prefix?: string;
}) {
  const shown = (prefix && value.startsWith(prefix) ? value.slice(prefix.length) : value).replace(/\D/g, "");
  const field = (
    <input
      autoComplete="off"
      {...rest}
      type="tel"
      inputMode="numeric"
      value={shown}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "");
        // No maxLength attribute: the browser would cut a pasted "+91 98765 43210" to its first 10 characters.
        const next = digits.length <= MAX ? digits : digits.length - shown.length > 1 ? digits.slice(-MAX) : shown;
        onChange(prefix + next);
      }}
      className={`${input} tabular-nums ${prefix ? "pl-11" : ""} ${className}`}
    />
  );
  if (!prefix) return field;
  return (
    <div className="relative">
      <span aria-hidden className="pointer-events-none absolute top-2 left-3 text-sm text-slate-500 tabular-nums">
        {prefix}
      </span>
      {field}
    </div>
  );
}

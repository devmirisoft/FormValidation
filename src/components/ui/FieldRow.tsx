import type { ReactNode } from "react";
import { InlineMessage } from "./InlineMessage";
import { label as labelClass } from "./styles";

/** a11y props for the control inside a FieldRow with the same id. */
export function fieldProps(id: string, error?: string, hint?: string) {
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ");
  return { id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy || undefined };
}

/** Label above, control, then helper or error below (ui_design.md §5 inputs). Spread fieldProps() on the control. */
export function FieldRow({
  id,
  label,
  required,
  hint,
  error,
  className = "",
  horizontal = false,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  horizontal?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`${horizontal ? "sm:grid sm:grid-cols-[minmax(0,28fr)_minmax(0,72fr)] sm:gap-4" : ""} ${className}`}>
      <label htmlFor={id} className={`${labelClass} ${horizontal ? "sm:mt-2 sm:mb-0" : ""}`}>
        {label}
        {required && <span className="ml-0.5 text-slate-400" aria-hidden>*</span>}
      </label>
      <div className="min-w-0">
      {children}
      {hint && !error && <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">{hint}</p>}
      {error && (
        <div className="mt-1.5">
          <InlineMessage tone="danger" size="xs" id={`${id}-error`}>{error}</InlineMessage>
        </div>
      )}
      </div>
    </div>
  );
}

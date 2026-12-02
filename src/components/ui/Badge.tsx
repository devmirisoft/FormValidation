import type { ReactNode } from "react";

const DOTS = {
  neutral: "bg-slate-400",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
} as const;

const TINTS = {
  neutral: "bg-slate-100 text-slate-700",
  success: "bg-success-bg text-success",
  warning: "bg-warning-bg text-warning",
  danger: "bg-danger-bg text-danger",
} as const;

/**
 * Status pill (ui_design.md §5): neutral with a 6px state dot. `tinted` is only for terminal states.
 * The word carries the meaning; the dot is decoration (aria-hidden).
 */
export function Badge({
  tone = "neutral",
  dot = true,
  tinted = false,
  children,
}: {
  tone?: keyof typeof DOTS;
  dot?: boolean;
  tinted?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${tinted ? TINTS[tone] : TINTS.neutral}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${DOTS[tone]}`} aria-hidden />}
      {children}
    </span>
  );
}

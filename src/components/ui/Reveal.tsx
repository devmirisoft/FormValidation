import type { ReactNode } from "react";

/** Conditional content that fades in (opacity only, 150ms). Never moves focus. */
export function Reveal({ show, children, className = "" }: { show: boolean; children: ReactNode; className?: string }) {
  return show ? <div className={`animate-fade-in ${className}`}>{children}</div> : null;
}

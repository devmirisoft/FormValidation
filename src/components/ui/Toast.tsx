"use client";

import { useEffect, useState } from "react";
import { CircleCheck, X } from "lucide-react";
import { focusRing, iconProps } from "./styles";

/** Bottom-right confirmation that dismisses itself after 4s. */
export function Toast({ message }: { message: string }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOpen(false), 4000);
    return () => clearTimeout(t);
  }, []);
  if (!open) return null;

  return (
    <div
      role="status"
      className="animate-dialog fixed right-4 bottom-4 z-50 flex max-w-sm items-start gap-3 rounded-card border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-xs"
    >
      <CircleCheck {...iconProps} className="mt-0.5 shrink-0 text-success" />
      <p className="flex-1">{message}</p>
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label="Dismiss"
        className={`-m-1 rounded-control p-1 text-slate-400 hover:text-slate-600 ${focusRing}`}
      >
        <X {...iconProps} />
      </button>
    </div>
  );
}

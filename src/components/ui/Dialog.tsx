"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { focusRing, iconProps } from "./styles";

/**
 * Modal on the native <dialog>: focus trap, Escape and backdrop come from the browser.
 * ui_design.md §5: max-w-lg, rounded-xl, title + description, actions right-aligned.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons, right-aligned in the footer. Leave out when the content is a form with its own. */
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border border-slate-200 bg-white p-0 text-slate-700 open:animate-dialog backdrop:animate-fade-in backdrop:bg-slate-900/20"
    >
      <div className="flex items-start justify-between gap-4 px-6 pt-5">
        <div>
          <h2 id={titleId} className="text-base font-semibold text-slate-900">{title}</h2>
          {description && <div id={descId} className="mt-1 text-sm text-slate-500">{description}</div>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className={`-mr-2 rounded-control p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 ${focusRing}`}
        >
          <X {...iconProps} />
        </button>
      </div>
      {children && <div className={`overflow-y-auto px-6 ${actions ? "max-h-[60vh] pt-4" : "mt-4 max-h-[75vh] border-t border-slate-200 pt-5"}`}>{children}</div>}
      {actions && <div className="flex flex-wrap justify-end gap-2 px-6 pt-5 pb-5">{actions}</div>}
    </dialog>
  );
}

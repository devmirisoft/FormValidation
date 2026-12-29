"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { focusRing, iconProps } from "./styles";

/** Side sheet on the native <dialog> (focus trap, Escape, backdrop from the browser). Used for small-screen filters. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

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
      className="fixed inset-y-0 right-0 left-auto m-0 h-full max-h-none w-full max-w-sm border-l border-slate-200 bg-white p-0 text-slate-700 open:animate-sheet backdrop:animate-fade-in backdrop:bg-slate-900/20"
    >
      <div className="flex h-full flex-col">
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5">
          <h2 id={titleId} className="text-base font-semibold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={`-mr-2 rounded-control p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 ${focusRing}`}
          >
            <X {...iconProps} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
      </div>
    </dialog>
  );
}

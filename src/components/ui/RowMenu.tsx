"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { EllipsisVertical } from "lucide-react";
import { focusRing, iconProps, menu as menuClass } from "./styles";
import { useMenuPosition } from "./useMenuPosition";

/**
 * Three-dot menu for a table row. A native popover: never clipped by the table, and outside click and
 * Escape come from the browser. Children are links and buttons styled with `menuItem` / `menuItemDanger`.
 */
export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  useMenuPosition(open, trigger, menu, { align: "right", onGone: () => menu.current?.hidePopover() });

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open || (e.key !== "ArrowDown" && e.key !== "ArrowUp") || (e.target as Element).closest("dialog")) return;
    e.preventDefault();
    const items = [...menu.current!.querySelectorAll<HTMLElement>(":scope > a, :scope > button")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? at + 1 : at < 0 ? items.length - 1 : at - 1;
    items.at(next % items.length)?.focus();
  };

  return (
    <div onKeyDown={onKeyDown} className="relative z-10 inline-flex">
      <button
        ref={trigger}
        type="button"
        popoverTarget={id}
        aria-label={label}
        aria-expanded={open}
        className={`inline-flex h-9 w-9 items-center justify-center rounded-control text-slate-500 transition-colors duration-150 ease-out hover:bg-slate-100 hover:text-slate-900 aria-expanded:bg-slate-100 aria-expanded:text-slate-900 ${focusRing}`}
      >
        <EllipsisVertical {...iconProps} />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        onToggle={(e) => setOpen(e.newState === "open")}
        onClick={(e) => (e.target as Element).closest("a") && menu.current?.hidePopover()}
        className={`${menuClass} fixed inset-auto max-h-[calc(100dvh-1rem)] w-56 overflow-y-auto p-1 whitespace-normal`}
      >
        {children}
      </div>
    </div>
  );
}

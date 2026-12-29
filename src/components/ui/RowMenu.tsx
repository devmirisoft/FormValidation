"use client";

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { EllipsisVertical } from "lucide-react";
import { focusRing, iconProps, menu as menuClass } from "./styles";

const GAP = 8; // px kept between the menu and the window edge

/**
 * Three-dot menu for a table row. A native popover: never clipped by the table, and outside click and
 * Escape come from the browser. Children are links and buttons styled with `menuItem` / `menuItemDanger`.
 */
export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const m = menu.current;
      if (!m || !trigger.current) return;
      const t = trigger.current.getBoundingClientRect();
      const { offsetHeight: h, offsetWidth: w } = m;
      const vh = window.innerHeight;
      // Stays in the window while its row scrolls away, until the row is a full menu length out of view.
      // A dialog opened from the menu lives inside it, so never close underneath one.
      if ((t.bottom < -h || t.top > vh + h) && !m.querySelector("dialog[open]")) return m.hidePopover();
      const below = t.bottom + 4;
      const above = t.top - h - 4;
      const top = below + h + GAP > vh && above >= GAP ? above : below;
      m.style.top = `${Math.max(GAP, Math.min(top, vh - h - GAP))}px`;
      m.style.left = `${Math.max(GAP, Math.min(t.right - w, document.documentElement.clientWidth - w - GAP))}px`;
    };
    place();
    document.addEventListener("scroll", place, { capture: true, passive: true }); // capture: the table scrolls too
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
    };
  }, [open]);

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

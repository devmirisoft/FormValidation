"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { focusRing } from "./styles";

/** A tab without href is a module still to come: shown, not clickable. */
type Tab = { label: string; href?: string; current?: boolean };

const thumb = "bg-white text-slate-900 shadow-xs shadow-slate-900/9";

/** Track of a segmented control (ui_design.md §5). Needs `relative` for the sliding thumb. */
export const segmentedTrack = "relative inline-flex flex-wrap rounded-lg bg-slate-100 p-1";
/** One option in the track; `relative` keeps its text above the thumb. */
export const segmentedItem = "relative cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 ease-out";

/**
 * The white thumb of a segmented control, sliding to the active option (ui_design.md §13).
 * Put `thumbEl` first inside the track, `ref={itemRef(i)}` on each option, and `itemClass(selected)` in its classes.
 */
export function useSlidingThumb(active: number) {
  const refs = useRef<(HTMLElement | null)[]>([]);
  // Unmeasured (server render, first paint) the active option paints its own thumb; after that the sliding one does.
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = refs.current[active];
    if (!el) return;
    const measure = () => setBox({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure); // font swap, wrapping
    ro.observe(el);
    return () => ro.disconnect();
  }, [active]);

  return {
    thumbEl: box && (
      <span
        aria-hidden
        className={`absolute top-0 left-0 rounded-md transition-[transform,width,height] duration-300 ease-smooth motion-reduce:transition-none ${thumb}`}
        style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h }}
      />
    ),
    itemRef: (i: number) => (el: HTMLElement | null) => {
      refs.current[i] = el;
    },
    itemClass: (selected: boolean) => (selected ? (box ? "text-slate-900" : thumb) : "text-slate-600 hover:text-slate-900"),
  };
}

/**
 * Tabs that switch views of one page through the URL. The thumb slides to the clicked tab at once, while the new view loads.
 */
export function SegmentedTabs({ label, tabs, className = "mb-4" }: { label: string; tabs: Tab[]; className?: string }) {
  const current = tabs.findIndex((t) => t.current);
  const [active, setActive] = useState(current);
  // Follow URL changes we didn't click (back/forward).
  const [seen, setSeen] = useState(current);
  if (current !== seen) {
    setSeen(current);
    setActive(current);
  }
  const { thumbEl, itemRef, itemClass } = useSlidingThumb(active);

  return (
    <nav aria-label={label} className={`${segmentedTrack} print:hidden ${className}`}>
      {thumbEl}
      {tabs.map((t, i) => t.href === undefined ? (
        <span key={t.label} aria-disabled="true" title="Coming soon" className="cursor-not-allowed px-3 py-1.5 text-sm font-medium whitespace-nowrap text-slate-400">
          {t.label}
          <span className="sr-only"> (coming soon)</span>
        </span>
      ) : (
        <Link
          key={t.label}
          ref={itemRef(i)}
          href={t.href}
          onClick={(e) => {
            if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) setActive(i); // not "open in new tab"
          }}
          aria-current={i === active ? "page" : undefined}
          className={`${segmentedItem} ${focusRing} ${itemClass(i === active)}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

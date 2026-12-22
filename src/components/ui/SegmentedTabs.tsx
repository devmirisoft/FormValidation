"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { focusRing } from "./styles";

type Tab = { href: string; label: string; current: boolean };

const thumb = "bg-white text-slate-900 shadow-xs shadow-slate-900/9";

/**
 * Tabs that switch views of one page through the URL (ui_design.md §5 segmented control).
 * The white thumb slides to the clicked tab at once (§ Tab transition), while the new view loads.
 */
export function SegmentedTabs({ label, tabs }: { label: string; tabs: Tab[] }) {
  const current = tabs.findIndex((t) => t.current);
  const [active, setActive] = useState(current);
  // Follow URL changes we didn't click (back/forward).
  const [seen, setSeen] = useState(current);
  if (current !== seen) {
    setSeen(current);
    setActive(current);
  }

  const refs = useRef<(HTMLAnchorElement | null)[]>([]);
  // Unmeasured (server render, first paint) the active tab paints its own thumb; after that the sliding one does.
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

  return (
    <nav aria-label={label} className="relative mb-4 inline-flex flex-wrap rounded-lg bg-slate-100 p-1 print:hidden">
      {box && (
        <span
          aria-hidden
          className={`absolute top-0 left-0 rounded-md transition-[transform,width,height] duration-200 ease-out motion-reduce:transition-none ${thumb}`}
          style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h }}
        />
      )}
      {tabs.map((t, i) => (
        <Link
          key={t.href}
          ref={(el) => {
            refs.current[i] = el;
          }}
          href={t.href}
          onClick={(e) => {
            if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) setActive(i); // not "open in new tab"
          }}
          aria-current={i === active ? "page" : undefined}
          className={`relative rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150 ease-out ${focusRing} ${
            i === active ? (box ? "text-slate-900" : thumb) : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

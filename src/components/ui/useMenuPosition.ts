import { useLayoutEffect, type RefObject } from "react";

const GAP = 8; // px kept between the menu and the window edge

/**
 * Keeps an open popover (position: fixed) next to its trigger: below, or above when there's no room.
 * `minWidth` makes the menu as wide as its trigger, but never narrower than that.
 */
export function useMenuPosition(
  open: boolean,
  trigger: RefObject<HTMLElement | null>,
  menu: RefObject<HTMLElement | null>,
  { align, minWidth, onGone }: { align: "left" | "right"; minWidth?: number; onGone: () => void },
) {
  useLayoutEffect(() => {
    if (!open) return;
    const place = (e?: Event) => {
      const m = menu.current;
      if (!m || !trigger.current || (e?.target instanceof Node && e.target !== document && m.contains(e.target))) return; // its own list scrolling
      const t = trigger.current.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      if (minWidth) m.style.width = `${Math.min(Math.max(t.width, minWidth), vw - 2 * GAP)}px`;
      const { offsetHeight: h, offsetWidth: w } = m;
      // Stays in the window while its trigger scrolls away, until that is a full menu length out of view.
      // A dialog opened from the menu lives inside it, so never close underneath one.
      if ((t.bottom < -h || t.top > vh + h) && !m.querySelector("dialog[open]")) return onGone();
      const below = t.bottom + 4;
      const above = t.top - h - 4;
      const isAbove = below + h + GAP > vh && above >= GAP;
      const top = Math.max(GAP, Math.min(isAbove ? above : below, vh - h - GAP));
      // Anchored by the edge next to the trigger, so a menu that shrinks (search) stays attached to it.
      m.style.top = isAbove ? "auto" : `${top}px`;
      m.style.bottom = isAbove ? `${vh - top - h}px` : "auto";
      m.style.left = `${Math.max(GAP, Math.min(align === "left" ? t.left : t.right - w, vw - w - GAP))}px`;
    };
    place();
    document.addEventListener("scroll", place, { capture: true, passive: true }); // capture: tables scroll too
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs and constants; onGone only closes the menu
  }, [open]);
}

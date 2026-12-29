// Shared class strings — the single definition of each ui_design.md style. Reuse, don't restyle.

export const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2";

/** 16px lucide icon, design stroke width. Spread onto any lucide icon. */
export const iconProps = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const;

export const card = "rounded-card border border-slate-200 bg-white";
/** A card that is a link: molten orange border, tint and soft shadow on hover. Same size, no scaling. */
export const tile = `${card} group h-full p-5 transition-[border-color,background-color,box-shadow] duration-250 ease-out hover:border-molten-500 hover:bg-molten-50 hover:shadow-molten focus-visible:border-molten-500 ${focusRing}`;
/** The icon and the grey text inside a `tile` (the text darkens to stay readable on the tint). */
export const tileIcon = "shrink-0 text-slate-400 transition-colors duration-250 ease-out group-hover:text-molten-600";
export const tileText = "text-slate-500 transition-colors duration-250 ease-out group-hover:text-slate-600";

export const pageTitle = "text-2xl font-semibold tracking-tight text-slate-900";
export const pageSubtitle = "text-sm text-slate-500";
export const sectionHeading = "text-sm font-semibold text-slate-900";
export const caption = "text-xs text-slate-500";

export const label = "mb-1.5 block text-sm font-medium text-slate-700";
export const input =
  "block h-9 w-full rounded-control border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150 ease-out hover:border-molten-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 aria-invalid:border-danger";

/** Floating menu under a button. Same look as an open select. */
export const menu = "animate-menu rounded-card border border-slate-200 bg-white shadow-menu";
/** Link or button inside a menu. */
export const menuItem = `flex h-9 w-full items-center gap-2 rounded-control px-3 text-sm font-medium text-slate-700 transition-colors duration-150 ease-out hover:bg-molten-50 hover:text-slate-900 ${focusRing}`;
export const menuItemDanger = `${menuItem} text-danger!`;

export const textLink = `rounded-sm font-medium text-brand-600 hover:underline ${focusRing}`;

export const tableHeadCell = "px-4 py-2.5 text-xs font-medium uppercase tracking-wide text-slate-500";

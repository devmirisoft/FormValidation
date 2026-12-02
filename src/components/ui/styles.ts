// Shared class strings — the single definition of each ui_design.md style. Reuse, don't restyle.

export const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2";

/** 16px lucide icon, design stroke width. Spread onto any lucide icon. */
export const iconProps = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const;

export const card = "rounded-card border border-slate-200 bg-white";

export const pageTitle = "text-2xl font-semibold tracking-tight text-slate-900";
export const pageSubtitle = "text-sm text-slate-500";
export const sectionHeading = "text-sm font-semibold text-slate-900";
export const caption = "text-xs text-slate-500";

export const label = "mb-1.5 block text-sm font-medium text-slate-700";
export const input =
  "block h-9 w-full rounded-control border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150 ease-out focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 aria-invalid:border-danger";

export const textLink = `rounded-sm font-medium text-brand-600 hover:underline ${focusRing}`;

export const tableHeadCell = "px-4 py-2.5 text-xs font-medium uppercase tracking-wide text-slate-500";

"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useRef, useState, useTransition, type ReactNode } from "react";
import { LoaderCircle, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "./Button";
import { Sheet } from "./Sheet";
import { iconProps, input, label as labelClass } from "./styles";

/** One filterable column. Text input unless `options` is given (then a select). */
export type FilterDef = { name: string; label: string; options?: { value: string; label: string }[] };

type Ctx = {
  values: Record<string, string>;
  set: (name: string, value: string, opts?: { debounce?: boolean }) => void;
  /** Several values in one URL update (e.g. a range key with its from/to dates). */
  setMany: (changes: Record<string, string>) => void;
  clear: () => void;
  /** True while the filtered page is loading; keep the old results on screen, dimmed. */
  pending: boolean;
};

const FiltersContext = createContext<Ctx | null>(null);

/** The filter state of the nearest <FiltersProvider>, for custom filter controls. */
export function useFilters(): Ctx {
  const ctx = use(FiltersContext);
  if (!ctx) throw new Error("Filter controls must be inside <FiltersProvider>");
  return ctx;
}

// In the header the placeholder is the column title, so it gets body-text contrast (slate-500, not 400).
const compactInput = input.replace("h-9", "h-8").replace("placeholder:text-slate-400", "placeholder:text-slate-500");
const serialize = (v: Record<string, string>) => JSON.stringify(Object.entries(v).sort());

/**
 * Live table filters synced to the URL (ui_design.md §5): selects apply at once, text after 300ms.
 * The server reads the query string, so filtered views are shareable and survive reloads.
 */
export function FiltersProvider({
  basePath,
  values: fromUrl,
  keep = {},
  children,
}: {
  basePath: string;
  /** Current filter values from the URL ("" = not set). */
  values: Record<string, string>;
  /** Other params to carry along, e.g. sort and direction. Page always resets. */
  keep?: Record<string, string>;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [values, setValues] = useState(fromUrl);
  const timer = useRef<number | undefined>(undefined);

  // Adopt URL changes we didn't make ourselves (back/forward, links). Our own pushes already match local state,
  // and overwriting with them could drop keystrokes typed since.
  const urlKey = serialize(fromUrl);
  const [seenUrl, setSeenUrl] = useState(urlKey);
  const [pushed, setPushed] = useState(urlKey);
  if (urlKey !== seenUrl) {
    setSeenUrl(urlKey);
    if (urlKey !== pushed) {
      setValues(fromUrl);
      setPushed(urlKey);
    }
  }

  const push = (next: Record<string, string>) => {
    window.clearTimeout(timer.current);
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...next, ...keep })) if (v) qs.set(k, v);
    setPushed(serialize(next));
    start(() => router.replace(qs.size ? `${basePath}?${qs}` : basePath, { scroll: false }));
  };

  const ctx: Ctx = {
    values,
    pending,
    set: (name, value, opts) => {
      const next = { ...values, [name]: value };
      setValues(next);
      window.clearTimeout(timer.current);
      if (opts?.debounce) timer.current = window.setTimeout(() => push(next), 300);
      else push(next);
    },
    setMany: (changes) => {
      const next = { ...values, ...changes };
      setValues(next);
      push(next);
    },
    clear: () => {
      const next = Object.fromEntries(Object.keys(values).map((k) => [k, ""]));
      setValues(next);
      push(next);
    },
  };
  return <FiltersContext value={ctx}>{children}</FiltersContext>;
}

function Control({ def, compact }: { def: FilterDef; compact: boolean }) {
  const { values, set } = useFilters();
  const id = `${compact ? "fr" : "fs"}-${def.name}`;
  const value = values[def.name] ?? "";
  // Header (compact) controls stand in for the column title: the empty state shows the column name.
  const className = !compact ? input : def.options && !value ? compactInput.replace("text-slate-900", "text-slate-500") : compactInput;
  return (
    <div>
      <label htmlFor={id} className={compact ? "sr-only" : labelClass}>
        {compact ? `Filter by ${def.label.toLowerCase()}` : def.label}
      </label>
      {def.options ? (
        <select id={id} value={value} onChange={(e) => set(def.name, e.target.value)} className={compact ? `${className} min-w-max` : className}>
          <option value="">{compact ? def.label : "All"}</option>
          {def.options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type="search"
          autoComplete="off"
          placeholder={compact ? def.label : "Filter…"}
          value={value}
          onChange={(e) => set(def.name, e.target.value, { debounce: true })}
          className={className}
        />
      )}
    </div>
  );
}

/** Compact control for a column's cell in the filter row. */
export function FilterCell({ def }: { def: FilterDef }) {
  return <Control def={def} compact />;
}

/** Search for fields that aren't columns (e.g. GSTIN). Left of the toolbar. */
export function GlobalSearch({ name, label, placeholder }: { name: string; label: string; placeholder: string }) {
  const { values, set } = useFilters();
  return (
    <div className="relative w-full sm:w-80">
      <label htmlFor={`gs-${name}`} className="sr-only">{label}</label>
      <Search {...iconProps} className="pointer-events-none absolute top-2.5 left-2.5 text-slate-400" />
      <input
        id={`gs-${name}`}
        type="search"
        autoComplete="off"
        placeholder={placeholder}
        value={values[name] ?? ""}
        onChange={(e) => set(name, e.target.value, { debounce: true })}
        className={`${input} pl-8`}
      />
    </div>
  );
}

/** Right side of the toolbar: progress, "Clear N filters" (only when any is set), and the small-screen sheet. */
export function FilterActions({ defs }: { defs: FilterDef[] }) {
  const { values, clear, pending } = useFilters();
  const [open, setOpen] = useState(false);
  const active = Object.values(values).filter(Boolean).length;
  const clearLabel = `Clear ${active} ${active === 1 ? "filter" : "filters"}`;
  return (
    <div className="flex items-center gap-2">
      {pending && <LoaderCircle {...iconProps} className="animate-spin text-slate-400" aria-label="Updating results" />}
      {active > 0 && (
        <Button variant="ghost" icon={<X {...iconProps} />} onClick={clear}>
          {clearLabel}
        </Button>
      )}
      <Button className="md:hidden" icon={<SlidersHorizontal {...iconProps} />} onClick={() => setOpen(true)}>
        Filters
      </Button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Filters"
        footer={
          <>
            {active > 0 && <Button variant="ghost" onClick={clear}>{clearLabel}</Button>}
            <Button variant="primary" onClick={() => setOpen(false)}>Show results</Button>
          </>
        }
      >
        <div className="space-y-4">
          {defs.map((d) => (
            <Control key={d.name} def={d} compact={false} />
          ))}
        </div>
      </Sheet>
    </div>
  );
}

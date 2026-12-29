"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { iconProps, input, menu } from "./styles";
import { useMenuPosition } from "./useMenuPosition";

/** For matching what people can type: "ug/cm2" finds µg/cm², "cm-1" finds cm⁻¹. */
const fold = (s: string) => s.normalize("NFKD").replace(/\u03bc/g, "u").replace(/\u2212/g, "-").toLowerCase();

/** `hint` is shown beside the label in the menu; it and `keywords` are searched too. */
export type SelectOption = { value: string; label: string; hint?: string; keywords?: string };

/** Options containing the query, best first: the label itself, then labels starting with it, then the rest. */
export function searchOptions<T extends SelectOption>(options: readonly T[], search: string): T[] {
  const query = fold(search.trim());
  if (!query) return [...options];
  const rank = (o: T) => {
    const label = fold(o.label);
    return label === query ? 0 : label.startsWith(query) ? 1 : 2;
  };
  return options.filter((o) => fold(`${o.label} ${o.hint ?? ""} ${o.keywords ?? ""}`).includes(query)).sort((a, b) => rank(a) - rank(b));
}

/** A select with a search box inside its menu, for long lists. Spread fieldProps() on it, like any other control. */
export function TypeableSelect({
  id,
  value,
  options,
  onChange,
  placeholder,
  searchLabel,
  noOptions,
  noMatches,
  required,
  disabled,
  action,
  ...aria
}: {
  id: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  /** Shown on the closed control while nothing is chosen. */
  placeholder: string;
  /** Placeholder and accessible name of the search box. */
  searchLabel: string;
  noOptions: string;
  noMatches: string;
  required?: boolean;
  disabled?: boolean;
  /** A `menuItem` link or button pinned above the options, e.g. "New customer". */
  action?: ReactNode;
  /** Only where there is no visible <label>, e.g. in a table. */
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const popup = useRef<HTMLDivElement>(null);

  const matches = open ? searchOptions(options, search) : [];
  const selected = options.find((o) => o.value === value);

  // A native popover, so a scrolling table around it can't clip it. Shown before it is measured and focused.
  useLayoutEffect(() => {
    if (open) popup.current?.togglePopover(true);
  }, [open]);
  useMenuPosition(open, trigger, popup, { align: "left", minWidth: 288, onGone: () => setOpen(false) });

  useEffect(() => {
    if (!open) return;
    searchBox.current?.focus();
    list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [open]);

  const show = () => {
    setSearch("");
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const pick = (next: string) => {
    if (searchBox.current?.matches(":disabled")) return; // the form was locked (saving) while the menu was open
    if (next !== value) onChange(next);
    close();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      const next = Math.max(0, Math.min(matches.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
      setActive(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    } else if (open && e.key === "Enter" && e.target === searchBox.current) {
      e.preventDefault(); // never submits the form
      if (matches[active]) pick(matches[active].value);
    } else if (open && e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  return (
    <div className="relative" onKeyDown={onKeyDown} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <button
        {...aria}
        ref={trigger}
        id={id}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={`${id}-menu`}
        aria-required={required}
        onMouseDown={(e) => open && e.preventDefault()} // keeps focus in the search box, so the click closes instead of reopening
        onClick={() => (open ? close() : show())}
        className={`${input} flex items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60`}
      >
        <span className={`min-w-0 flex-1 truncate ${selected ? "" : "text-slate-500"}`}>{selected?.label ?? placeholder}</span>
        <ChevronDown {...iconProps} className={`shrink-0 text-slate-400 transition-transform duration-200 ease-out ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div ref={popup} id={`${id}-menu`} popover="manual" role="dialog" aria-label={searchLabel} className={`${menu} fixed inset-auto`}>
          <div className="relative border-b border-slate-200 p-2">
            <Search {...iconProps} className="pointer-events-none absolute top-1/2 left-4.5 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchBox}
              type="search"
              role="combobox"
              autoComplete="off"
              aria-label={searchLabel}
              aria-autocomplete="list"
              aria-expanded
              aria-controls={`${id}-list`}
              aria-activedescendant={matches[active] && `${id}-option-${active}`}
              placeholder={searchLabel}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setActive(0);
                list.current?.scrollTo(0, 0);
              }}
              className={`${input} pl-8`}
            />
          </div>
          {action && (
            // preventDefault: focus stays in the search box, so the menu isn't closed before the click lands.
            <div className="border-b border-slate-200 p-1" onMouseDown={(e) => e.preventDefault()}>{action}</div>
          )}
          <ul
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label={searchLabel}
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()} // focus stays in the search box
            className={`max-h-60 overflow-y-auto p-1 ${matches.length ? "" : "hidden"}`}
          >
            {matches.map((o, i) => (
              <li
                key={o.value}
                id={`${id}-option-${i}`}
                role="option"
                aria-selected={o.value === value}
                onMouseMove={() => setActive(i)}
                onClick={() => pick(o.value)}
                className={`flex min-h-9 cursor-pointer items-center gap-3 rounded-control px-2.5 py-1.5 text-sm transition-colors duration-150 ease-out ${
                  i === active ? "bg-molten-50 text-slate-900" : "text-slate-700"
                } ${o.value === value ? "font-medium" : ""}`}
              >
                <span className="min-w-0 flex-1 break-words">
                  {o.label}
                  {o.hint && <span className="ml-2 text-xs font-normal text-slate-600">{o.hint}</span>}
                </span>
                {o.value === value && <Check {...iconProps} className="shrink-0 text-molten-600" />}
              </li>
            ))}
          </ul>
          <p role="status" className={matches.length ? "sr-only" : "px-3 py-4 text-sm text-slate-600"}>
            {matches.length ? "" : options.length ? noMatches : noOptions}
          </p>
        </div>
      )}
    </div>
  );
}

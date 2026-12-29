"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { iconProps, input, menu } from "./styles";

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
  action,
  ...aria
}: {
  id: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  /** Shown on the closed control while nothing is chosen. */
  placeholder: string;
  /** Placeholder and accessible name of the search box. */
  searchLabel: string;
  noOptions: string;
  noMatches: string;
  required?: boolean;
  /** A `menuItem` link or button pinned above the options, e.g. "New customer". */
  action?: ReactNode;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const query = search.trim().toLowerCase();
  const matches = options.filter((o) => o.label.toLowerCase().includes(query));
  const selected = options.find((o) => o.value === value);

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
        // Above the form's sticky footer (z-10), below the top bar (z-20).
        <div id={`${id}-menu`} role="dialog" aria-label={searchLabel} className={`${menu} absolute inset-x-0 top-full z-15 mt-1`}>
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
                <span className="min-w-0 flex-1 break-words">{o.label}</span>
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

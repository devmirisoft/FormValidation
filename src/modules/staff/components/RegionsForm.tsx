"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ChevronDown, Save } from "lucide-react";
import { Button, buttonClass } from "@/src/components/ui/Button";
import { CheckboxGrid } from "@/src/components/ui/CheckboxGrid";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { Toast } from "@/src/components/ui/Toast";
import { caption, card, iconProps, input } from "@/src/components/ui/styles";
import { REGION_LABELS, SALES_REGIONS, STATE_NAMES, type SalesRegion } from "@/src/lib/territory";
import { saveRegionStates, type RegionsResult } from "../actions";

/** State → its region, "" for none. */
type RegionMap = Record<string, SalesRegion | "">;

/** Each region with a dropdown of its states. A state is in at most one region: ticking it in another moves it. */
export function RegionsForm({ initial }: { initial: RegionMap }) {
  const [v, setV] = useState(initial);
  const [result, setResult] = useState<RegionsResult | null>(null);
  const [saves, setSaves] = useState(0);
  const [pending, startTransition] = useTransition();
  const unmapped = STATE_NAMES.filter((s) => !v[s]).length;

  const setStates = (region: SalesRegion, picked: string[]) =>
    setV((prev) => Object.fromEntries(STATE_NAMES.map((s) => [s, picked.includes(s) ? region : prev[s] === region ? "" : prev[s]])));

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const res = await saveRegionStates(v);
          setResult(res);
          if (res.ok) setSaves((n) => n + 1);
        });
      }}
      className="max-w-3xl"
    >
      <ul className={`${card} divide-y divide-slate-100`}>
        {SALES_REGIONS.map((region) => {
          const states = STATE_NAMES.filter((s) => v[s] === region);
          return (
            <li key={region} className="grid gap-2 px-4 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
              <p className="text-sm font-medium text-slate-900 sm:pt-2">{REGION_LABELS[region]}</p>
              <details className="group">
                <summary
                  aria-label={`States in ${REGION_LABELS[region]}`}
                  className={`${input} flex h-auto min-h-9 cursor-pointer list-none items-center justify-between gap-2 py-1.5 [&::-webkit-details-marker]:hidden`}
                >
                  <span className={states.length ? "text-slate-900" : "text-slate-400"}>
                    {states.length ? states.join(", ") : "Choose states…"}
                  </span>
                  <ChevronDown {...iconProps} className="shrink-0 text-slate-400 transition-transform duration-150 ease-out group-open:rotate-180" />
                </summary>
                <div className="mt-2 rounded-control border border-slate-200 p-3">
                  <CheckboxGrid
                    id={`states-${region}`}
                    legend={`States in ${REGION_LABELS[region]}`}
                    hideLegend
                    columns="grid-cols-1 sm:grid-cols-2"
                    hint="A state in another region moves here when you tick it."
                    value={states}
                    options={STATE_NAMES.map((s) => {
                      const other = v[s] && v[s] !== region ? v[s] : null;
                      return { value: s, label: other ? `${s} · ${REGION_LABELS[other]}` : s };
                    })}
                    onChange={(picked) => setStates(region, picked)}
                  />
                </div>
              </details>
            </li>
          );
        })}
      </ul>

      <div className="sticky bottom-0 z-10 mt-10 -mx-4 border-t border-slate-200 bg-white px-4 py-3 sm:-mx-6 sm:px-6">
        {result && !result.ok && (
          <div className="mb-3">
            <InlineMessage tone="danger">{result.error}</InlineMessage>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {unmapped > 0 && (
            <p className={`mr-auto tabular-nums ${caption}`}>
              {unmapped} {unmapped === 1 ? "state isn't" : "states aren't"} in a region. Their customers show as Unmapped in reports.
            </p>
          )}
          <Link href="/staff" className={buttonClass("secondary")}>Back to staff</Link>
          <Button type="submit" variant="primary" pending={pending} icon={<Save {...iconProps} />}>
            Save regions
          </Button>
        </div>
      </div>
      {result?.ok && <Toast key={saves} message={result.message} />}
    </form>
  );
}

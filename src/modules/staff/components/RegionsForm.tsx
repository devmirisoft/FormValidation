"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Save } from "lucide-react";
import { Button, buttonClass } from "@/src/components/ui/Button";
import { DataTable } from "@/src/components/ui/DataTable";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { Toast } from "@/src/components/ui/Toast";
import { caption, iconProps, input } from "@/src/components/ui/styles";
import { REGION_LABELS, SALES_REGIONS, STATE_NAMES, type SalesRegion } from "@/src/lib/territory";
import { saveRegionStates, type RegionsResult } from "../actions";

type RegionMap = Record<string, SalesRegion | "">;

/** One region per state, or none. A state can't be in two regions, so regions never overlap. */
export function RegionsForm({ initial }: { initial: RegionMap }) {
  const [v, setV] = useState(initial);
  const [result, setResult] = useState<RegionsResult | null>(null);
  const [saves, setSaves] = useState(0);
  const [pending, startTransition] = useTransition();
  const unmapped = STATE_NAMES.filter((s) => !v[s]).length;
  const rows = STATE_NAMES.map((state, i) => ({ state, i }));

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
      <DataTable
        caption="Region of each state and union territory"
        noun={["state", "states"]}
        rows={rows}
        rowKey={(r) => r.state}
        empty={null}
        columns={[
          { key: "state", header: "State", cell: (r) => <label htmlFor={`region-${r.i}`}>{r.state}</label> },
          {
            key: "region",
            header: "Region",
            cell: (r) => (
              <select
                id={`region-${r.i}`}
                value={v[r.state] ?? ""}
                onChange={(e) => setV((prev) => ({ ...prev, [r.state]: e.target.value as SalesRegion | "" }))}
                className={`${input} h-8 w-44`}
              >
                <option value="">No region</option>
                {SALES_REGIONS.map((region) => (
                  <option key={region} value={region}>{REGION_LABELS[region]}</option>
                ))}
              </select>
            ),
          },
        ]}
      />

      <div className="sticky bottom-0 z-10 mt-10 -mx-4 border-t border-slate-200 bg-white px-4 py-3 sm:-mx-6 sm:px-6">
        {result && !result.ok && (
          <div className="mb-3">
            <InlineMessage tone="danger">{result.error}</InlineMessage>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {unmapped > 0 && (
            <p className={`mr-auto tabular-nums ${caption}`}>
              {unmapped} {unmapped === 1 ? "state isn't" : "states aren't"} in a region. Their dealers show as Unmapped in reports.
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

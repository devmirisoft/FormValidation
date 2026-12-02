"use client";

import { useState } from "react";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { Badge } from "@/src/components/ui/Badge";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { input } from "@/src/components/ui/styles";
import type { DealerOption } from "../../queries";
import type { DealerSnapshot } from "../../schema";

/** Section 1. The select appears only while the dealer can still change (first draft, Omsons users). */
export function DealerDetails({
  options,
  dealerId,
  canChange,
  onChange,
  error,
}: {
  options: DealerOption[];
  dealerId: string;
  canChange: boolean;
  onChange: (id: string) => void;
  error?: string;
}) {
  const [search, setSearch] = useState("");
  const selected = options.find((o) => o.id === dealerId) ?? null;
  const query = search.trim().toLowerCase();
  const matches = options.filter((o) => `${o.name} ${o.code}`.toLowerCase().includes(query));
  const choices = selected && !matches.includes(selected) ? [selected, ...matches] : matches;
  return (
    <>
      {canChange ? (
        <FieldRow id="dealer" label="Dealer" required error={error} horizontal>
          <label htmlFor="dealer-search" className="sr-only">Search dealers</label>
          <input
            id="dealer-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              document.getElementById("dealer")?.focus();
            }}
            placeholder="Search by name or dealer code"
            aria-controls="dealer"
            className={`${input} mb-2`}
          />
          <select {...fieldProps("dealer", error)} value={dealerId} aria-required="true" onChange={(e) => onChange(e.target.value)} className={input}>
            <option value="">Choose a dealer</option>
            {choices.map((o) => <option key={o.id} value={o.id}>{o.name} · {o.code}</option>)}
          </select>
          {matches.length === 0 && <p role="status" className="mt-2 text-sm text-slate-600">{query ? "No matching dealers." : "No active dealers are available to select."}</p>}
        </FieldRow>
      ) : (
        <FieldRow id="dealer" label="Dealer" required error={error} horizontal>
          <input {...fieldProps("dealer", error)} value={selected?.name ?? ""} readOnly className={`${input} bg-slate-50`} />
          {!selected && !error && <div className="mt-2"><InlineMessage tone="warning">No active dealer organization is available. Contact Omsons.</InlineMessage></div>}
        </FieldRow>
      )}
      <DealerFacts dealer={selected} horizontal />
    </>
  );
}

/** The three File B rows, read-only. Shared with the read-only view. */
export function DealerFacts({ dealer, horizontal = false }: { dealer: DealerSnapshot | null; horizontal?: boolean }) {
  const row = horizontal ? "sm:grid sm:grid-cols-[minmax(0,28fr)_minmax(0,72fr)] sm:gap-4" : "";
  return (
    <dl className="space-y-3">
      <div className={row}>
        <dt className="text-sm text-slate-500">Name of the organization</dt>
        <dd className="mt-0.5 text-sm text-slate-900">{dealer?.name ?? "—"}</dd>
      </div>
      <div className={row}>
        <dt className="text-sm text-slate-500">Address of the organization</dt>
        <dd className="mt-0.5 text-sm text-slate-900">{dealer?.address ?? "—"}</dd>
      </div>
      <div className={row}>
        <dt className="text-sm text-slate-500">Dealer code / Sales representative</dt>
        <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-slate-900">
          <span className="tabular-nums">{dealer?.code ?? "—"}</span>
          {dealer?.salesRep && (
            <>
              <span className="text-slate-500" aria-hidden>/</span>
              {dealer.salesRep.name}
              {dealer.salesRep.level && <Badge dot={false}>{dealer.salesRep.level}</Badge>}
            </>
          )}
        </dd>
      </div>
    </dl>
  );
}

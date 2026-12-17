"use client";

import { useState } from "react";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { Badge } from "@/src/components/ui/Badge";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { input } from "@/src/components/ui/styles";
import type { CustomerOption } from "../../queries";
import type { CustomerSnapshot } from "../../schema";

/** Section 1. The select appears only while the customer can still change (first draft, Omsons users). */
export function CustomerDetails({
  options,
  customerId,
  canChange,
  onChange,
  error,
}: {
  options: CustomerOption[];
  customerId: string;
  canChange: boolean;
  onChange: (id: string) => void;
  error?: string;
}) {
  const [search, setSearch] = useState("");
  const selected = options.find((o) => o.id === customerId) ?? null;
  const query = search.trim().toLowerCase();
  const matches = options.filter((o) => `${o.name} ${o.code}`.toLowerCase().includes(query));
  const choices = selected && !matches.includes(selected) ? [selected, ...matches] : matches;
  return (
    <>
      {canChange ? (
        <FieldRow id="customer" label="Customer" required error={error} horizontal>
          <label htmlFor="customer-search" className="sr-only">Search customers</label>
          <input
            id="customer-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              document.getElementById("customer")?.focus();
            }}
            placeholder="Search by name or customer code"
            aria-controls="customer"
            className={`${input} mb-2`}
          />
          <select {...fieldProps("customer", error)} value={customerId} aria-required="true" onChange={(e) => onChange(e.target.value)} className={input}>
            <option value="">Choose a customer</option>
            {choices.map((o) => <option key={o.id} value={o.id}>{o.name} · {o.code}</option>)}
          </select>
          {matches.length === 0 && <p role="status" className="mt-2 text-sm text-slate-600">{query ? "No matching customers." : "No active customers are available to select."}</p>}
        </FieldRow>
      ) : (
        <FieldRow id="customer" label="Customer" required error={error} horizontal>
          <input {...fieldProps("customer", error)} value={selected?.name ?? ""} readOnly className={`${input} bg-slate-50`} />
          {!selected && !error && <div className="mt-2"><InlineMessage tone="warning">No active customer organization is available. Contact Omsons.</InlineMessage></div>}
        </FieldRow>
      )}
      <CustomerFacts customer={selected} horizontal />
    </>
  );
}

/** The three File B rows, read-only. Shared with the read-only view. */
export function CustomerFacts({ customer, horizontal = false }: { customer: CustomerSnapshot | null; horizontal?: boolean }) {
  const row = horizontal ? "sm:grid sm:grid-cols-[minmax(0,28fr)_minmax(0,72fr)] sm:gap-4" : "";
  return (
    <dl className="space-y-3">
      <div className={row}>
        <dt className="text-sm text-slate-500">Name of the organization</dt>
        <dd className="mt-0.5 text-sm text-slate-900">{customer?.name ?? "—"}</dd>
      </div>
      <div className={row}>
        <dt className="text-sm text-slate-500">Address of the organization</dt>
        <dd className="mt-0.5 text-sm text-slate-900">{customer?.address ?? "—"}</dd>
      </div>
      <div className={row}>
        <dt className="text-sm text-slate-500">Customer code / Sales representative</dt>
        <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-slate-900">
          <span className="tabular-nums">{customer?.code ?? "—"}</span>
          {customer?.salesRep && (
            <>
              <span className="text-slate-500" aria-hidden>/</span>
              {customer.salesRep.name}
              {customer.salesRep.level && <Badge dot={false}>{customer.salesRep.level}</Badge>}
            </>
          )}
        </dd>
      </div>
    </dl>
  );
}

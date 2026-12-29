"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { Badge } from "@/src/components/ui/Badge";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { iconProps, input, menuItem } from "@/src/components/ui/styles";
import { TypeableSelect } from "@/src/components/ui/TypeableSelect";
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
  const selected = options.find((o) => o.id === customerId) ?? null;

  // "New customer" opens in its own tab, so this request keeps its answers. Coming back reloads the customer list.
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    if (!creating) return;
    const reload = () => router.refresh();
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [creating, router]);

  return (
    <>
      {canChange ? (
        <FieldRow id="customer" label="Customer" required error={error} horizontal>
          <TypeableSelect
            {...fieldProps("customer", error)}
            value={customerId}
            options={options.map((o) => ({ value: o.id, label: `${o.name} · ${o.code}` }))}
            onChange={onChange}
            placeholder="Choose a customer"
            searchLabel="Search by name or customer code"
            noOptions="No active customers are available to select."
            noMatches="No matching customers."
            required
            action={
              <Link href="/customers/new" target="_blank" onClick={() => setCreating(true)} className={menuItem}>
                <Plus {...iconProps} />
                New customer
                <span className="sr-only">(opens in a new tab)</span>
              </Link>
            }
          />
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

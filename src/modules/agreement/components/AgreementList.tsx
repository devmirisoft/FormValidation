import Link from "next/link";
import { FilePlus, FileSignature, SearchX } from "lucide-react";
import { Badge } from "@/src/components/ui/Badge";
import { buttonClass } from "@/src/components/ui/Button";
import { DataTable } from "@/src/components/ui/DataTable";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { FilterActions, FilterCell, FiltersProvider, type FilterDef } from "@/src/components/ui/TableFilters";
import { iconProps } from "@/src/components/ui/styles";
import type { AgreementStatus } from "@/src/generated/prisma/enums";
import type { ScopeUser } from "@/src/lib/scope";
import { formatDate } from "@/src/modules/dashboard/admin/types";
import { isAgreementAdmin, listAgreements, type AgreementListFilters } from "../queries";
import { AGREEMENT_STATUSES, AGREEMENT_TYPES, STATUS_LABELS, TYPE_LABELS } from "../schema";

const TONES: Record<AgreementStatus, { tone: "neutral" | "warning" | "success"; tinted?: boolean }> = {
  DRAFT: { tone: "neutral" },
  AWAITING_SIGNATURES: { tone: "warning" },
  SIGNED: { tone: "success", tinted: true },
  VOID: { tone: "neutral", tinted: true },
};

export function AgreementStatusBadge({ status }: { status: AgreementStatus }) {
  const t = TONES[status];
  return <Badge tone={t.tone} tinted={t.tinted}>{STATUS_LABELS[status]}</Badge>;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");
const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | "" =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : "";

export function parseAgreementFilters(sp: Record<string, string | string[] | undefined>): AgreementListFilters {
  return { number: str(sp.number), title: str(sp.title), type: pick(sp.type, AGREEMENT_TYPES), status: pick(sp.status, AGREEMENT_STATUSES) };
}

/** The customer's Agreements tab. Call only after getAgreementCustomer() succeeded. */
export async function AgreementList({ user, customerId, filters }: { user: ScopeUser; customerId: string; filters: AgreementListFilters }) {
  const rows = await listAgreements(user, customerId, filters);
  const admin = isAgreementAdmin(user);
  const filtered = Object.values(filters).some(Boolean);
  const defs = {
    number: { name: "number", label: "Number" },
    type: { name: "type", label: "Type", options: AGREEMENT_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] })) },
    title: { name: "title", label: "Title" },
    status: {
      name: "status",
      label: "Status",
      // Customers never see drafts, so don't offer the filter.
      options: AGREEMENT_STATUSES.filter((s) => user.role !== "CUSTOMER" || s !== "DRAFT").map((s) => ({ value: s, label: STATUS_LABELS[s] })),
    },
  } satisfies Record<string, FilterDef>;
  const base = `/customers/${customerId}/agreements`;
  return (
    <FiltersProvider basePath={`/customers/${customerId}`} values={{ ...filters }} keep={{ tab: "agreements" }}>
      <DataTable
        caption="Agreements"
        toolbar={
          filtered || rows.length > 0 ? (
            <div className="flex flex-wrap items-center justify-end gap-3">
              <FilterActions defs={Object.values(defs)} />
            </div>
          ) : undefined
        }
        rows={rows}
        rowKey={(r) => r.id}
        rowHref={(r) => `${base}/${r.id}`}
        noun={["agreement", "agreements"]}
        empty={
          filtered ? (
            <EmptyState icon={SearchX} title="No agreements match these filters" description="Try a different filter, or clear them." />
          ) : (
            <EmptyState
              icon={FileSignature}
              title="No agreements yet"
              description={admin ? "Create an NDA or service agreement for this customer." : user.role === "CUSTOMER" ? "Agreements Omsons sends you will show up here." : "Agreements for this customer will show up here."}
              action={
                admin ? (
                  <Link href={`${base}/new`} className={buttonClass("secondary")}>
                    <FilePlus {...iconProps} />
                    New agreement
                  </Link>
                ) : undefined
              }
            />
          )
        }
        columns={[
          { key: "number", header: "Number", filter: <FilterCell def={defs.number} />, cell: (r) => <span className="font-medium text-slate-900 tabular-nums">{r.number}</span> },
          { key: "type", header: "Type", filter: <FilterCell def={defs.type} />, cell: (r) => TYPE_LABELS[r.type] },
          { key: "title", header: "Title", filter: <FilterCell def={defs.title} />, cell: (r) => <span className="block max-w-xs truncate">{r.title}</span> },
          { key: "version", header: "Version", align: "right", cell: (r) => r.version },
          { key: "status", header: "Status", filter: <FilterCell def={defs.status} />, cell: (r) => <AgreementStatusBadge status={r.status} /> },
          { key: "sent", header: "Sent", align: "right", cell: (r) => (r.sentAt ? formatDate(r.sentAt) : "—") },
          { key: "completed", header: "Completed", align: "right", cell: (r) => (r.completedAt ? formatDate(r.completedAt) : "—") },
        ]}
      />
    </FiltersProvider>
  );
}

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
        toolbarClassName={filtered ? undefined : "md:hidden"}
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
          {
            key: "number",
            header: "Agreement",
            filter: <FilterCell def={defs.number} />,
            cell: (r) => (
              <>
                <span className="hidden font-medium text-slate-900 tabular-nums md:inline">{r.number}</span>
                <span className="block py-2 whitespace-normal md:hidden">
                  <span className="block font-medium text-slate-900">{r.title}</span>
                  <span className="block text-xs text-slate-500 tabular-nums">{r.number} v{r.version} · {TYPE_LABELS[r.type]}</span>
                  <AgreementDates sent={r.sentAt} completed={r.completedAt} />
                </span>
              </>
            ),
          },
          { key: "type", header: "Type", className: "hidden md:table-cell", filter: <FilterCell def={defs.type} />, cell: (r) => TYPE_LABELS[r.type] },
          {
            key: "title",
            header: "Title",
            className: "hidden md:table-cell",
            filter: <FilterCell def={defs.title} />,
            cell: (r) => (
              <div className="max-w-xs py-2 whitespace-normal">
                {r.title}
                <AgreementDates sent={r.sentAt} completed={r.completedAt} />
              </div>
            ),
          },
          { key: "version", header: "Version", className: "hidden md:table-cell", align: "right", cell: (r) => r.version },
          { key: "status", header: "Status", filter: <FilterCell def={defs.status} />, cell: (r) => <AgreementStatusBadge status={r.status} /> },
          { key: "sent", header: "Sent", className: "hidden xl:table-cell", align: "right", cell: (r) => (r.sentAt ? formatDate(r.sentAt) : "—") },
          { key: "completed", header: "Completed", className: "hidden xl:table-cell", align: "right", cell: (r) => (r.completedAt ? formatDate(r.completedAt) : "—") },
        ]}
      />
    </FiltersProvider>
  );
}


function AgreementDates({ sent, completed }: { sent: Date | null; completed: Date | null }) {
  if (!sent && !completed) return null;
  return (
    <span className="mt-1 block text-xs text-slate-500 tabular-nums xl:hidden">
      {sent && <span className="block">Sent {formatDate(sent)}</span>}
      {completed && <span className="block">Completed {formatDate(completed)}</span>}
    </span>
  );
}

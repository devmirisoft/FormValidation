import { Activity } from "lucide-react";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card } from "@/src/components/ui/styles";
import { ago } from "@/src/modules/dashboard/admin/components/ActivityFeed";
import { formatDateTime } from "@/src/modules/dashboard/admin/types";
import type { FieldDiff } from "../schema";
import { DiffList } from "./DiffList";

export type ActivityRow = { id: string; action: string; userName: string | null; createdAt: Date; meta: Record<string, unknown> };

const s = (v: unknown) => (typeof v === "string" ? v : "");

const SENTENCES: Record<string, (m: Record<string, unknown>) => string> = {
  CUSTOMER_CREATED: () => "created this customer",
  CUSTOMER_UPDATED: () => "updated customer details",
  CUSTOMER_DEACTIVATED: () => "deactivated this customer",
  CUSTOMER_REACTIVATED: () => "reactivated this customer",
  CONTACT_ADDED: (m) => `added contact ${s(m.name)}`,
  CONTACT_UPDATED: (m) => `updated contact ${s(m.name)}`,
  CONTACT_REACTIVATED: (m) => `reactivated contact ${s(m.name)}`,
  CONTACT_DEACTIVATED: (m) => `deactivated contact ${s(m.name)}`,
  CONTACTS_REORDERED: () => "reordered contacts",
  PORTAL_ACCESS_GRANTED: (m) => `gave portal access to ${s(m.contactName)}`,
  PORTAL_INVITE_RESENT: (m) => `resent the portal invite to ${s(m.contactName)}`,
  PORTAL_ACCESS_REVOKED: (m) => `revoked portal access for ${s(m.contactName)}`,
  DOCUMENT_UPLOADED: (m) => `uploaded ${s(m.title)}`,
  CHANGE_REQUESTED: (m) => (m.entity === "CustomerContact" ? "requested a change to a contact" : "requested a change"),
  CHANGE_QC_APPROVED: () => "approved a change request as QC Head",
  CHANGE_APPROVED: () => "approved a change request",
  CHANGE_REJECTED: () => "rejected a change request",
};

export function ActivityList({ rows, staffNames }: { rows: ActivityRow[]; staffNames: Record<string, string> }) {
  if (!rows.length) {
    return (
      <div className={card}>
        <EmptyState icon={Activity} title="No activity yet" description="Changes to this customer, its contacts and documents show up here." />
      </div>
    );
  }
  const now = new Date();
  return (
    <ol className={`${card} divide-y divide-slate-100`}>
      {rows.map((r) => {
        const m = r.meta;
        const extra =
          r.action === "CUSTOMER_DEACTIVATED" ? `Reason: ${s(m.reason)}`
          : r.action === "CHANGE_REJECTED" ? `Note: ${s(m.note)}`
          : r.action === "CONTACTS_REORDERED" && Array.isArray(m.order) ? `New order: ${m.order.join(", ")}`
          : null;
        return (
          <li key={r.id} className="px-5 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-sm">
              <p className="text-slate-700">
                <span className="font-medium text-slate-900">{r.userName ?? "System"}</span>{" "}
                {(SENTENCES[r.action] ?? (() => r.action.toLowerCase().replaceAll("_", " ")))(m)}
              </p>
              <time dateTime={r.createdAt.toISOString()} title={formatDateTime(r.createdAt)} className="shrink-0 text-xs tabular-nums text-slate-500">
                {ago(r.createdAt, now)}
              </time>
            </div>
            {extra && <p className="mt-1 text-sm text-slate-500">{extra}</p>}
            {m.changes && typeof m.changes === "object" ? <DiffList changes={m.changes as FieldDiff} staffNames={staffNames} /> : null}
          </li>
        );
      })}
    </ol>
  );
}

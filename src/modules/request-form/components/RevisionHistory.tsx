import { Ban, CircleCheck, Clock, FileCheck, FilePenLine, History, Mail, X } from "lucide-react";
import { Badge } from "@/src/components/ui/Badge";
import { DataTable } from "@/src/components/ui/DataTable";
import { iconProps } from "@/src/components/ui/styles";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { formatDate, formatDateTime } from "@/src/modules/dashboard/admin/types";
import type { RequestStatus } from "@/src/generated/prisma/enums";
import {
  REQUEST_STATUS_LABELS,
  REQUEST_STATUS_TONES,
  REVISION_STATE_LABELS,
  revisionLabel,
  revisionState,
  type RevisionState,
} from "../options";
import type { ProjectDetail } from "../queries";

const TONES: Record<RevisionState, "neutral" | "success" | "warning" | "danger"> = {
  DRAFT: "neutral",
  PENDING: "warning",
  CURRENT: "success",
  REJECTED: "danger",
  SUPERSEDED: "neutral",
  CANCELLED: "neutral",
};

const REVISION_ICONS = { DRAFT: FilePenLine, PENDING: Clock, CURRENT: CircleCheck, REJECTED: X, SUPERSEDED: History, CANCELLED: Ban };
const REQUEST_ICONS = { DRAFT: FilePenLine, SUBMITTED: FileCheck, AWAITING_SIGNATURES: Mail, SIGNED: CircleCheck, REVISION_PENDING_APPROVAL: Clock, CANCELLED: Ban };

export function RevisionBadge({ state }: { state: RevisionState }) {
  const Icon = REVISION_ICONS[state];
  return <Badge tone={TONES[state]} dot={false}><Icon {...iconProps} />{REVISION_STATE_LABELS[state]}</Badge>;
}

export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  const Icon = REQUEST_ICONS[status];
  return <Badge tone={REQUEST_STATUS_TONES[status]} dot={false} tinted={status === "SIGNED"}><Icon {...iconProps} />{REQUEST_STATUS_LABELS[status]}</Badge>;
}

/** Every revision, oldest first. Each opens read-only; none is ever removed. */
export function RevisionHistory({ project }: { project: ProjectDetail }) {
  const rows = project.revisions.map((r, i, all) => ({ ...r, state: revisionState(r, project.form, i === all.length - 1) }));
  return (
    <DataTable
      caption="Revisions"
      rows={rows}
      rowKey={(r) => r.id}
      rowHref={(r) => (r.state === "DRAFT" ? `/fillForm/${project.id}` : `/projects/${project.id}/request?rev=${r.revisionNo}`)}
      noun={["revision", "revisions"]}
      empty={<EmptyState icon={History} title="No revisions yet" />}
      columns={[
        { key: "rev", header: "Revision", cell: (r) => <span className="font-medium text-slate-900 tabular-nums">{revisionLabel(r.revisionNo)}</span> },
        { key: "state", header: "State", cell: (r) => <RevisionBadge state={r.state} /> },
        { key: "reason", header: "Reason", cell: (r) => <span className="block max-w-xs truncate" title={r.reason ?? undefined}>{r.reason ?? (r.revisionNo === 0 ? "Original request" : "—")}</span> },
        { key: "by", header: "Created by", cell: (r) => r.createdBy.name },
        { key: "created", header: "Created", cell: (r) => <span className="tabular-nums" title={formatDateTime(r.createdAt)}>{formatDate(r.createdAt)}</span> },
        {
          key: "submitted",
          header: "Submitted",
          cell: (r) => (r.submittedAt ? <span className="tabular-nums" title={formatDateTime(r.submittedAt)}>{formatDate(r.submittedAt)}</span> : "—"),
        },
        {
          key: "decision",
          header: "Decision",
          cell: (r) =>
            r.approvedAt && r.approvedBy ? (
              <span className="tabular-nums">Approved by {[r.qcApprovedBy?.name, r.approvedBy.name].filter(Boolean).join(" and ")} · {formatDate(r.approvedAt)}</span>
            ) : r.rejectedAt && r.rejectedBy ? (
              <span className="block max-w-xs truncate tabular-nums" title={r.rejectionNote ?? undefined}>
                Rejected by {r.rejectedBy.name} · {formatDate(r.rejectedAt)}: {r.rejectionNote}
              </span>
            ) : r.qcApprovedAt && r.qcApprovedBy ? (
              <span className="tabular-nums">Approved by {r.qcApprovedBy.name}, QC Head · {formatDate(r.qcApprovedAt)}</span>
            ) : (
              "—"
            ),
        },
      ]}
    />
  );
}

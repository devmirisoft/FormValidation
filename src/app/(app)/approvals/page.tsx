import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ClipboardCheck, Clock } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { Badge } from "@/src/components/ui/Badge";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { buttonClass } from "@/src/components/ui/Button";
import { card, iconProps, pageSubtitle, pageTitle, sectionHeading, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { approvalStep, canAccess } from "@/src/lib/permissions";
import { ReviewButtons } from "@/src/modules/customers/components/ActionButtons";
import { DiffList, staffIdsIn } from "@/src/modules/customers/components/DiffList";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { listPendingChanges } from "@/src/modules/customers/queries";
import type { FieldDiff } from "@/src/modules/customers/schema";
import { ago } from "@/src/modules/dashboard/admin/components/ActivityFeed";
import { formatDate, formatDateTime } from "@/src/modules/dashboard/admin/types";
import { revisionLabel } from "@/src/modules/request-form/options";
import { listPendingRevisions } from "@/src/modules/request-form/queries";

export default function Page() {
  return (
    <PageTransition fallback={<PageLoading label="Loading approvals…" />}>
      <Approvals />
    </PageTransition>
  );
}

async function Approvals() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/approvals");
  if (!canAccess(user.role, "approvals")) notFound();
  // Yours first; for admins the ones still with the QC Head follow. The sort is stable, so each group stays oldest first.
  const waiting = (x: { qcApprovedAt: Date | null }) => approvalStep(x) !== user.role;
  const [changes, revisions] = await Promise.all([
    listPendingChanges(user).then((rows) => rows.sort((a, b) => Number(waiting(a)) - Number(waiting(b)))),
    listPendingRevisions(user).then((rows) => rows.sort((a, b) => Number(waiting(a.rev)) - Number(waiting(b.rev)))),
  ]);
  const ids = staffIdsIn(changes.map((c) => c.changes as FieldDiff));
  const staff = ids.length ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const staffNames = Object.fromEntries(staff.map((s) => [s.id, s.name]));
  const now = new Date();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>Approvals</h1>
        <p className={`mt-1 ${pageSubtitle}`}>
          {user.role === "ADMIN"
            ? "The QC Head approves first, then you. Blurred items are still with the QC Head."
            : "You approve first, then an admin. Nothing changes until both of you approve."}
        </p>
      </div>

      <h2 className={`${sectionHeading} mb-4`}>Customer details</h2>

      {changes.length === 0 ? (
        <div className={card}>
          <EmptyState icon={ClipboardCheck} title="Nothing to review" description="Change requests from customers will show up here." />
        </div>
      ) : (
        <ol className={`${card} divide-y divide-slate-100`}>
          {changes.map((c) => (
            <ApprovalRow
              key={c.id}
              waitingFor={waiting(c) ? c.customer.customerCode : null}
              submittedAt={c.createdAt}
              actions={<ReviewButtons changeId={c.id} customerName={c.customer.name} />}
            >
              <p className="text-sm text-slate-700">
                <span className="font-medium text-slate-900">{c.requestedBy.name}</span> asked to change{" "}
                {c.entity === "CustomerContact" ? <>contact {c.contactName ?? "—"} at </> : null}
                <Link href={`/customers/${c.customer.id}`} className={textLink}>
                  {c.customer.name}
                </Link>{" "}
                <span className="tabular-nums text-slate-500">({c.customer.customerCode})</span>
              </p>
              <Meta at={c.createdAt} now={now} qcApprovedBy={c.qcApprovedBy?.name} />
              <DiffList changes={c.changes as FieldDiff} staffNames={staffNames} />
            </ApprovalRow>
          ))}
        </ol>
      )}
      {changes.length > 0 && (
        <p className="mt-3 text-right text-xs tabular-nums text-slate-500">
          {changes.length} pending {changes.length === 1 ? "request" : "requests"}
        </p>
      )}

      <section className="mt-10" aria-labelledby="revisions-title">
        <h2 id="revisions-title" className={sectionHeading}>Validation requests</h2>
        <p className={`mt-1 mb-4 ${pageSubtitle}`}>New requests and revisions. Signatories get their links after both approvals.</p>
        {revisions.length === 0 ? (
          <div className={card}>
            <EmptyState icon={ClipboardCheck} title="No requests to review" description="Submitted validation requests and revisions will show up here." />
          </div>
        ) : (
          <ol className={`${card} divide-y divide-slate-100`}>
            {revisions.map((p) => (
              <ApprovalRow
                key={p.id}
                waitingFor={waiting(p.rev) ? p.number : null}
                submittedAt={p.rev.submittedAt}
                actions={
                  <Link href={`/projects/${p.id}/request?rev=${p.rev.revisionNo}`} className={buttonClass("secondary")}>
                    Review {revisionLabel(p.rev.revisionNo)}
                  </Link>
                }
              >
                <p className="text-sm text-slate-700">
                  <span className="font-medium text-slate-900">{p.rev.createdBy.name}</span> {p.rev.revisionNo === 0 ? "submitted" : "revised"}{" "}
                  <span className="font-medium text-slate-900 tabular-nums">{p.number}</span> for {p.customer.name}{" "}
                  <span className="tabular-nums text-slate-500">({p.customer.customerCode})</span>
                </p>
                <Meta at={p.rev.submittedAt} now={now} qcApprovedBy={p.rev.qcApprovedBy?.name} note={p.rev.reason} />
              </ApprovalRow>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

/** One pending item. While it waits for the QC Head, only its number (`waitingFor`) and submission date are sharp and nothing in it can be used. */
function ApprovalRow({ waitingFor, submittedAt, actions, children }: { waitingFor: string | null; submittedAt: Date; actions: ReactNode; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
      <div inert={!!waitingFor} className={`min-w-0 ${waitingFor ? "blur-[2px] select-none" : ""}`}>{children}</div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
        {waitingFor && <span className="text-sm font-medium tabular-nums text-slate-900">{waitingFor}</span>}
        <time dateTime={submittedAt.toISOString()} title={formatDateTime(submittedAt)} className="text-sm tabular-nums text-slate-500">
          Submitted {formatDate(submittedAt)}
        </time>
        {waitingFor ? <Badge dot={false}><Clock {...iconProps} />Waiting for QC Head</Badge> : actions}
      </div>
    </li>
  );
}

function Meta({ at, now, qcApprovedBy, note }: { at: Date; now: Date; qcApprovedBy?: string; note?: string | null }) {
  return (
    <p className="mt-0.5 text-xs text-slate-500">
      <time dateTime={at.toISOString()} title={formatDateTime(at)} className="tabular-nums">{ago(at, now)}</time>
      {qcApprovedBy && ` · Approved by ${qcApprovedBy}, QC Head`}
      {note && ` · ${note}`}
    </p>
  );
}

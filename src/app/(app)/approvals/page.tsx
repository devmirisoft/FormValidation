import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ClipboardCheck } from "lucide-react";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { buttonClass } from "@/src/components/ui/Button";
import { card, pageSubtitle, pageTitle, sectionHeading, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { can } from "@/src/lib/permissions";
import { ReviewButtons } from "@/src/modules/customers/components/ActionButtons";
import { DiffList, staffIdsIn } from "@/src/modules/customers/components/DiffList";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { listPendingChanges } from "@/src/modules/customers/queries";
import type { FieldDiff } from "@/src/modules/customers/schema";
import { ago } from "@/src/modules/dashboard/admin/components/ActivityFeed";
import { formatDateTime } from "@/src/modules/dashboard/admin/types";
import { revisionLabel } from "@/src/modules/request-form/options";
import { listPendingRevisions } from "@/src/modules/request-form/queries";

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading approvals…" />}>
      <Approvals />
    </Suspense>
  );
}

async function Approvals() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/approvals");
  const canApprove = can(user, "customerMaster", "approve");
  const [changes, revisions] = await Promise.all([canApprove ? listPendingChanges(user) : [], listPendingRevisions(user)]);
  const ids = staffIdsIn(changes.map((c) => c.changes as FieldDiff));
  const staff = ids.length ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const staffNames = Object.fromEntries(staff.map((s) => [s.id, s.name]));
  const now = new Date();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>Approvals</h1>
        <p className={`mt-1 ${pageSubtitle}`}>
          Changes customers asked for{user.role === "STAFF" && user.staffLevel !== "NSM" ? " on your team's customers" : ""}. Nothing changes until you approve.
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
            <li key={c.id} className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <p className="text-sm text-slate-700">
                  <span className="font-medium text-slate-900">{c.requestedBy.name}</span> asked to change{" "}
                  {c.entity === "CustomerContact" ? <>contact {c.contactName ?? "—"} at </> : null}
                  <Link href={`/customers/${c.customer.id}`} className={textLink}>
                    {c.customer.name}
                  </Link>{" "}
                  <span className="tabular-nums text-slate-500">({c.customer.customerCode})</span>
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  <time dateTime={c.createdAt.toISOString()} title={formatDateTime(c.createdAt)} className="tabular-nums">
                    {ago(c.createdAt, now)}
                  </time>
                </p>
                <DiffList changes={c.changes as FieldDiff} staffNames={staffNames} />
              </div>
              <ReviewButtons changeId={c.id} customerName={c.customer.name} />
            </li>
          ))}
        </ol>
      )}
      {changes.length > 0 && (
        <p className="mt-3 text-right text-xs tabular-nums text-slate-500">
          {changes.length} pending {changes.length === 1 ? "request" : "requests"}
        </p>
      )}

      {(user.role === "ADMIN" || user.role === "STAFF") && (
        <section className="mt-10" aria-labelledby="revisions-title">
          <h2 id="revisions-title" className={sectionHeading}>Validation request revisions</h2>
          <p className={`mt-1 mb-4 ${pageSubtitle}`}>Revisions submitted by customers. The current revision stays in effect until you approve.</p>
          {revisions.length === 0 ? (
            <div className={card}>
              <EmptyState icon={ClipboardCheck} title="No revisions to review" description="Customer revisions of validation requests will show up here." />
            </div>
          ) : (
            <ol className={`${card} divide-y divide-slate-100`}>
              {revisions.map((p) => (
                <li key={p.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm text-slate-700">
                      <span className="font-medium text-slate-900">{p.rev.createdBy.name}</span> revised{" "}
                      <span className="font-medium text-slate-900 tabular-nums">{p.number}</span> for {p.customer.name}{" "}
                      <span className="tabular-nums text-slate-500">({p.customer.customerCode})</span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      <time dateTime={p.rev.submittedAt.toISOString()} title={formatDateTime(p.rev.submittedAt)} className="tabular-nums">
                        {ago(p.rev.submittedAt, now)}
                      </time>
                      {p.rev.reason && ` · ${p.rev.reason}`}
                    </p>
                  </div>
                  <Link href={`/projects/${p.id}/request?rev=${p.rev.revisionNo}`} className={buttonClass("secondary")}>
                    Review {revisionLabel(p.rev.revisionNo)}
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}

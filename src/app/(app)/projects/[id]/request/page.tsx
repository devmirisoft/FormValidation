import Link from "next/link";
import { type ReactNode } from "react";
import { notFound } from "next/navigation";
import { Download, History, Pencil, Printer } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { buttonClass } from "@/src/components/ui/Button";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { card, iconProps, textLink } from "@/src/components/ui/styles";
import { approvalStep, can } from "@/src/lib/permissions";
import { signedUrl } from "@/src/lib/storage";
import { Loading } from "@/src/modules/customers/components/Loading";
import { formatDate } from "@/src/modules/dashboard/admin/types";
import { CancelRequestButton, ResendLinkButton, ReviseButton, RevisionDecision } from "@/src/modules/request-form/components/RequestActions";
import { RequestView } from "@/src/modules/request-form/components/RequestView";
import { RevisionBadge } from "@/src/modules/request-form/components/RevisionHistory";
import { SectionNav } from "@/src/modules/request-form/components/SectionNav";
import { isPastCancelling, revisionLabel, revisionState } from "@/src/modules/request-form/options";
import { loadProject, toSnapshot } from "@/src/modules/request-form/queries";
import { isSigningOpen } from "@/src/modules/request-form/signing";
import { readDraft } from "@/src/modules/request-form/schema";

export default function Page(props: PageProps<"/projects/[id]/request">) {
  return (
    <PageTransition fallback={<Loading label="Loading request…" />}>
      <RequestPage params={props.params} searchParams={props.searchParams} />
    </PageTransition>
  );
}

async function RequestPage({ params, searchParams }: Pick<PageProps<"/projects/[id]/request">, "params" | "searchParams">) {
  const { id } = await params;
  const loaded = await loadProject(id);
  if (!loaded) notFound();
  const { user, project } = loaded;
  const { form, latest, current } = project;

  const search = await searchParams;
  const asked = search.rev;
  const rev = typeof asked === "string" ? project.revisions.find((r) => String(r.revisionNo) === asked) : (current ?? latest);
  if (!rev) notFound();

  const state = revisionState(rev, form, rev.id === latest.id);
  const cancelled = form.status === "CANCELLED";
  const canEdit = can(user, "requestForm", "edit") && !cancelled && project.stage !== "LOCKED";
  const draftOpen = !latest.submittedAt && !cancelled;
  const canApprove = state === "PENDING" && can(user, "requestForm", "approve") && approvalStep(rev) === user.role;
  const canRevise = canEdit && !!latest.submittedAt && (form.status === "AWAITING_SIGNATURES" || form.status === "SIGNED") && project.stage !== "LOCKED";
  const canResend = canEdit && user.role !== "CUSTOMER" && isSigningOpen(form) && rev.id === form.currentRevisionId;
  const base = `/projects/${project.id}/request`;
  const revQuery = `?rev=${rev.revisionNo}`;

  const data = readDraft(rev.data);
  const notes: ReactNode[] = [];
  if (cancelled) notes.push(<>This request was cancelled{project.cancelledReason ? `: ${project.cancelledReason}` : "."}</>);
  if (state === "PENDING") {
    const approver = user.role === "CUSTOMER" ? "Omsons" : approvalStep(rev) === "QC_HEAD" ? "the QC Head" : "an admin";
    notes.push(canApprove
      ? `${revisionLabel(rev.revisionNo)} was submitted by ${rev.createdBy.name} and needs your approval.${rev.reason ? ` Reason: ${rev.reason}` : ""}`
      : `${revisionLabel(rev.revisionNo)} is waiting for approval by ${approver}.`);
  }
  if (state === "REJECTED") notes.push(`${revisionLabel(rev.revisionNo)} was rejected by ${rev.rejectedBy?.name ?? "Omsons"}: ${rev.rejectionNote ?? ""}`);
  if (current && rev.id !== current.id) {
    notes.push(<>You&apos;re viewing {revisionLabel(rev.revisionNo)}. <Link href={`${base}?rev=${current.revisionNo}`} className={textLink}>View the current revision ({revisionLabel(current.revisionNo)})</Link></>);
  }
  if (form.status === "REVISION_PENDING_APPROVAL" && rev.id !== latest.id) {
    notes.push(<>{revisionLabel(latest.revisionNo)} is waiting for approval. <Link href={`${base}?rev=${latest.revisionNo}`} className={textLink}>Review {revisionLabel(latest.revisionNo)}</Link></>);
  }
  if (draftOpen && rev.id !== latest.id) notes.push(current
    ? `${revisionLabel(latest.revisionNo)} is being drafted. ${revisionLabel(current.revisionNo)} stays in effect until it's approved.`
    : `${revisionLabel(latest.revisionNo)} is open to correct and submit again.`);
  if (state === "DRAFT" && !current && rev.reason) notes.push(rev.reason);

  return (
    <>
      <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-500">
          <span className="font-medium text-slate-900 tabular-nums">{revisionLabel(rev.revisionNo)}</span>
          <RevisionBadge state={state} />
          <span className="tabular-nums">
            {rev.submittedAt ? `Submitted ${formatDate(rev.submittedAt)}` : `Started ${formatDate(rev.createdAt)}`} by {rev.createdBy.name}
          </span>
          <Link href={`${base}/revisions`} className={`${textLink} inline-flex items-center gap-1`}>
            <History {...iconProps} /> Revision history
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {canEdit && !isPastCancelling(form, latest) && <CancelRequestButton projectId={project.id} number={project.number} />}
          <Link href={`${base}/print${revQuery}`} className={buttonClass("ghost")}>
            <Printer {...iconProps} /> Print
          </Link>
          <a href={`/api/projects/${project.id}/request/pdf${revQuery}`} className={buttonClass("secondary")}>
            <Download {...iconProps} /> Download PDF
          </a>
          {canRevise && <ReviseButton projectId={project.id} nextRevision={revisionLabel(latest.revisionNo + 1)} />}
          {canApprove && <RevisionDecision projectId={project.id} revisionId={rev.id} revision={revisionLabel(rev.revisionNo)} first={!current} />}
          {draftOpen && canEdit && (
            <Link href={`/fillForm/${project.id}`} className={buttonClass("primary")}>
              <Pencil {...iconProps} /> {latest.revisionNo === 0 ? "Continue editing" : `Edit ${revisionLabel(latest.revisionNo)}`}
            </Link>
          )}
        </div>
      </div>

      {notes.length > 0 && (
        <div className={`${card} mb-8 space-y-2 p-4`}>
          {notes.map((n, i) => (
            <InlineMessage key={i} tone="warning">{n}</InlineMessage>
          ))}
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
        <SectionNav />
        <RequestView
          data={data}
          customer={data.customer ?? toSnapshot(project.customer)}
          signatories={rev.signatories.length ? rev.signatories : null}
          fileHref={(fileId) => signedUrl(fileId)}
          signatureSrc={(fileId) => signedUrl(fileId)}
          signatoryAction={canResend ? (s) => <ResendLinkButton signatoryId={s.id} name={s.name} /> : undefined}
        />
      </div>
    </>
  );
}

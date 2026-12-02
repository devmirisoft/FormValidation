import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { can } from "@/src/lib/permissions";
import { Loading } from "@/src/modules/dealers/components/Loading";
import { RequestForm } from "@/src/modules/request-form/components/RequestForm";
import { revisionLabel } from "@/src/modules/request-form/options";
import { listDealerOptions, listMembraneOptions, loadProject } from "@/src/modules/request-form/queries";
import { readDraft } from "@/src/modules/request-form/schema";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<Loading label="Loading form…" />}><EditRequest params={params} /></Suspense>;
}

async function EditRequest({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const loaded = await loadProject(id);
  if (!loaded) notFound();
  const { user, project } = loaded;
  const rev = project.latest;
  if (!can(user, "requestForm", "edit") || rev.submittedAt || project.stage === "LOCKED" || project.form.status === "CANCELLED") {
    redirect(`/projects/${id}/request`);
  }

  const canChangeDealer = user.role !== "DEALER" && !project.form.currentRevisionId;
  const [dealers, membraneOptions] = await Promise.all([
    listDealerOptions(user, canChangeDealer ? { include: project.dealer.id } : { only: project.dealer.id }),
    listMembraneOptions(),
  ]);
  const needsApproval = rev.revisionNo > 0 && (rev.createdBy.role === "DEALER" || user.role === "DEALER");

  return (
    <RequestForm
      key={rev.id}
      project={{ id, number: project.number, createdAt: project.createdAt.toISOString(), revisionId: rev.id, revisionNo: rev.revisionNo, savedAt: rev.updatedAt.toISOString() }}
      initial={readDraft(rev.data)}
      dealers={dealers}
      dealerId={project.dealer.id}
      canChangeDealer={canChangeDealer}
      membraneOptions={membraneOptions}
      submitLabel={needsApproval ? "Submit for approval" : "Submit form"}
      revisionNotice={project.current && rev.revisionNo > 0 ? (
        <InlineMessage tone="warning">
          Reason for revision {revisionLabel(rev.revisionNo)} — {rev.reason}. {revisionLabel(project.current.revisionNo)} stays in effect until you
          submit this revision{needsApproval ? " and Omsons approves it" : ""}.
        </InlineMessage>
      ) : null}
    />
  );
}

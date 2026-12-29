import { notFound, redirect } from "next/navigation";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { can } from "@/src/lib/permissions";
import { signedUrl } from "@/src/lib/storage";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { newCustomerForm } from "@/src/modules/customers/queries";
import { RequestForm } from "@/src/modules/request-form/components/RequestForm";
import { revisionLabel } from "@/src/modules/request-form/options";
import { listCustomerOptions, listMembraneOptions, loadProject } from "@/src/modules/request-form/queries";
import { readDraft } from "@/src/modules/request-form/schema";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <PageTransition fallback={<PageLoading label="Loading form…" />}><EditRequest params={params} /></PageTransition>;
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

  const initial = readDraft(rev.data);
  // Long-lived because the form stays open for hours; /api/uploads still checks the session on every load.
  const signatureUrls = Object.fromEntries(initial.signatories.flatMap((s) => (s.signature ? [[s.signature.id, signedUrl(s.signature.id, 12 * 3600)]] : [])));
  const canChangeCustomer = user.role !== "CUSTOMER" && !project.form.currentRevisionId;
  const [customers, membraneOptions, newCustomer] = await Promise.all([
    listCustomerOptions(user, canChangeCustomer ? { include: project.customer.id } : { only: project.customer.id }),
    listMembraneOptions(),
    canChangeCustomer ? newCustomerForm(user) : null,
  ]);

  return (
    <RequestForm
      key={rev.id}
      project={{ id, number: project.number, createdAt: project.createdAt.toISOString(), revisionId: rev.id, revisionNo: rev.revisionNo, savedAt: rev.updatedAt.toISOString() }}
      initial={initial}
      signatureUrls={signatureUrls}
      customers={customers}
      customerId={project.customer.id}
      canChangeCustomer={canChangeCustomer}
      newCustomer={newCustomer}
      membraneOptions={membraneOptions}
      revisionNotice={rev.revisionNo === 0 ? null : project.current ? (
        <InlineMessage tone="warning">
          Reason for revision {revisionLabel(rev.revisionNo)} — {rev.reason}. {revisionLabel(project.current.revisionNo)} stays in effect until
          Omsons approves this revision.
        </InlineMessage>
      ) : (
        <InlineMessage tone="warning">{rev.reason}</InlineMessage>
      )}
    />
  );
}

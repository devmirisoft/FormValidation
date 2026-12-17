import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { iconProps, pageSubtitle, pageTitle, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { AgreementForm } from "@/src/modules/agreement/components/AgreementForm";
import { getAgreement, getMergeValues, getSignerOptions, isAgreementAdmin, readDraftSignatories } from "@/src/modules/agreement/queries";
import { TYPE_LABELS } from "@/src/modules/agreement/schema";
import { PageLoading } from "@/src/modules/customers/components/Loading";

type Props = PageProps<"/customers/[id]/agreements/[agreementId]/edit">;

export default function Page(props: Props) {
  return (
    <Suspense fallback={<PageLoading label="Loading the editor…" />}>
      <Editor params={props.params} />
    </Suspense>
  );
}

async function Editor({ params }: Pick<Props, "params">) {
  const { id, agreementId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/customers/${id}/agreements/${agreementId}/edit`);
  if (!isAgreementAdmin(user)) notFound();
  const a = await getAgreement(user, id, agreementId);
  if (!a) notFound();
  if (a.status !== "DRAFT") redirect(`/customers/${id}/agreements/${agreementId}`); // sent text is locked
  const [values, signers] = await Promise.all([getMergeValues(id, a), getSignerOptions(id)]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Link href={`/customers/${id}/agreements/${agreementId}`} className={`${textLink} inline-flex items-center gap-1.5 text-sm`}>
        <ArrowLeft {...iconProps} /> {a.customer.name}
      </Link>
      <header className="mt-4 mb-8">
        <h1 className={pageTitle}>Edit draft</h1>
        <p className={`${pageSubtitle} mt-1 tabular-nums`}>
          {a.number} · Version {a.version} · {TYPE_LABELS[a.type]}
        </p>
      </header>
      <AgreementForm
        agreement={{
          id: a.id,
          customerId: id,
          number: a.number,
          version: a.version,
          type: a.type,
          title: a.title,
          bodyHtml: a.bodyHtml,
          signatories: readDraftSignatories(a.draftSignatories),
        }}
        values={values}
        omsons={signers.omsons}
        customerSigners={signers.customer}
      />
    </div>
  );
}

import Link from "next/link";
import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { iconProps, textLink } from "@/src/components/ui/styles";
import { log, requestContext } from "@/src/lib/audit";
import { getCurrentUser } from "@/src/lib/auth";
import { Letterhead } from "@/src/modules/accounts/components/TaxDocument";
import { getCompanySettings } from "@/src/modules/accounts/queries";
import { PrintButton } from "@/src/modules/agreement/components/AgreementActions";
import { AgreementDocument } from "@/src/modules/agreement/components/AgreementDocument";
import { agreementHtml, getAgreement, signatureViews } from "@/src/modules/agreement/queries";
import { TYPE_LABELS } from "@/src/modules/agreement/schema";
import { Loading } from "@/src/modules/customers/components/Loading";
import { formatPrintDate } from "@/src/modules/request-form/options";

type Props = PageProps<"/customers/[id]/agreements/[agreementId]/print">;

/** A4 print view: browser print / Save as PDF. DRAFT and VOID carry a watermark. */
export default function Page(props: Props) {
  return (
    <Suspense fallback={<Loading label="Preparing the agreement…" />}>
      <PrintView params={props.params} />
    </Suspense>
  );
}

async function PrintView({ params }: Pick<Props, "params">) {
  const { id, agreementId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/customers/${id}/agreements/${agreementId}/print`);
  const a = await getAgreement(user, id, agreementId);
  if (!a) notFound();
  const [company, html] = await Promise.all([getCompanySettings(), agreementHtml(a)]);
  await log({ userId: user.id, action: "AGREEMENT_PRINT_VIEWED", entity: "Agreement", entityId: a.id, ...requestContext(await headers()) });
  const watermark = a.status === "VOID" ? "VOID" : a.status === "DRAFT" ? "DRAFT" : null;

  return (
    <div className="px-4 py-8 sm:px-6 print:p-0">
      <div className="mx-auto mb-6 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/customers/${id}/agreements/${a.id}`} className={`${textLink} inline-flex items-center gap-1.5 text-sm`}>
          <ArrowLeft {...iconProps} /> Back to the agreement
        </Link>
        <PrintButton />
      </div>
      <AgreementDocument
        html={html}
        signatures={signatureViews(a)}
        watermark={watermark}
        header={
          <div className="mb-6 text-[12px] leading-snug text-slate-900">
            <Letterhead
              company={company}
              title={TYPE_LABELS[a.type] === "Other" ? "Agreement" : TYPE_LABELS[a.type]}
              meta={[
                ["Number", a.number],
                ["Version", String(a.version)],
                ["Date", formatPrintDate(a.sentAt ?? new Date())],
                ...(watermark ? [["Status", watermark === "VOID" ? "Void" : "Draft"] as [string, string]] : []),
              ]}
            />
          </div>
        }
      />
    </div>
  );
}

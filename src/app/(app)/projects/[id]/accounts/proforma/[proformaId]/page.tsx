import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { buttonClass } from "@/src/components/ui/Button";
import { card, iconProps, sectionHeading, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { formatINR } from "@/src/modules/customers/options";
import { Loading } from "@/src/modules/customers/components/Loading";
import { formatPrintDate } from "@/src/modules/request-form/options";
import { CancelProformaButton } from "@/src/modules/accounts/components/DocumentActions";
import { StatusBadge } from "@/src/modules/accounts/components/LedgerTable";
import { TaxDocument } from "@/src/modules/accounts/components/TaxDocument";
import { getCompanySettings, getProforma, isInternal } from "@/src/modules/accounts/queries";
import { PROFORMA_STATUS } from "@/src/modules/accounts/schema";

type Params = PageProps<"/projects/[id]/accounts/proforma/[proformaId]">["params"];

export default function Page(props: PageProps<"/projects/[id]/accounts/proforma/[proformaId]">) {
  return (
    <PageTransition fallback={<Loading label="Loading proforma invoice…" />}>
      <ProformaPage params={props.params} />
    </PageTransition>
  );
}

async function ProformaPage({ params }: { params: Params }) {
  const { id, proformaId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/projects/${id}/accounts/proforma/${proformaId}`);
  const [pi, company] = await Promise.all([getProforma(user, id, proformaId), getCompanySettings()]);
  if (!pi) notFound();
  const base = `/projects/${pi.projectId}/accounts`;
  const q = pi.quotation;

  return (
    // Printed (and the PDF): only the document, the last child; the screen header and notes are hidden.
    <div className="space-y-6 print:space-y-0 print:[&>*:not(:last-child)]:hidden">
      <Link href={base} className={`inline-flex items-center gap-1.5 text-sm ${textLink}`}><ArrowLeft {...iconProps} />Accounts</Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className={`${sectionHeading} tabular-nums`}>Proforma invoice {pi.number}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-500">
            <StatusBadge labels={PROFORMA_STATUS} status={pi.status} />
            <span className="tabular-nums">{formatINR(pi.total.toString())}</span>
            <span>
              From quotation{" "}
              <Link href={`${base}/quotation/${q.id}`} className={`${textLink} tabular-nums`}>{q.number} v{q.version}</Link>
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/api/accounts/documents/proforma/${pi.id}/pdf`} className={buttonClass("ghost")}><Download {...iconProps} />Download PDF</a>
          {isInternal(user) && pi.status === "ISSUED" && <CancelProformaButton proformaId={pi.id} number={pi.number} />}
        </div>
      </div>

      {pi.cancelledReason && (
        <div className={`${card} p-4`}>
          <p className="text-sm font-medium text-slate-500">Reason for cancelling</p>
          <p className="mt-1 text-sm whitespace-pre-line text-slate-700">{pi.cancelledReason}</p>
        </div>
      )}

      <div className="overflow-x-auto print:overflow-visible">
        <div className={`${card} min-w-[720px] print:min-w-0 print:border-0`}>
        <TaxDocument
          title="Proforma invoice"
          watermark={pi.status === "CANCELLED" ? "Cancelled" : null}
          company={company}
          customer={pi.customer}
          placeOfSupply={pi.placeOfSupply}
          meta={[
            ["Proforma no.", pi.number],
            ["Date", formatPrintDate(pi.issuedAt)],
            ["Quotation", `${q.number} v${q.version}`],
          ]}
          reference={[
            ["Request no.", pi.project.number],
            ["Test product", pi.project.testProductName ?? "—"],
          ]}
          lines={q.lines}
          totals={pi}
          terms={q.terms}
        />
        </div>
      </div>
    </div>
  );
}

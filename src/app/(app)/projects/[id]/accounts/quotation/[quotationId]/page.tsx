import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Download, Pencil } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { buttonClass } from "@/src/components/ui/Button";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { card, iconProps, sectionHeading, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { formatINR } from "@/src/modules/customers/options";
import { Loading } from "@/src/modules/customers/components/Loading";
import { todayIst } from "@/src/modules/reports/dates";
import { formatPrintDate } from "@/src/modules/request-form/options";
import {
  CancelQuotationButton,
  QuotationDecision,
  ReviseQuotationButton,
  SendQuotationButton,
} from "@/src/modules/accounts/components/DocumentActions";
import { StatusBadge } from "@/src/modules/accounts/components/LedgerTable";
import { TaxDocument } from "@/src/modules/accounts/components/TaxDocument";
import { customerBalance, getCompanySettings, getQuotation, isInternal } from "@/src/modules/accounts/queries";
import { QUOTATION_STATUS } from "@/src/modules/accounts/schema";

type Params = PageProps<"/projects/[id]/accounts/quotation/[quotationId]">["params"];

export default function Page(props: PageProps<"/projects/[id]/accounts/quotation/[quotationId]">) {
  return (
    <PageTransition fallback={<Loading label="Loading quotation…" />}>
      <QuotationPage params={props.params} />
    </PageTransition>
  );
}

const WATERMARKS: Partial<Record<string, string>> = { DRAFT: "Draft", SUPERSEDED: "Superseded", CANCELLED: "Cancelled" };

async function QuotationPage({ params }: { params: Params }) {
  const { id, quotationId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/projects/${id}/accounts/quotation/${quotationId}`);
  const [q, company] = await Promise.all([getQuotation(user, id, quotationId), getCompanySettings()]);
  if (!q) notFound();
  const staff = isInternal(user);
  const label = `${q.number} v${q.version}`;
  const base = `/projects/${q.projectId}/accounts`;
  const closed = q.project.stage === "LOCKED" || q.project.stage === "CANCELLED";
  const expired = q.validUntil.toISOString().slice(0, 10) < todayIst();

  let warning: string | null = null;
  if (staff && q.status === "DRAFT" && q.customer.paymentTerms === "CREDIT" && q.customer.creditLimit) {
    const owed = await customerBalance(q.customerId);
    if (owed.plus(q.total).gt(q.customer.creditLimit)) {
      warning = `Outstanding ${formatINR(owed.toString())} plus this quotation ${formatINR(q.total.toString())} is over the ${formatINR(q.customer.creditLimit.toString())} credit limit.`;
    }
  }

  const actions = closed ? null : staff ? (
    <>
      {(q.status === "DRAFT" || q.status === "SENT" || q.status === "REJECTED" || q.status === "REVISION_REQUESTED") && (
        <CancelQuotationButton quotationId={q.id} label={label} />
      )}
      {q.status !== "DRAFT" && q.status !== "ACCEPTED" && q.status !== "SUPERSEDED" && q.status !== "CANCELLED" && (
        <ReviseQuotationButton quotationId={q.id} label={label} nextVersion={q.version + 1} />
      )}
      {q.status === "DRAFT" && (
        <>
          <Link href={`${base}/quotation/${q.id}/edit`} className={buttonClass("secondary")}><Pencil {...iconProps} />Edit</Link>
          <SendQuotationButton quotationId={q.id} label={label} warning={warning} />
        </>
      )}
    </>
  ) : q.status === "SENT" ? (
    <QuotationDecision quotationId={q.id} label={label} total={formatINR(q.total.toString())} expired={expired} />
  ) : null;

  return (
    // Printed (and the PDF): only the document, the last child; the screen header and notes are hidden.
    <div className="space-y-6 print:space-y-0 print:[&>*:not(:last-child)]:hidden">
      <Link href={base} className={`inline-flex items-center gap-1.5 text-sm ${textLink}`}><ArrowLeft {...iconProps} />Accounts</Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className={`${sectionHeading} tabular-nums`}>Quotation {label}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-500">
            <StatusBadge labels={QUOTATION_STATUS} status={q.status} />
            <span className="tabular-nums">{formatINR(q.total.toString())}</span>
            {staff && q.createdBy && <span>Prepared by {q.createdBy.name}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/api/accounts/documents/quotation/${q.id}/pdf`} className={buttonClass("ghost")}><Download {...iconProps} />Download PDF</a>
          {actions}
        </div>
      </div>

      {q.status === "SENT" && !staff && expired && (
        <InlineMessage tone="warning">This quotation expired on {formatPrintDate(q.validUntil)}. Ask for a revision to get a current one.</InlineMessage>
      )}
      {q.status === "SENT" && staff && expired && (
        <InlineMessage tone="warning">The validity date has passed, so the customer can't accept it. Revise it with a new date.</InlineMessage>
      )}
      {q.customerComment && (q.status === "REJECTED" || q.status === "REVISION_REQUESTED") && (
        <Note title={q.status === "REJECTED" ? "Reason for rejection" : "Changes requested"}>{q.customerComment}</Note>
      )}
      {q.cancelledReason && <Note title="Reason for cancelling">{q.cancelledReason}</Note>}
      {staff && q.internalNote && <Note title="Internal note (staff only)">{q.internalNote}</Note>}
      {q.status === "ACCEPTED" && q.proformas.length > 0 && (
        <p className="text-sm text-slate-700">
          Proforma invoice{" "}
          {q.proformas.map((pi, i) => (
            <span key={pi.id}>
              {i > 0 && ", "}
              <Link href={`${base}/proforma/${pi.id}`} className={`${textLink} tabular-nums`}>{pi.number}</Link>
              {pi.status === "CANCELLED" && " (cancelled)"}
            </span>
          ))}
        </p>
      )}

      <div className="overflow-x-auto print:overflow-visible">
        <div className={`${card} min-w-[720px] print:min-w-0 print:border-0`}>
        <TaxDocument
          title="Quotation"
          watermark={WATERMARKS[q.status]}
          company={company}
          customer={q.customer}
          placeOfSupply={q.placeOfSupply}
          meta={[
            ["Quotation no.", q.number],
            ["Version", String(q.version)],
            ["Date", formatPrintDate(q.sentAt ?? q.createdAt)],
            ["Valid until", formatPrintDate(q.validUntil)],
          ]}
          reference={[
            ["Request no.", q.project.number],
            ["Test product", q.project.testProductName ?? "—"],
          ]}
          lines={q.lines}
          totals={q}
          terms={q.terms}
        />
        </div>
      </div>
    </div>
  );
}

function Note({ title, children }: { title: string; children: string }) {
  return (
    <div className={`${card} p-4`}>
      <p className="text-sm font-medium text-slate-500">{title}</p>
      <p className="mt-1 text-sm whitespace-pre-line text-slate-700">{children}</p>
    </div>
  );
}

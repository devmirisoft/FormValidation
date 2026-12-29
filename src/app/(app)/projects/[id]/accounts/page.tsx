import Link from "next/link";
import { type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { FilePlus } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { Badge } from "@/src/components/ui/Badge";
import { buttonClass } from "@/src/components/ui/Button";
import { card, iconProps, sectionHeading, tableHeadCell, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { signedUrl } from "@/src/lib/storage";
import { formatDate } from "@/src/modules/dashboard/admin/types";
import { Loading } from "@/src/modules/customers/components/Loading";
import { TERMS_LABELS, formatINR } from "@/src/modules/customers/options";
import { IssueProformaButton, ReviewPurchaseOrder } from "@/src/modules/accounts/components/DocumentActions";
import { StatusBadge } from "@/src/modules/accounts/components/LedgerTable";
import { PaymentReview } from "@/src/modules/accounts/components/PaymentReview";
import { PaymentDialog, PurchaseOrderDialog } from "@/src/modules/accounts/components/UploadForms";
import { getProjectAccounts, isInternal } from "@/src/modules/accounts/queries";
import { PAYMENT_MODE_LABELS, PAYMENT_STATUS, PO_STATUS, PROFORMA_STATUS, QUOTATION_STATUS } from "@/src/modules/accounts/schema";

export default function Page(props: PageProps<"/projects/[id]/accounts">) {
  return (
    <PageTransition fallback={<Loading label="Loading accounts…" />}>
      <ProjectAccounts params={props.params} />
    </PageTransition>
  );
}

const cell = "px-4 py-2.5";
const money = (v: { toString(): string }) => formatINR(v.toString());

async function ProjectAccounts({ params }: { params: PageProps<"/projects/[id]/accounts">["params"] }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/projects/${id}/accounts`);
  const p = await getProjectAccounts(user, id);
  if (!p) notFound();
  const staff = isInternal(user);
  const closed = p.stage === "LOCKED" || p.stage === "CANCELLED";
  const live = p.quotations.find((q) => q.status !== "CANCELLED" && q.status !== "SUPERSEDED") ?? null;
  const openPo = p.purchaseOrders.some((po) => po.status !== "REJECTED");
  const base = `/projects/${p.id}/accounts`;

  const quoteAction = !staff || closed ? null : !p.requestForm?.signedAt ? null : !live ? (
    <Link href={`${base}/quotation`} className={buttonClass("primary")}><FilePlus {...iconProps} />New quotation</Link>
  ) : live.status === "DRAFT" ? (
    <Link href={`${base}/quotation/${live.id}/edit`} className={buttonClass("primary")}>Continue draft</Link>
  ) : null;

  return (
    <div className="space-y-8">
      <section className={`${card} grid gap-x-8 gap-y-4 p-5 sm:grid-cols-2 lg:grid-cols-4`} aria-label="Commercial summary">
        <Fact label="Commercial status">
          {p.cleared ? <Badge tone="success">Commercially cleared</Badge> : <Badge>Not cleared yet</Badge>}
        </Fact>
        <Fact label="Accepted quotation">{p.accepted ? money(p.accepted.total) : "—"}</Fact>
        <Fact label="Payments accepted">{money(p.paid)}</Fact>
        <Fact label="Payment terms">
          {p.customer.paymentTerms === "CREDIT" ? `Credit · ${p.customer.creditDays} days` : p.customer.paymentTerms ? TERMS_LABELS[p.customer.paymentTerms] : "—"}
        </Fact>
      </section>

      <Panel
        title="Quotations"
        description={
          !p.requestForm?.signedAt
            ? "A quotation can be prepared once the request form is signed."
            : staff
              ? "Each revision is a new version; earlier ones stay viewable, marked superseded."
              : "Open a quotation to accept it, reject it or ask for a revision."
        }
        action={quoteAction}
      >
        <Table
          empty={staff ? "No quotations yet." : "No quotation has been sent to you yet."}
          head={["Quotation", "Status", "Total", "Valid until", staff ? "Sent" : "Received"]}
          right={[2]}
          rows={p.quotations.map((q) => [
            <Link key="n" href={`${base}/quotation/${q.id}`} className={`${textLink} tabular-nums`}>{q.number} v{q.version}</Link>,
            <span key="s" className="inline-flex flex-col gap-1">
              <StatusBadge labels={QUOTATION_STATUS} status={q.status} />
              {q.customerComment && (q.status === "REJECTED" || q.status === "REVISION_REQUESTED") && (
                <span className="max-w-xs text-xs whitespace-normal text-slate-500">“{q.customerComment}”</span>
              )}
            </span>,
            money(q.total),
            formatDate(q.validUntil),
            q.sentAt ? formatDate(q.sentAt) : "—",
          ])}
        />
      </Panel>

      <Panel
        title="Proforma invoice"
        description="Issued from the accepted quotation."
        action={staff && !closed && p.accepted && !p.issued ? <IssueProformaButton quotationId={p.accepted.id} /> : null}
      >
        <Table
          empty={p.accepted ? "No proforma invoice is in force." : "Issued once a quotation is accepted."}
          head={["Proforma", "Status", "Total", "Issued"]}
          right={[2]}
          rows={p.proformaInvoices.map((pi) => [
            <Link key="n" href={`${base}/proforma/${pi.id}`} className={`${textLink} tabular-nums`}>{pi.number}</Link>,
            <StatusBadge key="s" labels={PROFORMA_STATUS} status={pi.status} />,
            money(pi.total),
            formatDate(pi.issuedAt),
          ])}
        />
      </Panel>

      <Panel
        title="Purchase order"
        description={staff ? "Accepting a PO moves the project to PO received." : "Upload your PO against the accepted quotation."}
        action={!closed && p.accepted && !openPo ? <PurchaseOrderDialog projectId={p.id} total={money(p.accepted.total)} staff={staff} /> : null}
      >
        <Table
          empty={p.accepted ? "No purchase order yet." : "A purchase order can be added once a quotation is accepted."}
          head={["PO number", "PO date", "Amount", "Status", ...(staff ? [""] : [])]}
          right={[2]}
          rows={p.purchaseOrders.map((po) => {
            const short = p.accepted && po.amount.lt(p.accepted.total) ? money(p.accepted.total.minus(po.amount)) : null;
            return [
              <span key="n" className="inline-flex flex-col">
                <a href={signedUrl(po.fileId)} target="_blank" rel="noreferrer" className={`${textLink} tabular-nums`}>{po.poNumber}</a>
                <span className="text-xs text-slate-500">{po.file.originalName}</span>
              </span>,
              formatDate(po.poDate),
              money(po.amount),
              <span key="s" className="inline-flex flex-col gap-1">
                <StatusBadge labels={PO_STATUS} status={po.status} />
                {po.reviewNote && <span className="max-w-xs text-xs whitespace-normal text-slate-500">{po.reviewNote}</span>}
                {staff && short && po.status === "SUBMITTED" && <span className="text-xs text-warning">{short} below quotation</span>}
              </span>,
              ...(staff ? [po.status === "SUBMITTED" ? <ReviewPurchaseOrder key="a" id={po.id} poNumber={po.poNumber} shortfall={short} /> : null] : []),
            ];
          })}
        />
      </Panel>

      <Panel
        title="Payments"
        description={staff ? "Accepted payments are credited to the customer's ledger." : "Payments are credited to your ledger once Omsons confirms them."}
        action={p.stage !== "CANCELLED" ? <PaymentDialog projectId={p.id} staff={staff} /> : null}
      >
        <Table
          empty="No payments yet."
          head={["Paid on", "Amount", "Mode / reference", "Status", ...(staff ? [""] : [])]}
          right={[1]}
          rows={p.payments.map((x) => [
            formatDate(x.paidOn),
            money(x.amount),
            <span key="r" className="inline-flex flex-col">
              <span>{PAYMENT_MODE_LABELS[x.mode]} {x.reference}</span>
              {x.proofFileId && <a href={signedUrl(x.proofFileId)} target="_blank" rel="noreferrer" className={`${textLink} text-xs`}>Proof of payment</a>}
            </span>,
            <span key="s" className="inline-flex flex-col gap-1">
              <StatusBadge labels={PAYMENT_STATUS} status={x.status} />
              {x.reviewNote && <span className="max-w-xs text-xs whitespace-normal text-slate-500">{x.reviewNote}</span>}
            </span>,
            ...(staff ? [x.status === "PENDING" ? <PaymentReview key="a" id={x.id} amount={money(x.amount)} customer={p.customer.name} /> : null] : []),
          ])}
        />
      </Panel>

      <p className="text-sm text-slate-500">
        <Link href={`/accounts/ledger/${p.customer.id}`} className={textLink}>{staff ? `${p.customer.name} ledger` : "Your statement of account"}</Link>
      </p>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-sm text-slate-500">{label}</p>
      <div className="mt-1 text-sm font-medium tabular-nums text-slate-900">{children}</div>
    </div>
  );
}

function Panel({ title, description, action, children }: { title: string; description: string; action: ReactNode; children: ReactNode }) {
  return (
    <section className={`${card} overflow-hidden`} aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
        <div>
          <h2 className={sectionHeading}>{title}</h2>
          <p className="mt-1 text-sm text-slate-500">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Small record tables on this page: a handful of rows each, so no paging or filters. */
function Table({ head, rows, right, empty }: { head: string[]; rows: ReactNode[][]; right: number[]; empty: string }) {
  if (!rows.length) return <p className="border-t border-slate-100 px-5 py-4 text-sm text-slate-500">{empty}</p>;
  return (
    <div className="overflow-x-auto border-t border-slate-200">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className={`${tableHeadCell} ${right.includes(i) ? "text-right" : ""}`}>
                {h || <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 align-top tabular-nums text-slate-700">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={`${cell} whitespace-nowrap ${right.includes(j) || (j === r.length - 1 && head[j] === "") ? "text-right" : ""}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

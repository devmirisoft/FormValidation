import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, MessagesSquare } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { Badge } from "@/src/components/ui/Badge";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card, iconProps, pageSubtitle, pageTitle, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { ReviewButtons } from "@/src/modules/agreement/components/AgreementActions";
import { getAgreement, getChangeRequests, isAgreementAdmin } from "@/src/modules/agreement/queries";
import { formatDateTime } from "@/src/modules/dashboard/admin/types";
import { CHANGE_STATUS_LABELS } from "@/src/modules/customers/options";
import { PageLoading } from "@/src/modules/customers/components/Loading";

type Props = PageProps<"/customers/[id]/agreements/[agreementId]/change-requests">;

export default function Page(props: Props) {
  return (
    <PageTransition fallback={<PageLoading label="Loading change requests…" />}>
      <ChangeRequests params={props.params} />
    </PageTransition>
  );
}

const TONE = { PENDING: "warning", APPROVED: "success", REJECTED: "neutral" } as const;

async function ChangeRequests({ params }: Pick<Props, "params">) {
  const { id, agreementId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/customers/${id}/agreements/${agreementId}/change-requests`);
  const a = await getAgreement(user, id, agreementId);
  if (!a) notFound();
  const requests = await getChangeRequests(id, a.number);
  const reviewer = isAgreementAdmin(user) && can(user, "agreement", "approve");

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Link href={`/customers/${id}/agreements/${a.id}`} className={`${textLink} inline-flex items-center gap-1.5 text-sm`}>
        <ArrowLeft {...iconProps} /> {a.title}
      </Link>
      <header className="mt-4 mb-8">
        <h1 className={pageTitle}>Change requests</h1>
        <p className={`${pageSubtitle} mt-1 tabular-nums`}>{a.number} · every version · {a.customer.name}</p>
      </header>

      {requests.length === 0 ? (
        <div className={card}>
          <EmptyState
            icon={MessagesSquare}
            title="No change requests"
            description={user.role === "CUSTOMER" ? "Use Request changes on the agreement before you sign it." : "Requests from the customer will show up here."}
          />
        </div>
      ) : (
        <ul className="max-w-3xl space-y-4">
          {requests.map((r) => (
            <li key={r.id} className={`${card} p-5`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{r.requestedBy.name}</p>
                  <p className="text-xs tabular-nums text-slate-500">
                    {formatDateTime(r.createdAt)} · on{" "}
                    <Link href={`/customers/${id}/agreements/${r.agreement.id}`} className={textLink}>version {r.agreement.version}</Link>
                  </p>
                </div>
                <Badge tone={TONE[r.status]}>{CHANGE_STATUS_LABELS[r.status]}</Badge>
              </div>
              {r.quotedText && (
                <blockquote className="mt-4 border-l-2 border-slate-300 pl-3 text-sm whitespace-pre-line text-slate-600">{r.quotedText}</blockquote>
              )}
              <p className="mt-3 text-sm whitespace-pre-line text-slate-700">{r.comment}</p>
              {r.status !== "PENDING" && (
                <div className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600">
                  <p className="text-xs tabular-nums text-slate-500">
                    {CHANGE_STATUS_LABELS[r.status]}
                    {r.reviewedBy ? ` by ${r.reviewedBy.name}` : ""}
                    {r.reviewedAt ? ` · ${formatDateTime(r.reviewedAt)}` : ""}
                  </p>
                  {r.reviewNote && <p className="mt-1 whitespace-pre-line">{r.reviewNote}</p>}
                  {r.resultingAgreement && (user.role === "CUSTOMER" ? (
                    // Customers never see drafts; they're notified when it's sent.
                    <p className="mt-1">Omsons is preparing version {r.resultingAgreement.version}.</p>
                  ) : (
                    <p className="mt-1">
                      New draft:{" "}
                      <Link href={`/customers/${id}/agreements/${r.resultingAgreement.id}`} className={textLink}>
                        version {r.resultingAgreement.version}
                      </Link>
                    </p>
                  ))}
                </div>
              )}
              {reviewer && r.status === "PENDING" && (
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <ReviewButtons id={r.id} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, MessagesSquare, Pencil, Printer } from "lucide-react";
import { Badge } from "@/src/components/ui/Badge";
import { buttonClass } from "@/src/components/ui/Button";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { StatusTimeline } from "@/src/components/ui/StatusTimeline";
import { card, iconProps, pageSubtitle, pageTitle, sectionHeading, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { contentIntact, currentTurn } from "@/src/lib/signatures";
import { NewVersionButton, RequestChangesButton, SignButton, VoidButton } from "@/src/modules/agreement/components/AgreementActions";
import { AgreementDocument } from "@/src/modules/agreement/components/AgreementDocument";
import { AgreementStatusBadge } from "@/src/modules/agreement/components/AgreementList";
import {
  agreementHtml,
  getAgreement,
  getTimeline,
  getVersions,
  isAgreementAdmin,
  signatureViews,
} from "@/src/modules/agreement/queries";
import { STATUS_LABELS, TYPE_LABELS } from "@/src/modules/agreement/schema";
import { formatDate, formatDateTime } from "@/src/modules/dashboard/admin/types";
import { PageLoading } from "@/src/modules/customers/components/Loading";

type Props = PageProps<"/customers/[id]/agreements/[agreementId]">;

export default function Page(props: Props) {
  return (
    <Suspense fallback={<PageLoading label="Loading agreement…" />}>
      <AgreementPage params={props.params} />
    </Suspense>
  );
}

const meta = (m: unknown) => (m && typeof m === "object" && !Array.isArray(m) ? (m as Record<string, unknown>) : {});
const text = (v: unknown) => (typeof v === "string" ? v : null);

/** Audit action → timeline wording. */
function timelineLabel(action: string, m: Record<string, unknown>): { label: string; detail?: string | null } {
  switch (action) {
    case "AGREEMENT_CREATED": return { label: "Draft created" };
    case "AGREEMENT_VERSION_CREATED": return { label: `Version ${m.version ?? ""} created from the previous version` };
    case "AGREEMENT_SENT": return { label: "Sent for signature; text locked" };
    case "AGREEMENT_SIGNED": return { label: `Signed by ${text(m.name) ?? "a signatory"}` };
    case "AGREEMENT_COMPLETED": return { label: "Signed by everyone" };
    case "AGREEMENT_CHANGE_REQUESTED": return { label: "Customer requested changes", detail: text(m.comment) };
    case "AGREEMENT_CHANGE_APPROVED": return { label: `Change request approved; version ${m.newVersion ?? ""} created` };
    case "AGREEMENT_CHANGE_REJECTED": return { label: "Change request rejected", detail: text(m.note) };
    case "AGREEMENT_VOIDED": return { label: "Voided", detail: text(m.reason) };
    case "AGREEMENT_INTEGRITY_FAILED": return { label: "Signing blocked: the text changed after it was sent" };
    default: return { label: action.toLowerCase().replace(/_/g, " ") };
  }
}

async function AgreementPage({ params }: Pick<Props, "params">) {
  const { id, agreementId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/customers/${id}/agreements/${agreementId}`);
  const a = await getAgreement(user, id, agreementId); // QC Head, out of scope, and customers' drafts: null → 404
  if (!a) notFound();

  const admin = isAgreementAdmin(user);
  const awaiting = a.status === "AWAITING_SIGNATURES";
  const [versions, timeline, html] = await Promise.all([getVersions(user, id, a.number), getTimeline(a.id), agreementHtml(a)]);
  const intact = !awaiting || contentIntact(a.renderedHtml, a.contentHash);
  const turn = awaiting ? currentTurn(a.signatories) : null;
  const myTurn = turn && turn.userId === user.id && intact ? turn : null;
  const iSigned = a.signatories.some((s) => s.userId === user.id && s.signedAt);
  const canRequestChanges = user.role === "CUSTOMER" && awaiting && !iSigned;
  const base = `/customers/${id}/agreements/${a.id}`;

  const signatures = signatureViews(a).map((s) => ({
    ...s,
    action:
      myTurn?.id === s.key ? (
        <SignButton agreementId={a.id} signatoryId={myTurn.id} title={`${a.number} v${a.version}`} signerName={myTurn.name} />
      ) : turn?.id === s.key ? (
        <span className="text-xs text-slate-500">Next to sign</span>
      ) : null,
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Link href={`/customers/${id}?tab=agreements`} className={`${textLink} inline-flex items-center gap-1.5 text-sm`}>
        <ArrowLeft {...iconProps} /> {a.customer.name}
      </Link>

      <header className="mt-4 mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className={`${pageTitle} break-words`}>{a.title}</h1>
          <div className={`${pageSubtitle} mt-2 flex flex-wrap items-center gap-x-3 gap-y-2`}>
            <span className="tabular-nums">{a.number} · Version {a.version}</span>
            <Badge dot={false}>{TYPE_LABELS[a.type]}</Badge>
            <AgreementStatusBadge status={a.status} />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {admin && a.status === "DRAFT" && (
            <Link href={`${base}/edit`} className={buttonClass("primary")}>
              <Pencil {...iconProps} /> Edit draft
            </Link>
          )}
          {admin && (a.status === "DRAFT" || awaiting) && <VoidButton id={a.id} />}
          {admin && (a.status === "SIGNED" || a.status === "VOID") && !a.nextVersion && <NewVersionButton id={a.id} />}
          {canRequestChanges && <RequestChangesButton agreementId={a.id} />}
          {(a._count.changeRequests > 0 || user.role !== "CUSTOMER") && a.sentAt && (
            <Link href={`${base}/change-requests`} className={buttonClass("secondary")}>
              <MessagesSquare {...iconProps} /> Change requests
              {a._count.changeRequests > 0 && <span className="tabular-nums">({a._count.changeRequests})</span>}
            </Link>
          )}
          <Link href={`${base}/print`} className={buttonClass("ghost")}>
            <Printer {...iconProps} /> Print
          </Link>
        </div>
      </header>

      <div className="mb-6 space-y-2">
        {a.status === "VOID" && (
          <InlineMessage tone="warning">
            Void{a.voidReason ? `: ${a.voidReason}` : ""}
            {a.voidedBy ? ` (${a.voidedBy.name}${a.voidedAt ? `, ${formatDate(a.voidedAt)}` : ""})` : ""}
          </InlineMessage>
        )}
        {a.nextVersion && (
          <p className="text-sm text-slate-700">
            Replaced by{" "}
            <Link href={`/customers/${id}/agreements/${a.nextVersion.id}`} className={textLink}>
              version {a.nextVersion.version}
            </Link>
            .
          </p>
        )}
        {!intact && (
          <InlineMessage tone="danger">
            Signing is blocked: this agreement&apos;s text no longer matches what was sent. {admin ? "Void it and send a new version." : "Omsons has been alerted."}
          </InlineMessage>
        )}
        {a.status === "DRAFT" && <p className="text-sm text-slate-500">Draft: only Omsons can see it. Highlighted fields have no value yet.</p>}
        {myTurn && <InlineMessage tone="success">It&apos;s your turn to sign. Read the agreement, then use Sign here in your signature block.</InlineMessage>}
        {a.status === "SIGNED" && a.completedAt && (
          <InlineMessage tone="success">Signed by everyone on {formatDate(a.completedAt)}. This agreement can no longer change.</InlineMessage>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 self-start overflow-x-auto rounded-card bg-slate-100 p-3 sm:p-6">
          <AgreementDocument html={html} signatures={signatures} watermark={a.status === "VOID" ? "VOID" : a.status === "DRAFT" ? "DRAFT" : null} />
        </div>

        <aside className="space-y-4">
          <section className={`${card} p-5`}>
            <h2 className={sectionHeading}>Timeline</h2>
            <div className="mt-4">
              <StatusTimeline
                items={timeline.map((t) => {
                  const l = timelineLabel(t.action, meta(t.meta));
                  return { id: t.id, label: l.label, detail: l.detail, by: t.user?.name, at: formatDateTime(t.createdAt) };
                })}
              />
            </div>
          </section>
          <section className={`${card} p-5`}>
            <h2 className={sectionHeading}>Versions</h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {versions.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  {v.id === a.id ? (
                    <span className="font-medium whitespace-nowrap text-slate-900 tabular-nums">Version {v.version} (this one)</span>
                  ) : (
                    <Link href={`/customers/${id}/agreements/${v.id}`} className={`${textLink} tabular-nums`}>
                      Version {v.version}
                    </Link>
                  )}
                  <span className="text-right text-xs text-slate-500">{STATUS_LABELS[v.status]} · {formatDate(v.sentAt ?? v.createdAt)}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

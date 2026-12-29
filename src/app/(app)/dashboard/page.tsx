import { type ReactNode } from "react";
import { redirect } from "next/navigation";
import { CircleCheck, FileText, LayoutDashboard, LoaderCircle, MessagesSquare, PenLine, Wallet } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { StatTile } from "@/src/components/ui/StatTile";
import { card, caption, iconProps, pageTitle, sectionHeading } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { BalanceTiles } from "@/src/modules/accounts/components/BalanceTiles";
import { getLedger, paymentsToReview } from "@/src/modules/accounts/queries";
import { customerAgreementSummary } from "@/src/modules/agreement/queries";
import { TERMS_LABELS } from "@/src/modules/customers/options";
import { ActionQueue } from "@/src/modules/dashboard/admin/components/ActionQueue";
import { AdminDashboard } from "@/src/modules/dashboard/admin/components/AdminDashboard";
import { formatINRCompact } from "@/src/modules/dashboard/admin/types";
import { agreementActions } from "@/src/modules/dashboard/queries";
import { QcHeadDashboard } from "@/src/modules/dashboard/qc-head/QcHeadDashboard";
import type { SessionUser } from "@/src/modules/request-form/queries";

export default function Page(props: PageProps<"/dashboard">) {
  return (
    <PageTransition
      fallback={
        <p className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-8 text-sm text-slate-500 sm:px-6">
          <LoaderCircle {...iconProps} className="animate-spin" /> Loading dashboard…
        </p>
      }
    >
      <RoleDashboard searchParams={props.searchParams} />
    </PageTransition>
  );
}

async function RoleDashboard({ searchParams }: { searchParams: PageProps<"/dashboard">["searchParams"] }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/dashboard"); // proxy normally catches this first
  if (user.role === "QC_HEAD") return <QcHeadDashboard />;
  const actions = await agreementActions(user);
  if (user.role === "ADMIN") return <AdminDashboard searchParams={await searchParams} extraActions={actions} />;
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className={pageTitle}>Dashboard</h1>
      {actions.length > 0 && (
        <section className="mt-10">
          <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className={sectionHeading}>{user.role === "CUSTOMER" ? "Needs your action" : "Needs attention"}</h2>
            <p className={caption}>As of today</p>
          </div>
          <ActionQueue items={actions} />
        </section>
      )}
      {user.role === "CUSTOMER" ? (
        <CustomerTiles user={user} />
      ) : (
        <div className={`${card} mt-10`}>
          <EmptyState icon={LayoutDashboard} title="More coming soon" description="The rest of your dashboard isn't available yet." />
        </div>
      )}
    </div>
  );
}

function Section({ title, scope, children }: { title: string; scope: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className={sectionHeading}>{title}</h2>
        <p className={caption}>{scope}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </section>
  );
}

/** Customer: their agreements by standing and their account, as of today. Each half shows only with its permission. */
async function CustomerTiles({ user }: { user: SessionUser }) {
  const hasAccounts = can(user, "accounts", "view") && !!user.customerId;
  const [agreements, ledger, paymentsPending] = await Promise.all([
    customerAgreementSummary(user),
    hasAccounts ? getLedger(user, user.customerId!, { from: null, to: null }) : null,
    hasAccounts ? paymentsToReview(user) : 0,
  ]);
  const list = agreements && `/customers/${agreements.customerId}?tab=agreements`;
  const c = ledger?.customer;
  const terms = c?.paymentTerms === "CREDIT"
    ? `Credit · ${c.creditDays ?? 0} days${c.creditLimit ? ` · Limit ${formatINRCompact(Number(c.creditLimit))}` : ""}`
    : c?.paymentTerms ? TERMS_LABELS[c.paymentTerms] : "As of today";
  return (
    <>
      {agreements && (
        <Section title="Agreements" scope="All time">
          <StatTile
            label="Agreements"
            value={agreements.total}
            icon={FileText}
            href={list!}
            caption={agreements.total ? "Sent to you by Omsons" : "None sent to you yet"}
          />
          <StatTile label="Approved" value={agreements.approved} icon={CircleCheck} href={`${list}&status=SIGNED`} caption="Signed by everyone" />
          <StatTile label="In process" value={agreements.inProcess} icon={PenLine} href={`${list}&status=AWAITING_SIGNATURES`} caption="Waiting for signatures or a new version" />
          <StatTile label="Changes requested" value={agreements.changesRequested} icon={MessagesSquare} href={list!} caption="Waiting for Omsons to revise" />
        </Section>
      )}
      {ledger && (
        <Section title="Account" scope="As of today">
          <BalanceTiles ageing={ledger.ageing} href={`/accounts/ledger/${ledger.customer.id}`} balanceCaption={terms} />
          <StatTile
            label="Payments under review"
            value={paymentsPending}
            icon={Wallet}
            href="/accounts?status=pending_review"
            caption={paymentsPending ? "Sent by you, waiting for Omsons" : "None waiting"}
          />
        </Section>
      )}
    </>
  );
}

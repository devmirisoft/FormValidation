import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle, ArrowLeft, Download } from "lucide-react";
import { buttonClass } from "@/src/components/ui/Button";
import { StatTile } from "@/src/components/ui/StatTile";
import { card, iconProps, input, label, pageSubtitle, pageTitle, sectionHeading, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { formatINRCompact } from "@/src/modules/dashboard/admin/types";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { TERMS_LABELS, formatINR } from "@/src/modules/customers/options";
import { isYmd, todayIst } from "@/src/modules/reports/dates";
import { BUCKETS } from "@/src/modules/accounts/ageing";
import { AdjustmentDialog, RecordInvoiceDialog } from "@/src/modules/accounts/components/LedgerActions";
import { LedgerTable, drCr } from "@/src/modules/accounts/components/LedgerTable";
import { customerProjects, getLedger, isInternal } from "@/src/modules/accounts/queries";

type Props = PageProps<"/accounts/ledger/[customerId]">;

export default function Page(props: Props) {
  return (
    <Suspense fallback={<PageLoading label="Loading ledger…" />}>
      <LedgerPage params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function LedgerPage({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { customerId } = await params;
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/accounts/ledger/${customerId}`);
  const ymd = (k: string) => (typeof sp[k] === "string" && isYmd(sp[k]) ? (sp[k] as string) : null);
  let from = ymd("from");
  let to = ymd("to");
  if (from && to && from > to) [from, to] = [to, from];
  const ledger = await getLedger(user, customerId, { from, to });
  if (!ledger) notFound();
  const staff = isInternal(user);
  const role = staff ? (user.role as "ADMIN" | "STAFF") : "CUSTOMER";
  const projects = staff ? await customerProjects(customerId) : [];
  const { customer, ageing } = ledger;
  const period = new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) });
  const qs = period.size ? `?${period}` : "";
  const today = todayIst();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Link href={staff ? "/accounts?view=ledgers" : "/accounts"} className={`inline-flex items-center gap-1.5 text-sm ${textLink}`}><ArrowLeft {...iconProps} />Accounts</Link>

      <div className="mt-4 mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className={pageTitle}>{staff ? `${customer.name} ledger` : "Statement of account"}</h1>
          <p className={`mt-1 ${pageSubtitle}`}>
            <span className="tabular-nums">{customer.customerCode}</span>
            {" · "}
            {customer.paymentTerms === "CREDIT" ? `Credit · ${customer.creditDays} days` : customer.paymentTerms ? TERMS_LABELS[customer.paymentTerms] : "—"}
            {customer.creditLimit && <span className="tabular-nums"> · Limit {formatINR(customer.creditLimit.toString())}</span>}
          </p>
        </div>
        {staff && (
          <div className="flex flex-wrap items-center gap-2">
            {user.role === "ADMIN" && <AdjustmentDialog customerId={customer.id} canOpen={!ledger.hasOpeningBalance} />}
            <RecordInvoiceDialog customerId={customer.id} projects={projects} />
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatTile
          label={ageing.balance.isNegative() ? "Paid in advance" : "Balance due"}
          value={formatINRCompact(ageing.balance.abs().toNumber())}
          valueTitle={drCr(ageing.balance)}
          caption="As of today"
        />
        <StatTile
          label="Overdue"
          value={formatINRCompact(ageing.overdue.amount.toNumber())}
          valueTitle={formatINR(ageing.overdue.amount.toString())}
          tone={ageing.overdue.count ? "danger" : undefined}
          caption={
            ageing.overdue.count ? (
              <span className="inline-flex items-center gap-1"><AlertTriangle size={14} strokeWidth={1.75} aria-hidden />{ageing.overdue.count} {ageing.overdue.count === 1 ? "invoice" : "invoices"} past due</span>
            ) : "No invoices past due"
          }
        />
      </div>

      {staff && (
        <section className={`${card} mt-6 p-5`} aria-labelledby="ageing-heading">
          <h2 id="ageing-heading" className={sectionHeading}>Ageing</h2>
          <p className="mt-1 text-sm text-slate-500">Unpaid tax invoices by days past their due date; payments settle the oldest first.</p>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-5">
            {BUCKETS.map((b) => (
              <div key={b.key}>
                <dt className="text-sm text-slate-500">{b.label}</dt>
                <dd className="mt-1 text-sm font-medium tabular-nums text-slate-900">{formatINR(ageing.buckets[b.key].toString())}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <div className="mt-8 mb-4 flex flex-wrap items-end justify-between gap-4">
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label="Statement period">
          <div>
            <label htmlFor="from" className={label}>From</label>
            <input id="from" name="from" type="date" max={today} defaultValue={from ?? ""} className={`${input} w-40 tabular-nums`} />
          </div>
          <div>
            <label htmlFor="to" className={label}>To</label>
            <input id="to" name="to" type="date" max={today} defaultValue={to ?? ""} className={`${input} w-40 tabular-nums`} />
          </div>
          <button type="submit" className={buttonClass("secondary")}>Apply</button>
          {(from || to) && <Link href={`/accounts/ledger/${customer.id}`} className={buttonClass("ghost")}>Clear</Link>}
        </form>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/accounts/documents/statement/${customer.id}/pdf${qs}`} className={buttonClass("ghost")}><Download {...iconProps} />PDF</a>
          <a href={`/api/accounts/documents/statement/${customer.id}/xlsx${qs}`} className={buttonClass("ghost")}><Download {...iconProps} />Excel</a>
        </div>
      </div>

      {ledger.rows.length === 0 && (
        <p className="mb-4 text-sm text-slate-500">{from || to ? "No entries in this period." : "No entries yet. Tax invoices and accepted payments appear here."}</p>
      )}
      <LedgerTable ledger={ledger} role={role} />
    </div>
  );
}

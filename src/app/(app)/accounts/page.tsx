import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle, BookOpen, FileText, Inbox, SearchX, Settings, Wallet } from "lucide-react";
import { buttonClass } from "@/src/components/ui/Button";
import { DataTable } from "@/src/components/ui/DataTable";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { StatTile } from "@/src/components/ui/StatTile";
import { FilterActions, FilterCell, FiltersProvider, GlobalSearch, type FilterDef } from "@/src/components/ui/TableFilters";
import { card, focusRing, iconProps, pageSubtitle, pageTitle, sectionHeading, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { signedUrl } from "@/src/lib/storage";
import { formatDate, formatINRCompact } from "@/src/modules/dashboard/admin/types";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { TERMS_LABELS, formatINR } from "@/src/modules/customers/options";
import { ReviewPurchaseOrder } from "@/src/modules/accounts/components/DocumentActions";
import { StatusBadge, drCr } from "@/src/modules/accounts/components/LedgerTable";
import { PaymentReview } from "@/src/modules/accounts/components/PaymentReview";
import { PaymentDialog } from "@/src/modules/accounts/components/UploadForms";
import { BUCKETS } from "@/src/modules/accounts/ageing";
import {
  PAGE_SIZE,
  isInternal,
  listLedgerSummaries,
  listPayments,
  listProformas,
  listPurchaseOrders,
  listQuotations,
  paymentProjectOptions,
  readyToQuote,
} from "@/src/modules/accounts/queries";
import { PAYMENT_MODE_LABELS, PAYMENT_STATUS, PO_STATUS, PROFORMA_STATUS, QUOTATION_STATUS } from "@/src/modules/accounts/schema";
import type { SessionUser } from "@/src/modules/request-form/queries";

type View = "quotations" | "proformas" | "purchase-orders" | "payments" | "ledgers";
const STAFF_VIEWS: [View, string][] = [["quotations", "Quotations"], ["purchase-orders", "Purchase orders"], ["payments", "Payment review"], ["ledgers", "Ledgers"]];
const CUSTOMER_VIEWS: [View, string][] = [["quotations", "Quotations"], ["proformas", "Proforma invoices"], ["purchase-orders", "Purchase orders"], ["payments", "Payments"]];
const LEDGER_FILTERS = { outstanding: "With a balance due", overdue: "Overdue" } as const;
const STATUS_LABELS: Record<View, Record<string, { label: string }>> = {
  quotations: QUOTATION_STATUS,
  proformas: {},
  "purchase-orders": PO_STATUS,
  payments: PAYMENT_STATUS,
  ledgers: Object.fromEntries(Object.entries(LEDGER_FILTERS).map(([k, label]) => [k, { label }])),
};

type F = { view: View; q: string; status: string; page: number };
const money = (v: { toString(): string }) => formatINR(v.toString());

/** URL for this hub with some params changed; changing filters resets the page. */
function href(f: F, change: Partial<F> = {}) {
  const next = { ...f, page: 1, ...change };
  const p = new URLSearchParams();
  if (next.view !== "quotations") p.set("view", next.view);
  if (next.q) p.set("q", next.q);
  if (next.status) p.set("status", next.status);
  if (next.page > 1) p.set("page", String(next.page));
  return `/accounts${p.size ? `?${p}` : ""}`;
}

export default function Page(props: PageProps<"/accounts">) {
  return (
    <Suspense fallback={<PageLoading label="Loading accounts…" />}>
      <AccountsPage searchParams={props.searchParams} />
    </Suspense>
  );
}

async function AccountsPage({ searchParams }: { searchParams: PageProps<"/accounts">["searchParams"] }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/accounts");
  if (!can(user, "accounts", "view")) notFound();
  const staff = isInternal(user);
  if (!staff && !user.customerId) notFound();

  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : "");
  let view = one("view") as View;
  let status = one("status");
  // Dashboard links: payments awaiting review, outstanding, overdue.
  if (status === "pending_review") [view, status] = ["payments", "PENDING"];
  if (status === "outstanding" || status === "overdue") view = "ledgers";
  if (view === "ledgers" && !staff) redirect(`/accounts/ledger/${user.customerId}`);
  const views = staff ? STAFF_VIEWS : CUSTOMER_VIEWS;
  if (!views.some(([v]) => v === view)) view = "quotations";
  if (!(status in STATUS_LABELS[view])) status = "";
  const f: F = { view, q: one("q").slice(0, 100), status, page: Math.max(1, Number.parseInt(one("page")) || 1) };
  const projects = staff ? [] : await paymentProjectOptions(user);

  return (
    <div className="px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className={pageTitle}>Accounts</h1>
          <p className={`mt-1 ${pageSubtitle}`}>
            {!staff ? "Your quotations, invoices, purchase orders and payments." : user.role === "STAFF" ? "Customers assigned to you and your team." : "All customers."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {user.role === "ADMIN" && (
            <Link href="/settings/company" className={buttonClass("secondary")}><Settings {...iconProps} />Company settings</Link>
          )}
          {!staff && (
            <>
              <Link href={`/accounts/ledger/${user.customerId}`} className={buttonClass("secondary")}><BookOpen {...iconProps} />Statement of account</Link>
              <PaymentDialog projects={projects.map((p) => ({ id: p.id, label: `${p.number}${p.testProductName ? ` · ${p.testProductName}` : ""}` }))} staff={false} />
            </>
          )}
        </div>
      </div>

      <nav aria-label="Accounts sections" className="mb-6 overflow-x-auto border-b border-slate-200">
        <ul className="flex gap-6">
          {views.map(([v, label]) => (
            <li key={v}>
              <Link
                href={href({ view: v, q: "", status: "", page: 1 })}
                aria-current={v === view ? "page" : undefined}
                className={`-mb-px inline-flex h-10 items-center border-b-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 ease-out ${focusRing} ${
                  v === view ? "border-brand-600 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-900"
                }`}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <Suspense key={view} fallback={<PageLoading label="Loading…" />}>
        {view === "quotations" && <Quotations user={user} f={f} staff={staff} />}
        {view === "proformas" && <Proformas user={user} f={f} />}
        {view === "purchase-orders" && <PurchaseOrders user={user} f={f} staff={staff} />}
        {view === "payments" && <Payments user={user} f={f} staff={staff} />}
        {view === "ledgers" && <Ledgers user={user} f={f} />}
      </Suspense>
    </div>
  );
}

/** Search + status filter around a DataTable; a past-the-end page goes to the last page. */
function Filtered({ f, placeholder, children }: { f: F; placeholder: string; children: (statusFilter: ReactNode) => ReactNode }) {
  const labels = STATUS_LABELS[f.view];
  const def: FilterDef = { name: "status", label: "Status", options: Object.entries(labels).map(([value, s]) => ({ value, label: s.label })) };
  const hasStatus = def.options!.length > 0;
  return (
    <FiltersProvider basePath="/accounts" values={{ q: f.q, ...(hasStatus ? { status: f.status } : {}) }} keep={f.view === "quotations" ? {} : { view: f.view }}>
      {children(
        <div className="flex flex-wrap items-center justify-between gap-3">
          <GlobalSearch name="q" label="Search" placeholder={placeholder} />
          <FilterActions defs={hasStatus ? [def] : []} />
        </div>,
      )}
    </FiltersProvider>
  );
}

function statusColumn(f: F) {
  const labels = STATUS_LABELS[f.view];
  return { filter: <FilterCell def={{ name: "status", label: "Status", options: Object.entries(labels).map(([value, s]) => ({ value, label: s.label })) }} /> };
}

function emptyFor(f: F, icon: typeof Inbox, title: string, description: string) {
  return f.q || f.status ? (
    <EmptyState icon={SearchX} title="Nothing matches these filters" description="Try a different search or status, or clear the filters." />
  ) : (
    <EmptyState icon={icon} title={title} description={description} />
  );
}

function checkPage(f: F, rows: number, total: number) {
  if (rows === 0 && total > 0) redirect(href(f, { page: Math.ceil(total / PAGE_SIZE) }));
}

// ─── Views ───────────────────────────────────────────────────────────────────

async function Quotations({ user, f, staff }: { user: SessionUser; f: F; staff: boolean }) {
  const status = f.status as keyof typeof QUOTATION_STATUS | "";
  const [{ rows, total }, ready] = await Promise.all([listQuotations(user, { q: f.q, status, page: f.page }), readyToQuote(user)]);
  checkPage(f, rows.length, total);
  return (
    <div className="space-y-8">
      {staff && ready.length > 0 && (
        <section className={`${card} overflow-hidden`} aria-labelledby="ready-heading">
          <div className="px-5 py-4">
            <h2 id="ready-heading" className={sectionHeading}>Ready to quote <span className="font-normal text-slate-500 tabular-nums">· {ready.length}</span></h2>
            <p className="mt-1 text-sm text-slate-500">Signed requests with no quotation sent or accepted.</p>
          </div>
          <ul className="divide-y divide-slate-100 border-t border-slate-200">
            {ready.map((p) => {
              const q = p.quotations[0];
              const base = `/projects/${p.id}/accounts`;
              const [to, label] = !q
                ? [`${base}/quotation`, "New quotation"]
                : q.status === "DRAFT"
                  ? [`${base}/quotation/${q.id}/edit`, "Continue draft"]
                  : [`${base}/quotation/${q.id}`, "Open to revise"];
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium tabular-nums text-slate-900">{p.number}</span>
                    <span className="text-slate-500"> · {p.customer.name}{p.testProductName ? ` · ${p.testProductName}` : ""}</span>
                    {q && q.status !== "DRAFT" && <span className="ml-2"><StatusBadge labels={QUOTATION_STATUS} status={q.status} /></span>}
                  </span>
                  <Link href={to} className={textLink}>{label}</Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <Filtered f={f} placeholder="Search quotation, project or customer">
        {(toolbar) => (
          <DataTable
            caption="Quotations"
            toolbar={toolbar}
            rows={rows}
            rowKey={(r) => r.id}
            rowHref={(r) => `/projects/${r.project.id}/accounts/quotation/${r.id}`}
            noun={["quotation", "quotations"]}
            pagination={{ page: f.page, pageSize: PAGE_SIZE, total, hrefFor: (page) => href(f, { page }) }}
            empty={emptyFor(f, FileText, "No quotations yet", staff ? "Quotations you prepare from signed requests show up here." : "Quotations Omsons sends you show up here.")}
            columns={[
              { key: "number", header: "Quotation", cell: (r) => <span className="tabular-nums">{r.number} v{r.version}</span> },
              ...(staff ? [{ key: "customer", header: "Customer", cell: (r: (typeof rows)[number]) => r.customer.name }] : []),
              { key: "project", header: "Project", cell: (r) => <span className="tabular-nums">{r.project.number}</span> },
              { key: "status", header: "Status", ...statusColumn(f), cell: (r) => <StatusBadge labels={QUOTATION_STATUS} status={r.status} /> },
              { key: "total", header: "Total", align: "right", cell: (r) => money(r.total) },
              { key: "valid", header: "Valid until", cell: (r) => <span className="tabular-nums">{formatDate(r.validUntil)}</span> },
              { key: "sent", header: staff ? "Sent" : "Received", cell: (r) => <span className="tabular-nums">{r.sentAt ? formatDate(r.sentAt) : "—"}</span> },
            ]}
          />
        )}
      </Filtered>
    </div>
  );
}

async function Proformas({ user, f }: { user: SessionUser; f: F }) {
  const { rows, total } = await listProformas(user, { q: f.q, status: "", page: f.page });
  checkPage(f, rows.length, total);
  return (
    <Filtered f={f} placeholder="Search proforma or project">
      {(toolbar) => (
        <DataTable
          caption="Proforma invoices"
          toolbar={toolbar}
          rows={rows}
          rowKey={(r) => r.id}
          rowHref={(r) => `/projects/${r.project.id}/accounts/proforma/${r.id}`}
          noun={["proforma invoice", "proforma invoices"]}
          pagination={{ page: f.page, pageSize: PAGE_SIZE, total, hrefFor: (page) => href(f, { page }) }}
          empty={emptyFor(f, FileText, "No proforma invoices yet", "A proforma invoice is issued when you accept a quotation.")}
          columns={[
            { key: "number", header: "Proforma", cell: (r) => <span className="tabular-nums">{r.number}</span> },
            { key: "project", header: "Project", cell: (r) => <span className="tabular-nums">{r.project.number}</span> },
            { key: "status", header: "Status", cell: (r) => <StatusBadge labels={PROFORMA_STATUS} status={r.status} /> },
            { key: "total", header: "Total", align: "right", cell: (r) => money(r.total) },
            { key: "issued", header: "Issued", cell: (r) => <span className="tabular-nums">{formatDate(r.issuedAt)}</span> },
          ]}
        />
      )}
    </Filtered>
  );
}

async function PurchaseOrders({ user, f, staff }: { user: SessionUser; f: F; staff: boolean }) {
  const status = f.status as keyof typeof PO_STATUS | "";
  const { rows, total } = await listPurchaseOrders(user, { q: f.q, status, page: f.page });
  checkPage(f, rows.length, total);
  const shortfall = (r: (typeof rows)[number]) => {
    const quoted = r.project.quotations[0]?.total;
    return quoted && r.amount.lt(quoted) ? money(quoted.minus(r.amount)) : null;
  };
  return (
    <Filtered f={f} placeholder="Search PO number, project or customer">
      {(toolbar) => (
        <DataTable
          caption="Purchase orders"
          toolbar={toolbar}
          rows={rows}
          rowKey={(r) => r.id}
          noun={["purchase order", "purchase orders"]}
          pagination={{ page: f.page, pageSize: PAGE_SIZE, total, hrefFor: (page) => href(f, { page }) }}
          empty={emptyFor(f, Inbox, "No purchase orders yet", staff ? "Purchase orders customers upload against accepted quotations show up here." : "Upload a PO from the project's Accounts tab once you accept a quotation.")}
          columns={[
            {
              key: "po",
              header: "PO number",
              cell: (r) => <a href={signedUrl(r.fileId)} target="_blank" rel="noreferrer" className={`${textLink} tabular-nums`}>{r.poNumber}</a>,
            },
            ...(staff ? [{ key: "customer", header: "Customer", cell: (r: (typeof rows)[number]) => r.customer.name }] : []),
            { key: "project", header: "Project", cell: (r) => <Link href={`/projects/${r.project.id}/accounts`} className={`${textLink} tabular-nums`}>{r.project.number}</Link> },
            { key: "date", header: "PO date", cell: (r) => <span className="tabular-nums">{formatDate(r.poDate)}</span> },
            {
              key: "amount",
              header: "Amount",
              align: "right",
              cell: (r) => {
                const short = staff && r.status === "SUBMITTED" ? shortfall(r) : null;
                return (
                  <span className="inline-flex flex-col items-end">
                    {money(r.amount)}
                    {short && <span className="inline-flex items-center gap-1 text-xs text-warning"><AlertTriangle size={12} strokeWidth={1.75} aria-hidden />{short} below quotation</span>}
                  </span>
                );
              },
            },
            { key: "status", header: "Status", ...statusColumn(f), cell: (r) => <StatusBadge labels={PO_STATUS} status={r.status} /> },
            ...(staff
              ? [{
                  key: "review",
                  header: "Review",
                  cell: (r: (typeof rows)[number]) => (r.status === "SUBMITTED" ? <ReviewPurchaseOrder id={r.id} poNumber={r.poNumber} shortfall={shortfall(r)} /> : <span className="text-xs text-slate-500">{r.reviewNote ?? ""}</span>),
                }]
              : [{ key: "note", header: "Note", cell: (r: (typeof rows)[number]) => <span className="text-xs text-slate-500">{r.reviewNote ?? ""}</span> }]),
          ]}
        />
      )}
    </Filtered>
  );
}

async function Payments({ user, f, staff }: { user: SessionUser; f: F; staff: boolean }) {
  const status = f.status as keyof typeof PAYMENT_STATUS | "";
  const { rows, total } = await listPayments(user, { q: f.q, status, page: f.page });
  checkPage(f, rows.length, total);
  return (
    <Filtered f={f} placeholder="Search reference, project or customer">
      {(toolbar) => (
        <DataTable
          caption="Payments"
          toolbar={toolbar}
          rows={rows}
          rowKey={(r) => r.id}
          noun={["payment", "payments"]}
          pagination={{ page: f.page, pageSize: PAGE_SIZE, total, hrefFor: (page) => href(f, { page }) }}
          empty={emptyFor(f, Wallet, staff ? "No payments to review" : "No payments yet", staff ? "Payments customers submit show up here for you to check against the bank account." : "Use Submit payment to tell Omsons about a payment.")}
          columns={[
            { key: "paid", header: "Paid on", cell: (r) => <span className="tabular-nums">{formatDate(r.paidOn)}</span> },
            ...(staff ? [{ key: "customer", header: "Customer", cell: (r: (typeof rows)[number]) => r.customer.name }] : []),
            {
              key: "project",
              header: "Project",
              cell: (r) => (r.project ? <Link href={`/projects/${r.project.id}/accounts`} className={`${textLink} tabular-nums`}>{r.project.number}</Link> : <span className="text-slate-500">On account</span>),
            },
            {
              key: "ref",
              header: "Mode / reference",
              cell: (r) => (
                <span className="inline-flex flex-col">
                  <span>{PAYMENT_MODE_LABELS[r.mode]} {r.reference}</span>
                  {r.proofFileId && <a href={signedUrl(r.proofFileId)} target="_blank" rel="noreferrer" className={`${textLink} text-xs`}>Proof of payment</a>}
                </span>
              ),
            },
            { key: "amount", header: "Amount", align: "right", cell: (r) => money(r.amount) },
            {
              key: "status",
              header: "Status",
              ...statusColumn(f),
              cell: (r) => (
                <span className="inline-flex flex-col gap-1">
                  <StatusBadge labels={PAYMENT_STATUS} status={r.status} />
                  {r.reviewNote && <span className="max-w-xs text-xs whitespace-normal text-slate-500">{r.reviewNote}</span>}
                </span>
              ),
            },
            ...(staff
              ? [{
                  key: "review",
                  header: "Review",
                  cell: (r: (typeof rows)[number]) => (r.status === "PENDING" ? <PaymentReview id={r.id} amount={money(r.amount)} customer={r.customer.name} /> : null),
                }]
              : []),
          ]}
        />
      )}
    </Filtered>
  );
}

async function Ledgers({ user, f }: { user: SessionUser; f: F }) {
  const all = await listLedgerSummaries(user);
  const outstanding = all.reduce((s, d) => (d.ageing.balance.gt(0) ? s + d.ageing.balance.toNumber() : s), 0);
  const overdue = all.reduce((s, d) => ({ amount: s.amount + d.ageing.overdue.amount.toNumber(), count: s.count + d.ageing.overdue.count }), { amount: 0, count: 0 });
  const q = f.q.toLowerCase();
  const rows = all.filter(
    (d) =>
      (!q || d.name.toLowerCase().includes(q) || d.customerCode.toLowerCase().includes(q)) &&
      (f.status !== "outstanding" || d.ageing.balance.gt(0)) &&
      (f.status !== "overdue" || d.ageing.overdue.count > 0),
  );
  const overdueBuckets = BUCKETS.filter((b) => b.key !== "notDue");
  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatTile label="Outstanding" value={formatINRCompact(outstanding)} valueTitle={formatINR(outstanding)} caption="Owed by customers, as of today" href={href(f, { status: "outstanding", q: "" })} />
        <StatTile
          label="Overdue"
          value={formatINRCompact(overdue.amount)}
          valueTitle={formatINR(overdue.amount)}
          tone={overdue.count ? "danger" : undefined}
          caption={
            overdue.count ? (
              <span className="inline-flex items-center gap-1"><AlertTriangle size={14} strokeWidth={1.75} aria-hidden />{overdue.count} {overdue.count === 1 ? "invoice" : "invoices"} past due</span>
            ) : "No invoices past due"
          }
          href={href(f, { status: "overdue", q: "" })}
        />
      </div>
      <Filtered f={f} placeholder="Search customer name or code">
        {(toolbar) => (
          <DataTable
            caption="Customer ledgers"
            toolbar={toolbar}
            rows={rows}
            rowKey={(r) => r.id}
            rowHref={(r) => `/accounts/ledger/${r.id}`}
            noun={["customer", "customers"]}
            empty={emptyFor(f, BookOpen, "No customers yet", "Customers in your scope show up here with their balance.")}
            columns={[
              { key: "name", header: "Customer", cell: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
              { key: "terms", header: "Terms", cell: (r) => (r.paymentTerms === "CREDIT" ? <span className="tabular-nums">Credit · {r.creditDays} days</span> : r.paymentTerms ? TERMS_LABELS[r.paymentTerms] : "—") },
              { key: "balance", header: "Balance", align: "right", cell: (r) => drCr(r.ageing.balance) },
              ...overdueBuckets.map((b) => ({
                key: b.key,
                header: b.label,
                align: "right" as const,
                cell: (r: (typeof rows)[number]) => (r.ageing.buckets[b.key].isZero() ? <span className="text-slate-400">—</span> : money(r.ageing.buckets[b.key])),
              })),
              { key: "status", header: "Overdue", ...statusColumn(f), cell: (r) => (r.ageing.overdue.count ? (
                <span className="inline-flex items-center gap-1 tabular-nums text-danger"><AlertTriangle size={14} strokeWidth={1.75} aria-hidden />{r.ageing.overdue.count} past due</span>
              ) : <span className="text-slate-500">None</span>) },
            ]}
          />
        )}
      </Filtered>
    </div>
  );
}

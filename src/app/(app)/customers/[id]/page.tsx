import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { Clock, FilePlus, FolderKanban, UserRound } from "lucide-react";
import { Badge } from "@/src/components/ui/Badge";
import { buttonClass } from "@/src/components/ui/Button";
import { DataTable } from "@/src/components/ui/DataTable";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { card, focusRing, iconProps, sectionHeading } from "@/src/components/ui/styles";
import type { UserStatus } from "@/src/generated/prisma/enums";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { can, canSeeMoney } from "@/src/lib/permissions";
import { signedUrl } from "@/src/lib/storage";
import { AgreementList, parseAgreementFilters } from "@/src/modules/agreement/components/AgreementList";
import { isAgreementAdmin } from "@/src/modules/agreement/queries";
import { ActivityList } from "@/src/modules/customers/components/ActivityList";
import { PortalAccessButtons } from "@/src/modules/customers/components/ActionButtons";
import { ChangeRequestDialog, type ChangeField } from "@/src/modules/customers/components/ChangeRequestDialog";
import { CustomerHeader } from "@/src/modules/customers/components/CustomerHeader";
import { staffIdsIn } from "@/src/modules/customers/components/DiffList";
import { DocumentsList } from "@/src/modules/customers/components/DocumentsList";
import { Loading, PageLoading } from "@/src/modules/customers/components/Loading";
import {
  COUNTRIES,
  DESIGNATIONS,
  DESIGNATION_LABELS,
  INDIAN_STATES,
  STATUS_LABELS,
  TERMS_LABELS,
  TYPE_LABELS,
  formatINR,
} from "@/src/modules/customers/options";
import {
  countPendingForCustomer,
  getCustomer,
  getCustomerActivity,
  getCustomerDocuments,
  type CustomerDetail,
} from "@/src/modules/customers/queries";
import type { FieldDiff } from "@/src/modules/customers/schema";
import { formatDate } from "@/src/modules/dashboard/admin/types";

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "contacts", label: "Contacts" },
  { key: "terms", label: "Business terms" },
  { key: "documents", label: "Documents" },
  { key: "agreements", label: "Agreements" },
  { key: "projects", label: "Projects" },
  { key: "activity", label: "Activity" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

type User = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export default function Page(props: PageProps<"/customers/[id]">) {
  return (
    <Suspense fallback={<PageLoading label="Loading customer…" />}>
      <CustomerPage params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function CustomerPage({
  params,
  searchParams,
}: {
  params: PageProps<"/customers/[id]">["params"];
  searchParams: PageProps<"/customers/[id]">["searchParams"];
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/customers/${id}`);
  if (!can(user, "customerMaster", "view")) notFound();
  const customer = await getCustomer(user, id);
  if (!customer) notFound(); // missing and out-of-scope look the same

  const isCustomer = user.role === "CUSTOMER";
  const hide: Partial<Record<TabKey, boolean>> = {
    activity: isCustomer, // audit trail is internal
    terms: !customer.terms, // money: not for the QC Head
    agreements: !can(user, "agreement", "view"), // QC Head: no tab at all
  };
  const tabs = TABS.filter((t) => !hide[t.key]);
  const sp = await searchParams;
  // Old links used ?tab=agreement.
  const requested = sp.tab === "agreement" ? "agreements" : sp.tab;
  const tab: TabKey = tabs.find((t) => t.key === requested)?.key ?? "overview";
  const canEdit = can(user, "customerMaster", "edit");

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <CustomerHeader
        customer={customer}
        canEdit={canEdit}
        actions={
          isAgreementAdmin(user) && customer.status === "ACTIVE" ? (
            <Link href={`/customers/${id}/agreements/new`} className={buttonClass("secondary")}>
              <FilePlus {...iconProps} />
              New agreement
            </Link>
          ) : undefined
        }
      />

      <nav aria-label="Customer sections" className="mb-6 overflow-x-auto border-b border-slate-200">
        <ul className="flex gap-6">
          {tabs.map((t) => (
            <li key={t.key}>
              <Link
                href={t.key === "overview" ? `/customers/${id}` : `/customers/${id}?tab=${t.key}`}
                aria-current={t.key === tab ? "page" : undefined}
                className={`-mb-px inline-flex h-10 items-center border-b-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 ease-out ${focusRing} ${
                  t.key === tab ? "border-brand-600 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-900"
                }`}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <Suspense key={tab} fallback={<Loading label="Loading…" />}>
        {tab === "overview" && <Overview customer={customer} user={user} />}
        {tab === "contacts" && <Contacts customer={customer} user={user} canEdit={canEdit} />}
        {tab === "terms" && customer.terms && <Terms terms={customer.terms} />}
        {tab === "documents" && <Documents customer={customer} canEdit={canEdit} agreements={can(user, "agreement", "view")} />}
        {tab === "agreements" && <AgreementList user={user} customerId={customer.id} filters={parseAgreementFilters(sp)} />}
        {tab === "projects" && <ComingSoon icon={FolderKanban} what="Projects for this customer" />}
        {tab === "activity" && <ActivityTab customerId={customer.id} money={canSeeMoney(user.role)} />}
      </Suspense>
    </div>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${card} p-5`}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <h2 className={sectionHeading}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Facts({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-slate-500">{label}</dt>
          <dd className="mt-0.5 text-sm break-words text-slate-900">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

async function PendingNote({ customerId }: { customerId: string }) {
  const n = await countPendingForCustomer(customerId);
  if (!n) return null;
  return (
    <p className="flex items-center gap-1.5 text-sm text-slate-500">
      <Clock size={14} strokeWidth={1.75} aria-hidden />
      <span className="tabular-nums">{n}</span> change {n === 1 ? "request is" : "requests are"} awaiting review.
    </p>
  );
}

function customerChangeFields(c: CustomerDetail): ChangeField[] {
  const domestic = c.type === "DOMESTIC";
  const opt = (list: readonly string[]) => list.map((v) => ({ value: v, label: v }));
  return [
    { name: "name", label: "Company name", value: c.name },
    { name: "addressLine1", label: "Address line 1", value: c.addressLine1 },
    { name: "addressLine2", label: "Address line 2", value: c.addressLine2 ?? "" },
    { name: "city", label: "City", value: c.city },
    domestic
      ? { name: "state", label: "State or union territory", value: c.state, options: opt(INDIAN_STATES.map((s) => s.name)) }
      : { name: "state", label: "State, province or region", value: c.state },
    ...(domestic ? [] : [{ name: "country", label: "Country", value: c.country, options: opt(COUNTRIES) }]),
    { name: "postalCode", label: domestic ? "PIN code" : "Postal code", value: c.postalCode },
    ...(domestic
      ? [
          { name: "gstin", label: "GSTIN", value: c.gstin ?? "", hint: "15 characters; must match the state" },
          { name: "pan", label: "PAN", value: c.pan ?? "", hint: "Characters 3–12 of the GSTIN" },
        ]
      : []),
  ];
}

function Overview({ customer: c, user }: { customer: CustomerDetail; user: User }) {
  const isCustomer = user.role === "CUSTOMER";
  return (
    <div className="space-y-4">
      {isCustomer && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Suspense fallback={null}>
            <PendingNote customerId={c.id} />
          </Suspense>
          <div className="ml-auto">
            <ChangeRequestDialog entity="Customer" entityId={c.id} title="Request a change to your company details" fields={customerChangeFields(c)} />
          </div>
        </div>
      )}
      {c.status === "INACTIVE" && (
        <InlineMessage tone="warning">
          This customer is inactive{c.deactivatedReason ? `: ${c.deactivatedReason}` : "."}
        </InlineMessage>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Company details">
          <Facts
            items={[
              ["Name", c.name],
              ["Customer code", <span key="c" className="tabular-nums">{c.customerCode}</span>],
              ["Type", TYPE_LABELS[c.type]],
              ["Status", STATUS_LABELS[c.status]],
              ["Created", <span key="d" className="tabular-nums">{formatDate(c.createdAt)} by {c.createdBy.name}</span>],
            ]}
          />
        </Panel>
        <Panel title="Address">
          <Facts
            items={[
              ["Address", [c.addressLine1, c.addressLine2].filter(Boolean).join(", ")],
              ["City", c.city],
              ["State", c.state],
              [c.type === "DOMESTIC" ? "PIN code" : "Postal code", <span key="p" className="tabular-nums">{c.postalCode}</span>],
              ["Country", c.country],
            ]}
          />
        </Panel>
        {c.type === "DOMESTIC" && (
          <Panel title="Tax">
            <Facts
              items={[
                ["GSTIN", <span key="g" className="tabular-nums">{c.gstin}</span>],
                ["PAN", <span key="p" className="tabular-nums">{c.pan}</span>],
              ]}
            />
          </Panel>
        )}
        {!isCustomer && (
          <Panel title="Remarks">
            <p className="text-sm whitespace-pre-line text-slate-700">{c.remarks || "No remarks."}</p>
          </Panel>
        )}
      </div>
    </div>
  );
}

const PORTAL: Record<UserStatus, { label: string; tone: "success" | "warning" | "neutral" }> = {
  ACTIVE: { label: "Active", tone: "success" },
  INVITED: { label: "Invite sent", tone: "warning" },
  DEACTIVATED: { label: "Revoked", tone: "neutral" },
};

function Contacts({ customer: c, user, canEdit }: { customer: CustomerDetail; user: User; canEdit: boolean }) {
  const isCustomer = user.role === "CUSTOMER";
  const active = c.contacts.filter((x) => x.isActive);
  const inactive = c.contacts.filter((x) => !x.isActive);
  type Row = (typeof active)[number];
  return (
    <div className="space-y-4">
      {isCustomer && (
        <Suspense fallback={null}>
          <PendingNote customerId={c.id} />
        </Suspense>
      )}
      <DataTable<Row>
        caption="Contacts in priority order"
        rows={active}
        rowKey={(x) => x.id}
        noun={["active contact", "active contacts"]}
        empty={<EmptyState icon={UserRound} title="No active contacts" description="Edit the customer to add one." />}
        columns={[
          { key: "priority", header: "Priority", align: "right", cell: (x) => x.priority },
          {
            key: "name",
            header: "Name",
            cell: (x) => (
              <span className="inline-flex items-center gap-2">
                <span className="font-medium text-slate-900">{x.name}</span>
                {x.isDecisionMaker && <Badge dot={false}>Decision maker</Badge>}
              </span>
            ),
          },
          {
            key: "designation",
            header: "Designation",
            cell: (x) => (x.designation === "OTHER" ? x.designationOther : DESIGNATION_LABELS[x.designation]),
          },
          { key: "phone", header: "Phone", cell: (x) => <span className="tabular-nums">{x.phone}</span> },
          { key: "email", header: "Email", cell: (x) => x.email },
          // Logins are Omsons' to manage, so customers see their "Request a change" column instead.
          ...(isCustomer ? [] : [{
            key: "portal",
            header: "Portal access",
            // Status and its action share a cell, so the table fits without scrolling on desktop.
            cell: (x: Row) => {
              const p = x.portalUser ? PORTAL[x.portalUser.status] : null;
              return (
                <div className="flex items-center justify-between gap-3">
                  {p ? <Badge tone={p.tone}>{p.label}</Badge> : <span className="text-slate-500">None</span>}
                  {canEdit && (
                    <PortalAccessButtons
                      contactId={x.id}
                      name={x.name}
                      email={x.email}
                      status={x.portalUser?.status ?? null}
                      disabledReason={c.status !== "ACTIVE" ? "Customer is inactive" : undefined}
                    />
                  )}
                </div>
              );
            },
          }]),
          ...(isCustomer
            ? [
                {
                  key: "actions",
                  header: "Actions",
                  align: "right" as const,
                  cell: (x: Row) => (
                      <ChangeRequestDialog
                        entity="CustomerContact"
                        entityId={x.id}
                        title={`Request a change to ${x.name}`}
                        buttonLabel="Request a change"
                        fields={[
                          { name: "name", label: "Name", value: x.name },
                          {
                            name: "designation",
                            label: "Designation",
                            value: x.designation,
                            options: DESIGNATIONS.map((d) => ({ value: d, label: DESIGNATION_LABELS[d] })),
                          },
                          { name: "designationOther", label: "Designation (other)", value: x.designationOther ?? "", showWhen: { field: "designation", equals: "OTHER" } },
                          { name: "phone", label: "Phone", value: x.phone, hint: "With country code, e.g. +91 98765 43210" },
                          { name: "email", label: "Email", value: x.email },
                        ]}
                      />
                  ),
                },
              ]
            : []),
        ]}
      />
      {!isCustomer && inactive.length > 0 && (
        <Panel title="Inactive contacts">
          <ul className="space-y-1 text-sm text-slate-500">
            {inactive.map((x) => (
              <li key={x.id}>
                {x.name} · {x.email}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

function Terms({ terms: c }: { terms: NonNullable<CustomerDetail["terms"]> }) {
  const credit = c.paymentTerms === "CREDIT";
  return (
    <div className="max-w-3xl">
      <Panel title="Business terms">
        <Facts
          items={[
            ["Payment terms", TERMS_LABELS[c.paymentTerms]],
            ...(credit
              ? ([
                  ["Credit limit", <span key="l" className="tabular-nums">{c.creditLimit ? formatINR(c.creditLimit.toString()) : "—"}</span>],
                  ["Credit period", <span key="d" className="tabular-nums">{c.creditDays} days</span>],
                ] as [string, ReactNode][])
              : ([["Credit", "None — payment in advance"]] as [string, ReactNode][])),
          ]}
        />
      </Panel>
    </div>
  );
}

/** `agreements`: may open agreements. NDAs signed in the app link to their print page, so others (QC Head) don't get them. */
async function Documents({ customer, canEdit, agreements }: { customer: CustomerDetail; canEdit: boolean; agreements: boolean }) {
  const docs = await getCustomerDocuments(customer.id);
  return (
    <DocumentsList
      customerId={customer.id}
      canUpload={canEdit}
      docs={docs.flatMap((d) => {
        const link = d.file
          ? { fileName: d.file.originalName, href: signedUrl(d.file.id) }
          : d.agreementId && agreements
            ? { fileName: "Signed in the portal", href: `/customers/${customer.id}/agreements/${d.agreementId}/print` }
            : null;
        if (!link) return [];
        return [{
          id: d.id,
          title: d.title,
          type: d.type,
          signedOn: d.signedOn,
          validUntil: d.validUntil,
          uploadedBy: d.uploadedBy.name,
          createdAt: d.createdAt,
          ...link,
        }];
      })}
    />
  );
}

async function ActivityTab({ customerId, money }: { customerId: string; money: boolean }) {
  const logs = await getCustomerActivity(customerId, money);
  const rows = logs.map((l) => ({
    id: l.id,
    action: l.action,
    userName: l.user?.name ?? null,
    createdAt: l.createdAt,
    meta: (l.meta && typeof l.meta === "object" && !Array.isArray(l.meta) ? l.meta : {}) as Record<string, unknown>,
  }));
  const ids = staffIdsIn(rows.flatMap((r) => (r.meta.changes ? [r.meta.changes as FieldDiff] : [])));
  const staff = ids.length ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  return <ActivityList rows={rows} staffNames={Object.fromEntries(staff.map((s) => [s.id, s.name]))} />;
}

function ComingSoon({ icon, what }: { icon: typeof Clock; what: string }) {
  return (
    <div className={card}>
      <EmptyState icon={icon} title="Coming soon" description={`${what} will show up here.`} />
    </div>
  );
}

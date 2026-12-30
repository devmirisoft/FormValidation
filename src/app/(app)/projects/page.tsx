import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Ban, ClipboardList, Download, Eye, Flag, History, Pencil, Plus, Printer, SearchX } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { Badge } from "@/src/components/ui/Badge";
import { buttonClass } from "@/src/components/ui/Button";
import { DataTable } from "@/src/components/ui/DataTable";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { RowMenu } from "@/src/components/ui/RowMenu";
import { FilterActions, FilterCell, FiltersProvider, GlobalSearch, type FilterDef } from "@/src/components/ui/TableFilters";
import { iconProps, menuItem, menuItemDanger, pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { formatDate, formatDateTime } from "@/src/modules/dashboard/admin/types";
import { CancelRequestButton, ReviseButton } from "@/src/modules/request-form/components/RequestActions";
import { RequestStatusBadge } from "@/src/modules/request-form/components/RevisionHistory";
import {
  FILTER_TYPES,
  FILTER_TYPE_LABELS,
  PROJECT_STAGES,
  REQUEST_STATUSES,
  REQUEST_STATUS_LABELS,
  isPastCancelling,
  revisionLabel,
  STAGE_LABELS,
  type FilterType,
} from "@/src/modules/request-form/options";
import { PAGE_SIZE, listProjects, parseFilters, type ProjectFilters, type SortKey } from "@/src/modules/request-form/queries";

export default function Page(props: PageProps<"/projects">) {
  return (
    <PageTransition fallback={<PageLoading label="Loading validation requests…" />}>
      <ProjectsPage searchParams={props.searchParams} />
    </PageTransition>
  );
}

const FILTER_KEYS = ["q", "number", "customer", "product", "filterType", "status", "stage"] as const;

async function ProjectsPage({ searchParams }: { searchParams: PageProps<"/projects">["searchParams"] }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/projects");
  if (!can(user, "requestForm", "view")) notFound();

  const filters = parseFilters(await searchParams);
  const { rows, total } = await listProjects(user, filters);
  const canCreate = can(user, "requestForm", "create");
  const filtered = FILTER_KEYS.some((k) => filters[k] !== "");
  const hrefFor = (page: number) => `/projects?${query(filters, { page })}`;
  if (rows.length === 0 && total > 0) redirect(hrefFor(Math.ceil(total / PAGE_SIZE)));

  const defs: Record<Exclude<(typeof FILTER_KEYS)[number], "q">, FilterDef> = {
    number: { name: "number", label: "Request no." },
    customer: { name: "customer", label: "Customer" },
    product: { name: "product", label: "Test product" },
    filterType: { name: "filterType", label: "Filter type", options: FILTER_TYPES.map((t) => ({ value: t, label: FILTER_TYPE_LABELS[t] })) },
    status: { name: "status", label: "Status", options: REQUEST_STATUSES.map((s) => ({ value: s, label: REQUEST_STATUS_LABELS[s] })) },
    stage: { name: "stage", label: "Stage", options: PROJECT_STAGES.map((s) => ({ value: s, label: STAGE_LABELS[s] })) },
  };
  const sort = (key: SortKey) => {
    const dir = filters.sort === key ? filters.dir : null;
    const next = dir === null ? "asc" : dir === "asc" ? "desc" : "";
    return { dir: dir || null, href: `/projects?${query(filters, { sort: next ? key : "", dir: next })}` };
  };
  const filterOnly = (key: keyof typeof defs) => ({ key, filter: <FilterCell def={defs[key]} /> });
  const dateCell = (d: Date) => <span className="tabular-nums" title={formatDateTime(d)}>{formatDate(d)}</span>;

  return (
    <div className="px-4 py-8 sm:px-6">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className={pageTitle}>Validation requests</h1>
          <p className={`mt-1 ${pageSubtitle}`}>
            {user.role === "CUSTOMER"
              ? "Your company's filter validation requests."
              : user.role === "STAFF" && user.staffLevel !== "NSM"
                ? "Requests from customers assigned to you and your team."
                : "All filter validation requests."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filters.status !== "CANCELLED" && (
            <Link href="/projects?status=CANCELLED" className={buttonClass("ghost")}>
              <Ban {...iconProps} />
              View cancelled
            </Link>
          )}
          {canCreate && (
            <Link href="/fillForm" className={buttonClass("primary")}>
              <Plus {...iconProps} />
              New request
            </Link>
          )}
        </div>
      </div>

      <FiltersProvider basePath="/projects" values={Object.fromEntries(FILTER_KEYS.map((k) => [k, filters[k]]))} keep={{ sort: filters.sort, dir: filters.dir, filtered: "1" }}>
        <DataTable
          caption="Validation requests"
          toolbar={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <GlobalSearch name="q" label="Search requests" placeholder="Search request no., customer or test product" />
              <FilterActions defs={Object.values(defs)} />
            </div>
          }
          rows={rows}
          rowKey={(r) => r.id}
          rowHref={(r) => `/projects/${r.id}/request`}
          noun={["request", "requests"]}
          pagination={{ page: filters.page, pageSize: PAGE_SIZE, total, hrefFor }}
          empty={
            filtered ? (
              <EmptyState icon={SearchX} title="No requests match these filters" description="Try a different filter, or clear them." />
            ) : (
              <EmptyState
                icon={ClipboardList}
                title="No validation requests yet"
                description={canCreate ? "Start one for a customer; you can save it as a draft." : "Requests will show up here."}
                action={canCreate ? <Link href="/fillForm" className={buttonClass("secondary")}>New request</Link> : undefined}
              />
            )
          }
          columns={[
            { ...filterOnly("number"), sort: sort("number"), header: "Request no.", cell: (r) => <span className="font-medium text-slate-900 tabular-nums">{r.number}</span> },
            { ...filterOnly("customer"), sort: sort("customer"), header: "Customer", cell: (r) => r.customer.name },
            { ...filterOnly("product"), sort: sort("product"), header: "Test product", cell: (r) => r.testProductName ?? <span className="text-slate-400">Not set</span> },
            {
              ...filterOnly("filterType"),
              header: "Filter type",
              cell: (r) => (r.filterType && r.filterType in FILTER_TYPE_LABELS ? FILTER_TYPE_LABELS[r.filterType as FilterType] : <span className="text-slate-400">Not set</span>),
            },
            { ...filterOnly("status"), header: "Status", cell: (r) => (r.requestForm ? <RequestStatusBadge status={r.requestForm.status} /> : "—") },
            { ...filterOnly("stage"), header: "Stage", cell: (r) => <Badge dot={false}><Flag {...iconProps} />{STAGE_LABELS[r.stage]}</Badge> },
            { key: "created", sort: sort("created"), header: "Created", cell: (r) => dateCell(r.createdAt) },
            { key: "updated", sort: sort("updated"), header: "Last updated", cell: (r) => dateCell(r.updatedAt) },
            { key: "actions", header: "Actions", cell: (row) => <RequestRowActions row={row} canEdit={can(user, "requestForm", "edit")} /> },
          ]}
        />
      </FiltersProvider>
    </div>
  );
}

type RequestRow = Awaited<ReturnType<typeof listProjects>>["rows"][number];

function RequestRowActions({ row, canEdit }: { row: RequestRow; canEdit: boolean }) {
  const form = row.requestForm;
  const latest = form?.revisions[0];
  if (!form || !latest) return null;
  const editable = canEdit && row.stage !== "LOCKED" && form.status !== "CANCELLED";
  const base = `/projects/${row.id}/request`;
  const revision = form.currentRevision?.revisionNo ?? latest.revisionNo;
  return (
    <RowMenu label={`Actions for ${row.number}`}>
      <Link href={base} className={menuItem}><Eye {...iconProps} /> View request</Link>
      {editable && !latest.submittedAt && <Link href={`/fillForm/${row.id}`} className={menuItem}><Pencil {...iconProps} /> Continue draft</Link>}
      {editable && latest.submittedAt && form.currentRevision && ["SIGNED", "AWAITING_SIGNATURES"].includes(form.status) && (
        <ReviseButton projectId={row.id} nextRevision={revisionLabel(latest.revisionNo + 1)} triggerClass={menuItem} />
      )}
      <Link href={`${base}/revisions`} className={menuItem}><History {...iconProps} /> View revision history</Link>
      <Link href={`${base}/print?rev=${revision}`} className={menuItem}><Printer {...iconProps} /> Print</Link>
      <a href={`/api/projects/${row.id}/request/pdf?rev=${revision}`} className={menuItem}><Download {...iconProps} /> Download PDF</a>
      {editable && !isPastCancelling(form, latest) && <CancelRequestButton projectId={row.id} number={row.number} triggerClass={menuItemDanger} />}
    </RowMenu>
  );
}

function query(f: ProjectFilters, change: Partial<Pick<ProjectFilters, "sort" | "dir" | "page">>) {
  const next = { ...f, page: 1, ...change };
  // Marks the URL as chosen by the user, so "all statuses" doesn't fall back to the default (parseFilters).
  const p = new URLSearchParams({ filtered: "1" });
  for (const k of [...FILTER_KEYS, "sort", "dir"] as const) if (next[k]) p.set(k, String(next[k]));
  if (next.page > 1) p.set("page", String(next.page));
  return p.toString();
}

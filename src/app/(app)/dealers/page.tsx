import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { Building2, Plus, SearchX } from "lucide-react";
import { Badge } from "@/src/components/ui/Badge";
import { buttonClass } from "@/src/components/ui/Button";
import { DataTable } from "@/src/components/ui/DataTable";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { FilterActions, FilterCell, FiltersProvider, GlobalSearch, type FilterDef } from "@/src/components/ui/TableFilters";
import { iconProps, pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { can, canSeeMoney } from "@/src/lib/permissions";
import { PageLoading } from "@/src/modules/dealers/components/Loading";
import { StatusBadge } from "@/src/modules/dealers/components/DealerHeader";
import { DEALER_TYPES, PAYMENT_TERMS, STATUS_LABELS, TERMS_LABELS, TYPE_LABELS } from "@/src/modules/dealers/options";
import {
  PAGE_SIZE,
  listDealers,
  listFilterStaff,
  parseFilters,
  type DealerFilters,
  type SortKey,
} from "@/src/modules/dealers/queries";

export default function Page(props: PageProps<"/dealers">) {
  return (
    <Suspense fallback={<PageLoading label="Loading dealers…" />}>
      <DealersPage searchParams={props.searchParams} />
    </Suspense>
  );
}

/** Filter fields shown as columns; `q` (global search) covers GSTIN/PAN, which aren't columns. */
const FILTER_KEYS = ["q", "code", "name", "type", "place", "staff", "terms", "status", "agreements"] as const;

async function DealersPage({ searchParams }: { searchParams: PageProps<"/dealers">["searchParams"] }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/dealers");
  if (!can(user, "dealerMaster", "view")) notFound();
  if (user.role === "DEALER") {
    if (!user.dealerId) notFound();
    redirect(`/dealers/${user.dealerId}`); // a dealer only ever sees their own record
  }

  const filters = parseFilters(await searchParams);
  const [{ rows, total }, staff] = await Promise.all([listDealers(user, filters), listFilterStaff(user)]);
  const canCreate = can(user, "dealerMaster", "create");
  const money = canSeeMoney(user.role);
  const agreements = can(user, "agreement", "view"); // never the QC Head
  const filtered = FILTER_KEYS.some((k) => filters[k] !== "");
  const hrefFor = (page: number) => `/dealers?${query(filters, { page })}`;
  // A page past the end (old link, fewer results) goes to the last page instead of a misleading empty state.
  if (rows.length === 0 && total > 0) redirect(hrefFor(Math.ceil(total / PAGE_SIZE)));

  const defs: Record<Exclude<(typeof FILTER_KEYS)[number], "q">, FilterDef> = {
    code: { name: "code", label: "Code" },
    name: { name: "name", label: "Name" },
    type: { name: "type", label: "Type", options: DEALER_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] })) },
    place: { name: "place", label: "City or state" },
    staff: {
      name: "staff",
      label: "Assigned staff",
      options: staff.map((s) => ({ value: s.id, label: s.staffLevel ? `${s.name} (${s.staffLevel})` : s.name })),
    },
    terms: { name: "terms", label: "Payment terms", options: PAYMENT_TERMS.map((t) => ({ value: t, label: TERMS_LABELS[t] })) },
    status: { name: "status", label: "Status", options: (["ACTIVE", "INACTIVE"] as const).map((s) => ({ value: s, label: STATUS_LABELS[s] })) },
    agreements: {
      name: "agreements",
      label: "Agreements",
      options: [
        { value: "awaiting", label: "Awaiting signature" },
        { value: "changes", label: "Change requested" },
      ],
    },
  };
  // Title click cycles asc → desc → none (ui_design.md §5).
  const sort = (key: SortKey) => {
    const dir = filters.sort === key ? filters.dir : null;
    const next = dir === null ? "asc" : dir === "asc" ? "desc" : "";
    return { dir: dir || null, href: `/dealers?${query(filters, { sort: next ? key : "", dir: next })}` };
  };
  const column = (key: SortKey) => ({ key, sort: sort(key), filter: <FilterCell def={defs[key]} /> });

  return (
    <div className="px-4 py-8 sm:px-6">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className={pageTitle}>Dealers</h1>
          <p className={`mt-1 ${pageSubtitle}`}>
            {user.role === "STAFF" && user.staffLevel !== "NSM" ? "Dealers assigned to you and your team." : "All dealers."}
          </p>
        </div>
        {canCreate && (
          <Link href="/dealers/new" className={buttonClass("primary")}>
            <Plus {...iconProps} />
            New dealer
          </Link>
        )}
      </div>

      <FiltersProvider
        basePath="/dealers"
        values={Object.fromEntries(FILTER_KEYS.map((k) => [k, filters[k]]))}
        keep={{ sort: filters.sort, dir: filters.dir }}
      >
        <DataTable
          caption="Dealers"
          toolbar={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
                <GlobalSearch name="q" label="Search dealers" placeholder="Search name, code, GSTIN or PAN" />
                {/* Not a column, so its control sits by the search (dashboard links land here). */}
                {agreements && (
                  <div className="hidden w-48 md:block">
                    <FilterCell def={defs.agreements} />
                  </div>
                )}
              </div>
              <FilterActions defs={Object.values(defs).filter((d) => (money || d.name !== "terms") && (agreements || d.name !== "agreements"))} />
            </div>
          }
          rows={rows}
          rowKey={(r) => r.id}
          rowHref={(r) => `/dealers/${r.id}`}
          noun={["dealer", "dealers"]}
          pagination={{ page: filters.page, pageSize: PAGE_SIZE, total, hrefFor }}
          empty={
            filtered ? (
              <EmptyState icon={SearchX} title="No dealers match these filters" description="Try a different filter, or clear them." />
            ) : (
              <EmptyState
                icon={Building2}
                title="No dealers yet"
                description={canCreate ? "Add your first dealer to start a validation request." : "Dealers assigned to you will show up here."}
                action={canCreate ? <Link href="/dealers/new" className={buttonClass("secondary")}>New dealer</Link> : undefined}
              />
            )
          }
          columns={[
            { ...column("code"), header: "Code", cell: (r) => <span className="tabular-nums">{r.dealerCode}</span> },
            { ...column("name"), header: "Name", cell: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
            { ...column("type"), header: "Type", cell: (r) => TYPE_LABELS[r.type] },
            { ...column("place"), header: "City / State", cell: (r) => `${r.city}, ${r.state}` },
            {
              ...column("staff"),
              header: "Assigned staff",
              cell: (r) => (
                <span className="inline-flex items-center gap-2">
                  {r.assignedStaff.name}
                  {r.assignedStaff.staffLevel && <Badge dot={false}>{r.assignedStaff.staffLevel}</Badge>}
                </span>
              ),
            },
            ...(money
              ? [{
                  ...column("terms"),
                  header: "Payment terms",
                  cell: (r: (typeof rows)[number]) =>
                    r.terms?.paymentTerms === "CREDIT" ? <span className="tabular-nums">Credit · {r.terms.creditDays} days</span> : TERMS_LABELS.ADVANCE,
                }]
              : []),
            { ...column("status"), header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          ]}
        />
      </FiltersProvider>
    </div>
  );
}

/** Query string for the current view with some params changed. Changing sort or filters resets the page. */
function query(f: DealerFilters, change: Partial<Pick<DealerFilters, "sort" | "dir" | "page">>) {
  const next = { ...f, page: 1, ...change };
  const p = new URLSearchParams();
  for (const k of [...FILTER_KEYS, "sort", "dir"] as const) if (next[k]) p.set(k, String(next[k]));
  if (next.page > 1) p.set("page", String(next.page));
  return p.toString();
}

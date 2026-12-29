import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MapIcon, Pencil, Plus, SearchX, Users } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { Badge } from "@/src/components/ui/Badge";
import { buttonClass } from "@/src/components/ui/Button";
import { DataTable } from "@/src/components/ui/DataTable";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { FilterActions, FilterCell, FiltersProvider, type FilterDef } from "@/src/components/ui/TableFilters";
import { caption, iconProps, pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import type { Gender, UserStatus } from "@/src/generated/prisma/enums";
import { getCurrentUser } from "@/src/lib/auth";
import { REGION_LABELS, SALES_REGIONS } from "@/src/lib/territory";
import { can, ROLE_LABELS, STAFF_LEVEL_LABELS, type Role, type StaffLevel } from "@/src/lib/permissions";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import {
  GENDERS,
  PAGE_SIZE,
  ROLE_FILTERS,
  USER_STATUSES,
  listStaff,
  parseStaffFilters,
  type SortKey,
  type StaffFilters,
} from "@/src/modules/staff/queries";

export default function Page(props: PageProps<"/staff">) {
  return (
    <PageTransition fallback={<PageLoading label="Loading staff…" />}>
      <StaffPage searchParams={props.searchParams} />
    </PageTransition>
  );
}

const FILTER_KEYS = ["name", "email", "role", "region", "city", "state", "gender", "status", "reportsTo"] as const;

const GENDER_LABELS: Record<Gender, string> = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };
const STATUS_LABELS: Record<UserStatus, string> = { INVITED: "Invited", ACTIVE: "Active", DEACTIVATED: "Deactivated" };
const STATUS_TONES = { INVITED: "warning", ACTIVE: "success", DEACTIVATED: "neutral" } as const;

const roleText = (role: Role, level: StaffLevel | null) => (role === "STAFF" && level ? STAFF_LEVEL_LABELS[level] : ROLE_LABELS[role]);
const none = <span className="text-slate-400">—</span>;

async function StaffPage({ searchParams }: { searchParams: PageProps<"/staff">["searchParams"] }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/staff");
  if (!can(user, "staffMaster", "view")) notFound();

  const filters = parseStaffFilters(await searchParams);
  const { rows, total } = await listStaff(user, filters);
  // Admin only, whatever the matrix says (modules/staff/actions.ts saveStaff).
  const canCreate = user.role === "ADMIN";
  const canEdit = canCreate;
  const filtered = FILTER_KEYS.some((k) => filters[k] !== "");
  const hrefFor = (page: number) => `/staff?${query(filters, { page })}`;
  if (rows.length === 0 && total > 0) redirect(hrefFor(Math.ceil(total / PAGE_SIZE)));

  const defs: Record<(typeof FILTER_KEYS)[number], FilterDef> = {
    name: { name: "name", label: "Name" },
    email: { name: "email", label: "Email" },
    role: { name: "role", label: "Role", options: ROLE_FILTERS.map((r) => ({ value: r, label: r === "ADMIN" || r === "QC_HEAD" ? ROLE_LABELS[r] : STAFF_LEVEL_LABELS[r] })) },
    region: { name: "region", label: "Region", options: SALES_REGIONS.map((r) => ({ value: r, label: REGION_LABELS[r] })) },
    city: { name: "city", label: "City" },
    state: { name: "state", label: "State" },
    gender: { name: "gender", label: "Gender", options: GENDERS.map((g) => ({ value: g, label: GENDER_LABELS[g] })) },
    status: { name: "status", label: "Status", options: USER_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] })) },
    reportsTo: { name: "reportsTo", label: "Reports to" },
  };
  const sort = (key: SortKey) => {
    const dir = filters.sort === key ? filters.dir : null;
    const next = dir === null ? "asc" : dir === "asc" ? "desc" : "";
    return { dir: dir || null, href: `/staff?${query(filters, { sort: next ? key : "", dir: next })}` };
  };
  const column = (key: SortKey) => ({ key, sort: sort(key), filter: <FilterCell def={defs[key]} /> });
  const offset = (filters.page - 1) * PAGE_SIZE;
  const numbered = rows.map((r, i) => ({ ...r, sNo: offset + i + 1 }));

  return (
    <div className="px-4 py-8 sm:px-6">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className={pageTitle}>Staff</h1>
          <p className={`mt-1 ${pageSubtitle}`}>Internal users, their teams and who they report to.</p>
        </div>
        {canCreate && (
          <div className="flex gap-2">
            <Link href="/staff/regions" className={buttonClass("secondary")}>
              <MapIcon {...iconProps} />
              Regions
            </Link>
            <Link href="/staff/new" className={buttonClass("primary")}>
              <Plus {...iconProps} />
              Add staff
            </Link>
          </div>
        )}
      </div>

      <FiltersProvider
        basePath="/staff"
        values={Object.fromEntries(FILTER_KEYS.map((k) => [k, filters[k]]))}
        keep={{ sort: filters.sort, dir: filters.dir }}
      >
        <DataTable
          caption="Staff"
          toolbar={
            <div className="flex justify-end">
              <FilterActions defs={Object.values(defs)} />
            </div>
          }
          rows={numbered}
          rowKey={(r) => r.id}
          noun={["staff member", "staff members"]}
          pagination={{ page: filters.page, pageSize: PAGE_SIZE, total, hrefFor }}
          empty={
            filtered ? (
              <EmptyState icon={SearchX} title="No staff match these filters" description="Try a different filter, or clear them." />
            ) : (
              <EmptyState
                icon={Users}
                title="No staff yet"
                description={canCreate ? "Add staff to assign customers and requests." : "Your team will show up here."}
                action={canCreate ? <Link href="/staff/new" className={buttonClass("secondary")}>Add staff</Link> : undefined}
              />
            )
          }
          columns={[
            { key: "sNo", header: "S.No.", align: "right", cell: (r) => <span className="text-slate-500">{r.sNo}</span> },
            { ...column("name"), header: "Name", cell: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
            { ...column("email"), header: "Email", cell: (r) => r.email },
            { ...column("role"), header: "Role", cell: (r) => <Badge dot={false}>{roleText(r.role, r.staffLevel)}</Badge> },
            { ...column("region"), header: "Region", cell: (r) => (r.region ? REGION_LABELS[r.region] : none) },
            { ...column("city"), header: "City", cell: (r) => r.city ?? none },
            { ...column("state"), header: "State", cell: (r) => r.state ?? none },
            { ...column("gender"), header: "Gender", cell: (r) => (r.gender ? GENDER_LABELS[r.gender] : none) },
            {
              key: "team",
              header: "Team",
              cell: (r) => {
                const [first, ...rest] = r.directReports;
                if (!first) return none;
                return (
                  <span title={r.directReports.map((d) => d.name).join(", ")}>
                    {first.name}
                    {first.staffLevel && <span className="text-slate-500"> · {STAFF_LEVEL_LABELS[first.staffLevel]}</span>}
                    {rest.length > 0 && <span className={`ml-1.5 tabular-nums ${caption}`}>+{rest.length} more</span>}
                  </span>
                );
              },
            },
            { ...column("status"), header: "Status", cell: (r) => <Badge tone={STATUS_TONES[r.status]}>{STATUS_LABELS[r.status]}</Badge> },
            {
              ...column("reportsTo"),
              header: "Reports to",
              cell: (r) =>
                r.reportsTo ? (
                  <span className="flex flex-col leading-tight">
                    {r.reportsTo.name}
                    <span className={caption}>{r.reportsTo.email}</span>
                  </span>
                ) : (
                  none
                ),
            },
            {
              key: "actions",
              header: "Actions",
              align: "right",
              cell: (r) =>
                canEdit ? (
                  <Link href={`/staff/${r.id}/edit`} className={buttonClass("ghost", "px-2")} aria-label={`Edit ${r.name}`}>
                    <Pencil {...iconProps} />
                  </Link>
                ) : null,
            },
          ]}
        />
      </FiltersProvider>
    </div>
  );
}

/** Query string for the current view with some params changed. Changing sort or filters resets the page. */
function query(f: StaffFilters, change: Partial<Pick<StaffFilters, "sort" | "dir" | "page">>) {
  const next = { ...f, page: 1, ...change };
  const p = new URLSearchParams();
  for (const k of [...FILTER_KEYS, "sort", "dir"] as const) if (next[k]) p.set(k, String(next[k]));
  if (next.page > 1) p.set("page", String(next.page));
  return p.toString();
}

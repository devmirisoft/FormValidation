import { cache } from "react";
import type { Prisma, ProjectStage, RequestStatus } from "@/src/generated/prisma/client";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { can } from "@/src/lib/permissions";
import { customerScopeWhere, type ScopeUser } from "@/src/lib/scope";
import { DESIGNATION_LABELS } from "@/src/modules/customers/options";
import { FILTER_TYPES, MEMBRANE_TYPES, PROJECT_STAGES, REQUEST_STATUSES, type FilterType } from "./options";
import type { CustomerSnapshot } from "./schema";

/** Projects `user` may see: those of customers in their scope. Every project read goes through this. */
export async function projectScopeWhere(user: ScopeUser): Promise<Prisma.ProjectWhereInput> {
  return { customer: await customerScopeWhere(user) };
}

export const customerSelect = {
  id: true,
  customerCode: true,
  name: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  state: true,
  country: true,
  postalCode: true,
  status: true,
  assignedStaffId: true,
  assignedStaff: { select: { name: true, staffLevel: true } },
} satisfies Prisma.CustomerSelect;

const projectInclude = {
  customer: { select: customerSelect },
  requestForm: {
    include: {
      revisions: {
        orderBy: { revisionNo: "asc" },
        include: {
          createdBy: { select: { name: true, role: true } },
          approvedBy: { select: { name: true } },
          rejectedBy: { select: { name: true } },
          signatories: { orderBy: { order: "asc" } },
        },
      },
    },
  },
} satisfies Prisma.ProjectInclude;

/** Scope-checked; null for missing AND out-of-scope ids, so callers answer 404 for both. */
export async function getProject(user: ScopeUser, id: string) {
  const project = await db.project.findFirst({ where: { AND: [await projectScopeWhere(user), { id }] }, include: projectInclude });
  if (!project?.requestForm?.revisions.length) return null;
  const { requestForm, ...rest } = project;
  const revisions = requestForm.revisions;
  return {
    ...rest,
    form: requestForm,
    revisions,
    latest: revisions[revisions.length - 1],
    current: revisions.find((r) => r.id === requestForm.currentRevisionId) ?? null,
  };
}

export type ProjectDetail = NonNullable<Awaited<ReturnType<typeof getProject>>>;
export type RevisionDetail = ProjectDetail["revisions"][number];
export type SessionUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** Session user + project for one render. cache() lets the layout and the page share one query. */
export const loadProject = cache(async (id: string) => {
  const user = await getCurrentUser();
  if (!user || !can(user, "requestForm", "view")) return null;
  const project = await getProject(user, id);
  return project ? { user, project } : null;
});

export function formatAddress(c: Pick<ProjectDetail["customer"], "addressLine1" | "addressLine2" | "city" | "state" | "postalCode" | "country">) {
  return [c.addressLine1, c.addressLine2, c.city, `${c.state} ${c.postalCode}`.trim(), c.country].filter(Boolean).join(", ");
}

export function toSnapshot(c: ProjectDetail["customer"]): CustomerSnapshot {
  return {
    id: c.id,
    code: c.customerCode,
    name: c.name,
    address: formatAddress(c),
    salesRep: { name: c.assignedStaff.name, level: c.assignedStaff.staffLevel },
  };
}

export type CustomerOption = CustomerSnapshot & {
  contacts: { id: string; name: string; designation: string; email: string }[];
};

/**
 * Active customers `user` may choose (plus `include`, e.g. the request's current customer even if inactive),
 * with active contacts for the signatory picker. `only` limits it to that one customer.
 */
export async function listCustomerOptions(user: ScopeUser, opts: { include?: string; only?: string } = {}): Promise<CustomerOption[]> {
  const which: Prisma.CustomerWhereInput = opts.only
    ? { id: opts.only }
    : { OR: [{ status: "ACTIVE" }, ...(opts.include ? [{ id: opts.include }] : [])] };
  const rows = await db.customer.findMany({
    where: { AND: [await customerScopeWhere(user), which] },
    orderBy: { name: "asc" },
    select: {
      ...customerSelect,
      contacts: { where: { isActive: true }, orderBy: { priority: "asc" }, select: { id: true, name: true, designation: true, designationOther: true, email: true } },
    },
  });
  // ponytail: loads every in-scope customer with contacts; switch to a search-as-you-type picker past a few hundred.
  return rows.map((c) => ({
    ...toSnapshot(c),
    contacts: c.contacts.map((k) => ({
      id: k.id,
      name: k.name,
      designation: k.designation === "OTHER" ? (k.designationOther ?? "Other") : DESIGNATION_LABELS[k.designation],
      email: k.email,
    })),
  }));
}

/** Built-in membrane types followed by ones users added. */
export async function listMembraneOptions(): Promise<string[]> {
  const custom = await db.customOption.findMany({ where: { field: "membraneType" }, orderBy: { createdAt: "asc" }, select: { value: true } });
  return [...MEMBRANE_TYPES, ...custom.map((c) => c.value)];
}

/**
 * Customer revisions are approved by the customer's assigned staff, anyone above them in the chain, or an admin.
 * For STAFF that is exactly "the customer is in my scope" (scope = me + everyone below me).
 */
export async function canApproveRevision(user: ScopeUser, customerId: string): Promise<boolean> {
  if (user.role === "ADMIN") return true;
  if (user.role !== "STAFF") return false;
  const hit = await db.customer.findFirst({ where: { AND: [await customerScopeWhere(user), { id: customerId }] }, select: { id: true } });
  return !!hit;
}

// ─── List (/projects) ────────────────────────────────────────────────────────

export const PAGE_SIZE = 25;
export const SORT_KEYS = ["number", "customer", "product", "created", "updated"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export type ProjectFilters = {
  /** Global search: request no., customer or test product. */
  q: string;
  number: string;
  customer: string;
  product: string;
  filterType: FilterType | "";
  status: RequestStatus | "";
  stage: ProjectStage | "";
  sort: SortKey | "";
  dir: "asc" | "desc" | "";
  page: number;
};

const ORDER: Record<SortKey, (dir: "asc" | "desc") => Prisma.ProjectOrderByWithRelationInput[]> = {
  number: (dir) => [{ number: dir }],
  customer: (dir) => [{ customer: { name: dir } }, { number: "desc" }],
  product: (dir) => [{ testProductName: { sort: dir, nulls: "last" } }, { number: "desc" }],
  created: (dir) => [{ createdAt: dir }],
  updated: (dir) => [{ updatedAt: dir }],
};

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | "" =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : "";
const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

export function parseFilters(sp: Record<string, string | string[] | undefined>): ProjectFilters {
  const page = Number(sp.page);
  const sort = pick(sp.sort, SORT_KEYS);
  return {
    q: str(sp.q),
    number: str(sp.number),
    customer: str(sp.customer ?? sp.customer), // accept saved filters from before the rename
    product: str(sp.product),
    filterType: pick(sp.filterType, FILTER_TYPES),
    status: pick(sp.status, REQUEST_STATUSES),
    stage: pick(sp.stage, PROJECT_STAGES),
    sort,
    dir: sort ? pick(sp.dir, ["asc", "desc"] as const) || "asc" : "",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

export async function listProjects(user: ScopeUser, f: ProjectFilters) {
  const contains = (v: string) => ({ contains: v, mode: "insensitive" as const });
  const where: Prisma.ProjectWhereInput = {
    AND: [
      await projectScopeWhere(user),
      f.q
        ? { OR: [{ number: contains(f.q) }, { customer: { name: contains(f.q) } }, { testProductName: contains(f.q) }] }
        : {},
      f.number ? { number: contains(f.number) } : {},
      f.customer ? { customer: { name: contains(f.customer) } } : {},
      f.product ? { testProductName: contains(f.product) } : {},
      f.filterType ? { filterType: f.filterType } : {},
      f.status ? { requestForm: { status: f.status } } : {},
      f.stage ? { stage: f.stage } : {},
    ],
  };
  const [total, rows] = await Promise.all([
    db.project.count({ where }),
    db.project.findMany({
      where,
      orderBy: f.sort && f.dir ? ORDER[f.sort](f.dir) : [{ number: "desc" }],
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        number: true,
        stage: true,
        testProductName: true,
        filterType: true,
        createdAt: true,
        updatedAt: true,
        customer: { select: { name: true } },
        requestForm: { select: {
          status: true,
          currentRevision: { select: { revisionNo: true } },
          revisions: { take: 1, orderBy: { revisionNo: "desc" }, select: { revisionNo: true, submittedAt: true } },
        } },
      },
    }),
  ]);
  return { rows, total };
}

/** Customer revisions waiting for `user`'s decision (same rule as canApproveRevision: admins, or staff whose scope holds the customer). */
export async function listPendingRevisions(user: ScopeUser) {
  if (user.role !== "ADMIN" && user.role !== "STAFF") return [];
  const projects = await db.project.findMany({
    where: { AND: [await projectScopeWhere(user), { requestForm: { status: "REVISION_PENDING_APPROVAL" } }] },
    orderBy: { updatedAt: "asc" },
    select: {
      id: true,
      number: true,
      customer: { select: { name: true, customerCode: true } },
      requestForm: {
        select: {
          revisions: {
            orderBy: { revisionNo: "desc" },
            take: 1,
            select: { revisionNo: true, reason: true, submittedAt: true, createdBy: { select: { name: true } } },
          },
        },
      },
    },
  });
  return projects.flatMap((p) => {
    const rev = p.requestForm?.revisions[0];
    return rev?.submittedAt ? [{ ...p, rev: { ...rev, submittedAt: rev.submittedAt } }] : [];
  });
}

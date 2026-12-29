import type { Prisma } from "@/src/generated/prisma/client";
import { db } from "@/src/lib/db";
import { can, canSeeMoney } from "@/src/lib/permissions";
import { customerScopeWhere, getVisibleStaffIds, type ScopeUser } from "@/src/lib/scope";
import type { CustomerFormValues } from "./components/CustomerForm";
import { CUSTOMER_TYPES, PAYMENT_TERMS } from "./options";
import { CUSTOMER_CHANGE_ENTITIES } from "./schema";

export const PAGE_SIZE = 25;

export const SORT_KEYS = ["code", "name", "type", "place", "staff", "terms", "status"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export type CustomerFilters = {
  /** Global search: name, code, GSTIN or PAN. */
  q: string;
  code: string;
  name: string;
  type: (typeof CUSTOMER_TYPES)[number] | "";
  /** City or state. */
  place: string;
  staff: string;
  terms: (typeof PAYMENT_TERMS)[number] | "";
  status: "ACTIVE" | "INACTIVE" | "";
  /** Customers with agreements awaiting signature, or with pending agreement change requests (dashboard links). */
  agreements: "awaiting" | "changes" | "";
  sort: SortKey | "";
  dir: "asc" | "desc" | "";
  page: number;
};

const ORDER: Record<SortKey, (dir: "asc" | "desc") => Prisma.CustomerOrderByWithRelationInput[]> = {
  code: (dir) => [{ customerCode: dir }],
  name: (dir) => [{ name: dir }],
  type: (dir) => [{ type: dir }, { customerCode: "asc" }],
  place: (dir) => [{ city: dir }, { state: dir }],
  staff: (dir) => [{ assignedStaff: { name: dir } }, { customerCode: "asc" }],
  terms: (dir) => [{ paymentTerms: dir }, { creditDays: dir }],
  status: (dir) => [{ status: dir }, { customerCode: "asc" }],
};

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | "" =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : "";
const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

/** Search params → filters; anything unexpected is ignored. */
export function parseFilters(sp: Record<string, string | string[] | undefined>): CustomerFilters {
  const page = Number(sp.page);
  const sort = pick(sp.sort, SORT_KEYS);
  return {
    q: str(sp.q),
    code: str(sp.code),
    name: str(sp.name),
    type: pick(sp.type, CUSTOMER_TYPES),
    place: str(sp.place),
    staff: str(sp.staff),
    terms: pick(sp.terms, PAYMENT_TERMS),
    status: pick(sp.status, ["ACTIVE", "INACTIVE"] as const),
    agreements: pick(sp.agreements, ["awaiting", "changes"] as const),
    sort,
    dir: sort ? pick(sp.dir, ["asc", "desc"] as const) || "asc" : "",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** Credit terms are money (permissions.ts canSeeMoney): `terms` is null for the QC Head, and they can't filter or sort by it. */
export async function listCustomers(user: ScopeUser, f: CustomerFilters) {
  const money = canSeeMoney(user.role);
  const contains = (v: string) => ({ contains: v, mode: "insensitive" as const });
  const where: Prisma.CustomerWhereInput = {
    AND: [
      await customerScopeWhere(user),
      f.q
        ? { OR: [{ name: contains(f.q) }, { customerCode: contains(f.q) }, { gstin: contains(f.q) }, { pan: contains(f.q) }] }
        : {},
      f.code ? { customerCode: contains(f.code) } : {},
      f.name ? { name: contains(f.name) } : {},
      f.type ? { type: f.type } : {},
      f.place ? { OR: [{ city: contains(f.place) }, { state: contains(f.place) }] } : {},
      f.staff ? { assignedStaffId: f.staff } : {},
      f.terms && money ? { paymentTerms: f.terms } : {},
      f.status ? { status: f.status } : {},
      // Ignored without agreement access (QC Head), like money filters.
      f.agreements === "awaiting" && can(user, "agreement", "view") ? { agreements: { some: { status: "AWAITING_SIGNATURES" } } } : {},
      f.agreements === "changes" && can(user, "agreement", "view") ? { agreements: { some: { changeRequests: { some: { status: "PENDING" } } } } } : {},
    ],
  };
  const [total, rows] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({
      where,
      orderBy: f.sort && f.dir && (money || f.sort !== "terms") ? ORDER[f.sort](f.dir) : [{ customerCode: "asc" }],
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        customerCode: true,
        name: true,
        type: true,
        city: true,
        state: true,
        paymentTerms: true,
        creditDays: true,
        status: true,
        assignedStaff: { select: { name: true, staffLevel: true } },
      },
    }),
  ]);
  return {
    rows: rows.map(({ paymentTerms, creditDays, ...r }) => ({ ...r, terms: money ? { paymentTerms, creditDays } : null })),
    total,
  };
}

/** Scope-checked; null for missing AND out-of-scope ids, so callers answer 404 for both. `terms` is null without money access. */
export async function getCustomer(user: ScopeUser, id: string) {
  const customer = await db.customer.findFirst({
    where: { AND: [await customerScopeWhere(user), { id }] },
    include: {
      assignedStaff: { select: { id: true, name: true, staffLevel: true } },
      createdBy: { select: { name: true } },
      contacts: {
        orderBy: [{ isActive: "desc" }, { priority: "asc" }],
        include: { portalUser: { select: { id: true, status: true } } },
      },
    },
  });
  if (!customer) return null;
  const { paymentTerms, creditLimit, creditDays, ...rest } = customer;
  return { ...rest, terms: canSeeMoney(user.role) ? { paymentTerms, creditLimit, creditDays } : null };
}

/** Audit fields that hold money: dropped from change diffs for roles without money access. */
const MONEY_FIELDS = ["paymentTerms", "creditLimit", "creditDays"];

export type CustomerDetail = NonNullable<Awaited<ReturnType<typeof getCustomer>>>;

/** Call only after getCustomer() succeeded for this id. */
export function getCustomerDocuments(customerId: string) {
  return db.customerDocument.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    include: { file: { select: { id: true, originalName: true, size: true } }, uploadedBy: { select: { name: true } } },
  });
}

/** Call only after getCustomer() succeeded for this id. Contacts, documents and changes are logged against the customer. */
export async function getCustomerActivity(customerId: string, money: boolean) {
  const logs = await db.auditLog.findMany({
    where: { entity: "Customer", entityId: customerId },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { user: { select: { name: true } } },
  });
  if (money) return logs;
  // Strip money from change diffs; an edit that only touched money isn't shown at all.
  return logs.flatMap((l) => {
    const changes = (l.meta as { changes?: object } | null)?.changes;
    if (!changes) return [l];
    const kept = Object.fromEntries(Object.entries(changes).filter(([k]) => !MONEY_FIELDS.includes(k)));
    return Object.keys(kept).length ? [{ ...l, meta: { ...(l.meta as object), changes: kept } as typeof l.meta }] : [];
  });
}

/** Active sales staff `user` may assign customers to (themselves and their team; everyone for ADMIN/NSM). Not warehouse staff. */
export async function listAssignableStaff(user: ScopeUser) {
  const ids = await getVisibleStaffIds(user);
  return db.user.findMany({
    where: { role: "STAFF", status: "ACTIVE", staffLevel: { not: "WAREHOUSE" }, ...(ids ? { id: { in: ids } } : {}) },
    orderBy: [{ staffLevel: "asc" }, { name: "asc" }],
    select: { id: true, name: true, staffLevel: true },
  });
}

/** Everything an empty CustomerForm needs, or null if `user` can't create customers. */
export async function newCustomerForm(user: ScopeUser) {
  if (!can(user, "customerMaster", "create")) return null;
  const staff = await listAssignableStaff(user);
  const initial: CustomerFormValues = {
    customerCode: "",
    name: "",
    type: "DOMESTIC",
    gstin: "",
    pan: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    country: "India",
    postalCode: "",
    paymentTerms: "CREDIT",
    creditLimit: "",
    creditDays: "",
    remarks: "",
    // Staff usually create customers for themselves.
    assignedStaffId: staff.some((s) => s.id === user.id) ? user.id : "",
    contacts: [{ key: "new-0", name: "", designation: "", designationOther: "", phone: "+91 ", email: "", isDecisionMaker: true }],
  };
  return { initial, staff, canSetCode: user.role === "ADMIN" };
}
export type NewCustomerForm = NonNullable<Awaited<ReturnType<typeof newCustomerForm>>>;

/** Staff for the list filter: everyone whose customers `user` can see, active or not. */
export async function listFilterStaff(user: ScopeUser) {
  const ids = await getVisibleStaffIds(user);
  return db.user.findMany({
    where: { role: "STAFF", ...(ids ? { id: { in: ids } } : {}) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, staffLevel: true },
  });
}

/** Pending change requests for customers in `user`'s scope. */
/** Pending customer changes, oldest first: the QC Head's own step, or everything for admins (see listPendingRevisions). */
export async function listPendingChanges(user: ScopeUser) {
  if (!can(user, "customerMaster", "approve")) return [];
  const changes = await db.pendingChange.findMany({
    where: {
      status: "PENDING",
      entity: { in: [...CUSTOMER_CHANGE_ENTITIES] },
      customer: await customerScopeWhere(user),
      ...(user.role === "ADMIN" ? {} : { qcApprovedAt: null }),
    },
    orderBy: { createdAt: "asc" },
    include: {
      customer: { select: { id: true, name: true, customerCode: true } },
      requestedBy: { select: { name: true } },
      qcApprovedBy: { select: { name: true } },
    },
  });
  const contactIds = changes.filter((c) => c.entity === "CustomerContact").map((c) => c.entityId);
  const contacts = contactIds.length
    ? await db.customerContact.findMany({ where: { id: { in: contactIds } }, select: { id: true, name: true } })
    : [];
  const contactName = new Map(contacts.map((c) => [c.id, c.name]));
  return changes.map((c) => ({ ...c, contactName: contactName.get(c.entityId) ?? null }));
}

/** The customer's own pending requests (for the "awaiting approval" note). */
export function countPendingForCustomer(customerId: string) {
  return db.pendingChange.count({ where: { customerId, status: "PENDING", entity: { in: [...CUSTOMER_CHANGE_ENTITIES] } } });
}

import type { Prisma } from "@/src/generated/prisma/client";
import { db } from "@/src/lib/db";
import { can, canSeeMoney } from "@/src/lib/permissions";
import { dealerScopeWhere, getVisibleStaffIds, type ScopeUser } from "@/src/lib/scope";
import { DEALER_TYPES, PAYMENT_TERMS } from "./options";
import { DEALER_CHANGE_ENTITIES } from "./schema";

export const PAGE_SIZE = 25;

export const SORT_KEYS = ["code", "name", "type", "place", "staff", "terms", "status"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export type DealerFilters = {
  /** Global search: name, code, GSTIN or PAN. */
  q: string;
  code: string;
  name: string;
  type: (typeof DEALER_TYPES)[number] | "";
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

const ORDER: Record<SortKey, (dir: "asc" | "desc") => Prisma.DealerOrderByWithRelationInput[]> = {
  code: (dir) => [{ dealerCode: dir }],
  name: (dir) => [{ name: dir }],
  type: (dir) => [{ type: dir }, { dealerCode: "asc" }],
  place: (dir) => [{ city: dir }, { state: dir }],
  staff: (dir) => [{ assignedStaff: { name: dir } }, { dealerCode: "asc" }],
  terms: (dir) => [{ paymentTerms: dir }, { creditDays: dir }],
  status: (dir) => [{ status: dir }, { dealerCode: "asc" }],
};

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | "" =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : "";
const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

/** Search params → filters; anything unexpected is ignored. */
export function parseFilters(sp: Record<string, string | string[] | undefined>): DealerFilters {
  const page = Number(sp.page);
  const sort = pick(sp.sort, SORT_KEYS);
  return {
    q: str(sp.q),
    code: str(sp.code),
    name: str(sp.name),
    type: pick(sp.type, DEALER_TYPES),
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
export async function listDealers(user: ScopeUser, f: DealerFilters) {
  const money = canSeeMoney(user.role);
  const contains = (v: string) => ({ contains: v, mode: "insensitive" as const });
  const where: Prisma.DealerWhereInput = {
    AND: [
      await dealerScopeWhere(user),
      f.q
        ? { OR: [{ name: contains(f.q) }, { dealerCode: contains(f.q) }, { gstin: contains(f.q) }, { pan: contains(f.q) }] }
        : {},
      f.code ? { dealerCode: contains(f.code) } : {},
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
    db.dealer.count({ where }),
    db.dealer.findMany({
      where,
      orderBy: f.sort && f.dir && (money || f.sort !== "terms") ? ORDER[f.sort](f.dir) : [{ dealerCode: "asc" }],
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        dealerCode: true,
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
export async function getDealer(user: ScopeUser, id: string) {
  const dealer = await db.dealer.findFirst({
    where: { AND: [await dealerScopeWhere(user), { id }] },
    include: {
      assignedStaff: { select: { id: true, name: true, staffLevel: true } },
      createdBy: { select: { name: true } },
      contacts: {
        orderBy: [{ isActive: "desc" }, { priority: "asc" }],
        include: { portalUser: { select: { id: true, status: true } } },
      },
    },
  });
  if (!dealer) return null;
  const { paymentTerms, creditLimit, creditDays, ...rest } = dealer;
  return { ...rest, terms: canSeeMoney(user.role) ? { paymentTerms, creditLimit, creditDays } : null };
}

/** Audit fields that hold money: dropped from change diffs for roles without money access. */
const MONEY_FIELDS = ["paymentTerms", "creditLimit", "creditDays"];

export type DealerDetail = NonNullable<Awaited<ReturnType<typeof getDealer>>>;

/** Call only after getDealer() succeeded for this id. */
export function getDealerDocuments(dealerId: string) {
  return db.dealerDocument.findMany({
    where: { dealerId },
    orderBy: { createdAt: "desc" },
    include: { file: { select: { id: true, originalName: true, size: true } }, uploadedBy: { select: { name: true } } },
  });
}

/** Call only after getDealer() succeeded for this id. Contacts, documents and changes are logged against the dealer. */
export async function getDealerActivity(dealerId: string, money: boolean) {
  const logs = await db.auditLog.findMany({
    where: { entity: "Dealer", entityId: dealerId },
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

/** Active sales staff `user` may assign dealers to (themselves and their team; everyone for ADMIN/NSM). Not warehouse staff. */
export async function listAssignableStaff(user: ScopeUser) {
  const ids = await getVisibleStaffIds(user);
  return db.user.findMany({
    where: { role: "STAFF", status: "ACTIVE", staffLevel: { not: "WAREHOUSE" }, ...(ids ? { id: { in: ids } } : {}) },
    orderBy: [{ staffLevel: "asc" }, { name: "asc" }],
    select: { id: true, name: true, staffLevel: true },
  });
}

/** Staff for the list filter: everyone whose dealers `user` can see, active or not. */
export async function listFilterStaff(user: ScopeUser) {
  const ids = await getVisibleStaffIds(user);
  return db.user.findMany({
    where: { role: "STAFF", ...(ids ? { id: { in: ids } } : {}) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, staffLevel: true },
  });
}

/** Pending change requests for dealers in `user`'s scope. */
export async function listPendingChanges(user: ScopeUser) {
  const changes = await db.pendingChange.findMany({
    where: { status: "PENDING", entity: { in: [...DEALER_CHANGE_ENTITIES] }, dealer: await dealerScopeWhere(user) },
    orderBy: { createdAt: "asc" },
    include: {
      dealer: { select: { id: true, name: true, dealerCode: true } },
      requestedBy: { select: { name: true } },
    },
  });
  const contactIds = changes.filter((c) => c.entity === "DealerContact").map((c) => c.entityId);
  const contacts = contactIds.length
    ? await db.dealerContact.findMany({ where: { id: { in: contactIds } }, select: { id: true, name: true } })
    : [];
  const contactName = new Map(contacts.map((c) => [c.id, c.name]));
  return changes.map((c) => ({ ...c, contactName: contactName.get(c.entityId) ?? null }));
}

/** The dealer's own pending requests (for the "awaiting approval" note). */
export function countPendingForDealer(dealerId: string) {
  return db.pendingChange.count({ where: { dealerId, status: "PENDING", entity: { in: [...DEALER_CHANGE_ENTITIES] } } });
}

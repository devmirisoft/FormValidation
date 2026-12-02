import type { Prisma } from "../../generated/prisma/client";
import { db } from "../../lib/db";
import { getVisibleStaffIds, type ScopeUser } from "../../lib/scope";
import type { ManagerLookup } from "./schema";

/** ManagerLookup backed by the DB, for userSchema(). */
export const findManager: ManagerLookup = (id) =>
  db.user.findUnique({ where: { id }, select: { role: true, staffLevel: true } });

/**
 * Everyone below `managerId` in the reporting tree (direct and indirect reports), excluding the manager.
 * An NSM gets their whole branch; an SM gets an empty list.
 */
export async function getTeamUserIds(managerId: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE team AS (
      SELECT id FROM "User" WHERE "reportsToId" = ${managerId}
      UNION
      SELECT u.id FROM "User" u JOIN team t ON u."reportsToId" = t.id
    )
    SELECT id FROM team`;
  return rows.map((r) => r.id);
}

// ---- Staff list (/staff) ----

export const PAGE_SIZE = 25;

/** Role column: the staff level for STAFF, otherwise the role. Dealers aren't staff and never listed. */
export const ROLE_FILTERS = ["NSM", "RSM", "ASM", "SM", "ADMIN", "QC_HEAD"] as const;
export const GENDERS = ["MALE", "FEMALE", "OTHER"] as const;
export const USER_STATUSES = ["INVITED", "ACTIVE", "DEACTIVATED"] as const;
export const SORT_KEYS = ["name", "email", "role", "city", "state", "gender", "status", "reportsTo"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export type StaffFilters = {
  name: string;
  email: string;
  role: (typeof ROLE_FILTERS)[number] | "";
  city: string;
  state: string;
  gender: (typeof GENDERS)[number] | "";
  status: (typeof USER_STATUSES)[number] | "";
  reportsTo: string;
  sort: SortKey | "";
  dir: "asc" | "desc" | "";
  page: number;
};

const ORDER: Record<SortKey, (dir: "asc" | "desc") => Prisma.UserOrderByWithRelationInput[]> = {
  name: (dir) => [{ name: dir }],
  email: (dir) => [{ email: dir }],
  role: (dir) => [{ role: dir }, { staffLevel: dir }, { name: "asc" }],
  city: (dir) => [{ city: { sort: dir, nulls: "last" } }, { name: "asc" }],
  state: (dir) => [{ state: { sort: dir, nulls: "last" } }, { name: "asc" }],
  gender: (dir) => [{ gender: { sort: dir, nulls: "last" } }, { name: "asc" }],
  status: (dir) => [{ status: dir }, { name: "asc" }],
  reportsTo: (dir) => [{ reportsTo: { name: dir } }, { name: "asc" }],
};

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | "" =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : "";
const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

/** Search params → filters; anything unexpected is ignored. */
export function parseStaffFilters(sp: Record<string, string | string[] | undefined>): StaffFilters {
  const page = Number(sp.page);
  const sort = pick(sp.sort, SORT_KEYS);
  return {
    name: str(sp.name),
    email: str(sp.email),
    role: pick(sp.role, ROLE_FILTERS),
    city: str(sp.city),
    state: str(sp.state),
    gender: pick(sp.gender, GENDERS),
    status: pick(sp.status, USER_STATUSES),
    reportsTo: str(sp.reportsTo),
    sort,
    dir: sort ? pick(sp.dir, ["asc", "desc"] as const) || "asc" : "",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** Internal users `user` may see: everyone for ADMIN/NSM, otherwise themselves and their team. */
export async function listStaff(user: ScopeUser, f: StaffFilters) {
  const contains = (v: string) => ({ contains: v, mode: "insensitive" as const });
  const ids = await getVisibleStaffIds(user);
  const where: Prisma.UserWhereInput = {
    AND: [
      { role: { not: "DEALER" } },
      ids ? { id: { in: ids } } : {},
      f.name ? { name: contains(f.name) } : {},
      f.email ? { email: contains(f.email) } : {},
      f.role === "ADMIN" || f.role === "QC_HEAD" ? { role: f.role } : f.role ? { role: "STAFF", staffLevel: f.role } : {},
      f.city ? { city: contains(f.city) } : {},
      f.state ? { state: contains(f.state) } : {},
      f.gender ? { gender: f.gender } : {},
      f.status ? { status: f.status } : {},
      f.reportsTo ? { reportsTo: { name: contains(f.reportsTo) } } : {},
    ],
  };
  const [total, rows] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: f.sort && f.dir ? ORDER[f.sort](f.dir) : [{ name: "asc" }],
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        staffLevel: true,
        city: true,
        state: true,
        gender: true,
        status: true,
        reportsTo: { select: { name: true, email: true } },
        directReports: { select: { name: true, staffLevel: true }, orderBy: { name: "asc" } },
      },
    }),
  ]);
  return { rows, total };
}

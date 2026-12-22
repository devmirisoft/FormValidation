import type { Prisma, StaffLevel, UserStatus } from "../../generated/prisma/client";
import { db } from "../../lib/db";
import { getVisibleStaffIds, type ScopeUser } from "../../lib/scope";
import { SALES_REGIONS, STATE_NAMES, type SalesRegion } from "../../lib/territory";
import type { ManagerLookup } from "./schema";
import type { TerritoryLookup } from "./territory";

/** ManagerLookup backed by the DB, for userSchema(). */
export const findManager: ManagerLookup = (id) =>
  db.user.findUnique({ where: { id }, select: { role: true, staffLevel: true } });

/**
 * Everyone below `managerIds` in the reporting tree (direct and indirect reports), excluding the managers.
 * An NSM gets their whole branch; an SM gets an empty list.
 */
export async function getTeamUserIds(managerIds: string[]): Promise<string[]> {
  if (!managerIds.length) return [];
  const rows = await db.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE team AS (
      SELECT id FROM "User" WHERE "reportsToId" = ANY(${managerIds}::text[])
      UNION
      SELECT u.id FROM "User" u JOIN team t ON u."reportsToId" = t.id
    )
    SELECT id FROM team`;
  return rows.map((r) => r.id);
}

/** The RSMs a warehouse staff member is linked to. */
export async function getLinkedRsmIds(userId: string): Promise<string[]> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { linkedRsms: { select: { id: true } } } });
  return u?.linkedRsms.map((r) => r.id) ?? [];
}

// ---- Add / edit (/staff/new, /staff/[id]/edit) ----

/** One internal user for the edit form; null for customer logins and unknown ids. */
export function getStaffMember(id: string) {
  return db.user.findFirst({
    where: { id, role: { not: "CUSTOMER" } },
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      role: true,
      staffLevel: true,
      city: true,
      state: true,
      gender: true,
      status: true,
      phone: true,
      alternatePhone: true,
      emergencyPhone1: true,
      emergencyPhone2: true,
      dateOfBirth: true,
      permanentAddress: true,
      localAddress: true,
      nationality: true,
      maritalStatus: true,
      qualification: true,
      region: true,
      territoryStates: true,
      territoryCities: true,
      warehouse: true,
      linkedRsms: { select: { id: true } },
      reportsTo: { select: { id: true, staffLevel: true } },
    },
  });
}

const brief = { id: true, name: true, status: true } as const;
const except = (id?: string) => (id ? { id: { not: id } } : {});

/** TerritoryLookup backed by the DB, for resolveTerritory(). */
export const territoryLookup: TerritoryLookup = {
  nsm: (exceptId) => db.user.findFirst({ where: { staffLevel: "NSM", ...except(exceptId) }, select: brief }),
  regionRsm: (region, exceptId) => db.user.findFirst({ where: { staffLevel: "RSM", region, ...except(exceptId) }, select: brief }),
  regionStates: async (region) => (await db.regionState.findMany({ where: { region }, select: { state: true } })).map((r) => r.state),
  person: (id) => db.user.findUnique({ where: { id }, select: { ...brief, role: true, staffLevel: true, region: true, territoryStates: true } }),
};

/**
 * When a missing level is filled, the people who skipped it move under the new manager ("and so on"):
 * - NSM: sales staff reporting to an admin.
 * - RSM: the region's ASMs and SMs reporting to the NSM or an admin.
 * - ASM: the region's SMs without an ASM whose states are all among the ASM's.
 * Call after saving `p`. Returns how many moved. `tx` lets a check roll it back.
 */
export async function attachSkippedReports(
  p: { id: string; status: UserStatus; staffLevel: StaffLevel | null; region: SalesRegion | null; territoryStates: string[] },
  tx: Prisma.TransactionClient = db,
): Promise<number> {
  if (p.status === "DEACTIVATED") return 0;
  const reportsAbove = (levels: StaffLevel[]): Prisma.UserWhereInput => ({ reportsTo: { OR: [{ role: "ADMIN" }, { staffLevel: { in: levels } }] } });
  const move = async (where: Prisma.UserWhereInput) => (await tx.user.updateMany({ where, data: { reportsToId: p.id } })).count;

  if (p.staffLevel === "NSM") return move({ staffLevel: { in: ["RSM", "ASM", "SM"] }, ...reportsAbove([]) });
  if (!p.region) return 0;
  if (p.staffLevel === "RSM") return move({ region: p.region, staffLevel: { in: ["ASM", "SM"] }, ...reportsAbove(["NSM"]) });
  if (p.staffLevel === "ASM") {
    const sms = await tx.user.findMany({
      where: { region: p.region, staffLevel: "SM", ...reportsAbove(["NSM", "RSM"]) },
      select: { id: true, territoryStates: true },
    });
    const covered = sms.filter((s) => s.territoryStates.length && s.territoryStates.every((st) => p.territoryStates.includes(st)));
    return covered.length ? move({ id: { in: covered.map((s) => s.id) } }) : 0;
  }
  return 0;
}

type Brief = { id: string; name: string; deactivated: boolean };
/** What the staff form shows before saving: managers to pick (admins, ASMs) and each region's states and RSM. */
export type StaffFormContext = {
  /** Admins who aren't deactivated: the QC Head and the NSM report to one. */
  admins: { id: string; name: string }[];
  nsm: Brief | null;
  regions: Record<SalesRegion, { states: string[]; rsm: Brief | null }>;
  /** ASMs who aren't deactivated: an SM reports to one. */
  asms: { id: string; name: string; region: SalesRegion | null; territoryStates: string[] }[];
};

export async function loadStaffFormContext(): Promise<StaffFormContext> {
  const [mapped, people] = await Promise.all([
    db.regionState.findMany({ orderBy: { state: "asc" } }),
    db.user.findMany({
      where: { OR: [{ role: "ADMIN" }, { staffLevel: { in: ["NSM", "RSM", "ASM"] } }] },
      orderBy: { name: "asc" },
      select: { ...brief, role: true, staffLevel: true, region: true, territoryStates: true },
    }),
  ]);
  const toBrief = (p: (typeof people)[number]): Brief => ({ id: p.id, name: p.name, deactivated: p.status === "DEACTIVATED" });
  const rsmOf = (r: SalesRegion) => people.find((p) => p.staffLevel === "RSM" && p.region === r);
  const nsm = people.find((p) => p.staffLevel === "NSM");
  return {
    admins: people.filter((p) => p.role === "ADMIN" && p.status !== "DEACTIVATED").map(({ id, name }) => ({ id, name })),
    nsm: nsm ? toBrief(nsm) : null,
    regions: Object.fromEntries(
      SALES_REGIONS.map((r) => {
        const rsm = rsmOf(r);
        return [r, { states: mapped.filter((m) => m.region === r).map((m) => m.state), rsm: rsm ? toBrief(rsm) : null }];
      }),
    ) as StaffFormContext["regions"],
    asms: people
      .filter((p) => p.staffLevel === "ASM" && p.status !== "DEACTIVATED")
      .map(({ id, name, region, territoryStates }) => ({ id, name, region, territoryStates })),
  };
}

/** Every state and union territory → its region, "" if none yet (/staff/regions). */
export async function getRegionMap(): Promise<Record<string, SalesRegion | "">> {
  const mapped = new Map((await db.regionState.findMany()).map((r) => [r.state, r.region]));
  return Object.fromEntries(STATE_NAMES.map((s) => [s, mapped.get(s) ?? ""]));
}

// ---- Staff list (/staff) ----

export const PAGE_SIZE = 25;

/** Role column: the staff level for STAFF, otherwise the role. Customers aren't staff and never listed. */
export const ROLE_FILTERS = ["NSM", "RSM", "ASM", "SM", "WAREHOUSE", "ADMIN", "QC_HEAD"] as const;
export const GENDERS = ["MALE", "FEMALE", "OTHER"] as const;
export const USER_STATUSES = ["INVITED", "ACTIVE", "DEACTIVATED"] as const;
export const SORT_KEYS = ["name", "email", "role", "region", "city", "state", "gender", "status", "reportsTo"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export type StaffFilters = {
  name: string;
  email: string;
  role: (typeof ROLE_FILTERS)[number] | "";
  region: SalesRegion | "";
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
  region: (dir) => [{ region: { sort: dir, nulls: "last" } }, { name: "asc" }],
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
    region: pick(sp.region, SALES_REGIONS),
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
      { role: { not: "CUSTOMER" } },
      ids ? { id: { in: ids } } : {},
      f.name ? { name: contains(f.name) } : {},
      f.email ? { email: contains(f.email) } : {},
      f.role === "ADMIN" || f.role === "QC_HEAD" ? { role: f.role } : f.role ? { role: "STAFF", staffLevel: f.role } : {},
      f.region ? { region: f.region } : {},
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
        region: true,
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

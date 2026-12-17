import { Prisma, type Role, type StaffLevel } from "../generated/prisma/client";
import { getLinkedRsmIds, getTeamUserIds } from "../modules/staff/queries";

/** The session user fields scoping needs (session.user from lib/auth.ts satisfies this). */
export type ScopeUser = { id: string; role: Role; staffLevel: StaffLevel | null; customerId: string | null };

/**
 * Staff whose customers `user` may see: themselves plus everyone below them in the reporting chain.
 * Warehouse staff: themselves plus their linked RSMs and those RSMs' teams.
 * null = no restriction (ADMIN, QC_HEAD, NSM). Empty for CUSTOMER (they are scoped by customerId).
 */
export async function getVisibleStaffIds(user: ScopeUser): Promise<string[] | null> {
  if (user.role === "ADMIN" || user.role === "QC_HEAD") return null;
  if (user.role !== "STAFF") return [];
  if (user.staffLevel === "NSM") return null;
  const roots = user.staffLevel === "WAREHOUSE" ? [user.id, ...(await getLinkedRsmIds(user.id))] : [user.id];
  return [...roots, ...(await getTeamUserIds(roots))];
}

/** Prisma filter for the customers `user` may see. Every customer read goes through this. */
export async function customerScopeWhere(user: ScopeUser): Promise<Prisma.CustomerWhereInput> {
  if (user.role === "CUSTOMER") return { id: user.customerId ?? "" }; // "" matches nothing
  const ids = await getVisibleStaffIds(user);
  return ids ? { assignedStaffId: { in: ids } } : {};
}

/**
 * customerScopeWhere for raw SQL (report aggregates), where the Customer table is aliased `d`.
 * Same rule, so keep the two in step.
 */
export async function customerScopeSql(user: ScopeUser): Promise<Prisma.Sql> {
  if (user.role === "CUSTOMER") return Prisma.sql`d.id = ${user.customerId ?? ""}`;
  const ids = await getVisibleStaffIds(user);
  return ids ? Prisma.sql`d."assignedStaffId" = ANY(${ids}::text[])` : Prisma.sql`TRUE`;
}

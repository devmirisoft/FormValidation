import { Prisma, type Role, type StaffLevel } from "../generated/prisma/client";
import { getLinkedRsmIds, getTeamUserIds } from "../modules/staff/queries";

/** The session user fields scoping needs (session.user from lib/auth.ts satisfies this). */
export type ScopeUser = { id: string; role: Role; staffLevel: StaffLevel | null; dealerId: string | null };

/**
 * Staff whose dealers `user` may see: themselves plus everyone below them in the reporting chain.
 * Warehouse staff: themselves plus their linked RSMs and those RSMs' teams.
 * null = no restriction (ADMIN, QC_HEAD, NSM). Empty for DEALER (they are scoped by dealerId).
 */
export async function getVisibleStaffIds(user: ScopeUser): Promise<string[] | null> {
  if (user.role === "ADMIN" || user.role === "QC_HEAD") return null;
  if (user.role !== "STAFF") return [];
  if (user.staffLevel === "NSM") return null;
  const roots = user.staffLevel === "WAREHOUSE" ? [user.id, ...(await getLinkedRsmIds(user.id))] : [user.id];
  return [...roots, ...(await getTeamUserIds(roots))];
}

/** Prisma filter for the dealers `user` may see. Every dealer read goes through this. */
export async function dealerScopeWhere(user: ScopeUser): Promise<Prisma.DealerWhereInput> {
  if (user.role === "DEALER") return { id: user.dealerId ?? "" }; // "" matches nothing
  const ids = await getVisibleStaffIds(user);
  return ids ? { assignedStaffId: { in: ids } } : {};
}

/**
 * dealerScopeWhere for raw SQL (report aggregates), where the Dealer table is aliased `d`.
 * Same rule, so keep the two in step.
 */
export async function dealerScopeSql(user: ScopeUser): Promise<Prisma.Sql> {
  if (user.role === "DEALER") return Prisma.sql`d.id = ${user.dealerId ?? ""}`;
  const ids = await getVisibleStaffIds(user);
  return ids ? Prisma.sql`d."assignedStaffId" = ANY(${ids}::text[])` : Prisma.sql`TRUE`;
}

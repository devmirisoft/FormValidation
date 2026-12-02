import type { Prisma, Role, StaffLevel } from "../generated/prisma/client";
import { getTeamUserIds } from "../modules/staff/queries";

/** The session user fields scoping needs (session.user from lib/auth.ts satisfies this). */
export type ScopeUser = { id: string; role: Role; staffLevel: StaffLevel | null; dealerId: string | null };

/**
 * Staff whose dealers `user` may see: themselves plus everyone below them in the reporting chain.
 * null = no restriction (ADMIN, QC_HEAD, NSM). Empty for DEALER (they are scoped by dealerId).
 */
export async function getVisibleStaffIds(user: ScopeUser): Promise<string[] | null> {
  if (user.role === "ADMIN" || user.role === "QC_HEAD") return null;
  if (user.role !== "STAFF") return [];
  if (user.staffLevel === "NSM") return null;
  return [user.id, ...(await getTeamUserIds(user.id))];
}

/** Prisma filter for the dealers `user` may see. Every dealer read goes through this. */
export async function dealerScopeWhere(user: ScopeUser): Promise<Prisma.DealerWhereInput> {
  if (user.role === "DEALER") return { id: user.dealerId ?? "" }; // "" matches nothing
  const ids = await getVisibleStaffIds(user);
  return ids ? { assignedStaffId: { in: ids } } : {};
}

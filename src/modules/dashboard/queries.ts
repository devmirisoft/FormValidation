import { can } from "@/src/lib/permissions";
import type { ScopeUser } from "@/src/lib/scope";
import { agreementChangeRequests, agreementsAwaitingSignature, agreementsToSign } from "@/src/modules/agreement/queries";
import type { ActionItem } from "./admin/types";

/**
 * Agreement items for a role's action queue. ADMIN and STAFF (their scope): awaiting signature and change
 * requests. CUSTOMER: agreements it's their turn to sign. QC Head: none (no agreement access).
 */
export async function agreementActions(user: ScopeUser): Promise<ActionItem[]> {
  if (!can(user, "agreement", "view")) return [];
  if (user.role === "CUSTOMER") {
    return [{
      key: "agreementsToSign",
      label: "Agreements to sign",
      count: await agreementsToSign(user),
      href: `/customers/${user.customerId}?tab=agreements&status=AWAITING_SIGNATURES`,
    }];
  }
  const [awaiting, changes] = await Promise.all([agreementsAwaitingSignature(user), agreementChangeRequests(user)]);
  return [
    { key: "agreementsAwaiting", label: "Agreements awaiting signature", count: awaiting, href: "/customers?agreements=awaiting" },
    { key: "agreementChanges", label: "Agreement change requests", count: changes, href: "/customers?agreements=changes" },
  ];
}

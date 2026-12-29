// Role model. Pure module (no DB), safe to import from client components.
import type { Role, StaffLevel } from "../generated/prisma/enums";

export type { Role, StaffLevel };

export const ROLES = ["ADMIN", "STAFF", "CUSTOMER", "QC_HEAD"] as const satisfies readonly Role[];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  STAFF: "Staff",
  CUSTOMER: "Customer",
  QC_HEAD: "QC Head",
};

/** "Staff · NSM", "QC Head", … for the user menu. */
export function roleLabel(role: Role, staffLevel: StaffLevel | null): string {
  return role === "STAFF" && staffLevel ? `${ROLE_LABELS.STAFF} · ${STAFF_LEVEL_LABELS[staffLevel]}` : ROLE_LABELS[role];
}

export type AppModule =
  | "dashboard"
  | "projects"
  | "customers"
  | "staff"
  | "accounts"
  | "approvals"
  | "reports"
  | "notifications";

// Which modules each role can open. Drives navigation now; route guards should use canAccess() too.
const MODULE_ACCESS: Record<AppModule, readonly Role[]> = {
  dashboard: ["ADMIN", "STAFF", "CUSTOMER", "QC_HEAD"],
  projects: ["ADMIN", "STAFF", "CUSTOMER", "QC_HEAD"],
  customers: ["ADMIN", "STAFF", "CUSTOMER", "QC_HEAD"], // = PERMISSIONS.customerMaster view
  staff: ["ADMIN"],
  accounts: ["ADMIN", "STAFF", "CUSTOMER"], // = PERMISSIONS.accounts; never the QC Head (no money)
  approvals: ["ADMIN", "QC_HEAD"], // = PERMISSIONS "approve"
  reports: ["ADMIN", "STAFF", "CUSTOMER", "QC_HEAD"],
  notifications: ["ADMIN", "STAFF", "CUSTOMER", "QC_HEAD"],
};

export const canAccess = (role: Role, module: AppModule): boolean => MODULE_ACCESS[module].includes(role);

// Mirrors Validation_Software.xlsx — change only when the sheet changes.
// "YES" = view + create + edit; "YES (No edit)" = view only. There is deliberately no "delete" action:
// nothing is ever deleted, records are deactivated instead.
export type Action = "view" | "create" | "edit" | "approve";
export type PermissionModule =
  | "dashboard"
  | "customerMaster"
  | "staffMaster"
  | "requestForm"
  | "agreement"
  | "accounts"
  | "protocol"
  | "drugReceipt"
  | "validationProcess"
  | "finalClosure"
  | "reports";

const YES = ["view", "create", "edit"] as const satisfies readonly Action[];
const VIEW = ["view"] as const satisfies readonly Action[];
const NONE = [] as const satisfies readonly Action[];

export const PERMISSIONS: Record<PermissionModule, Record<Role, readonly Action[]>> = {
  //                  ADMIN         STAFF          CUSTOMER        QC_HEAD
  dashboard:         { ADMIN: YES,  STAFF: YES,    CUSTOMER: YES,  QC_HEAD: YES },
  // approve: customer change requests and request forms take two approvals, QC Head then admin (approvalStep).
  customerMaster:    { ADMIN: [...YES, "approve"], STAFF: YES, CUSTOMER: VIEW, QC_HEAD: [...VIEW, "approve"] },
  staffMaster:       { ADMIN: YES,  STAFF: YES,    CUSTOMER: NONE, QC_HEAD: NONE },
  requestForm:       { ADMIN: [...YES, "approve"], STAFF: YES, CUSTOMER: YES, QC_HEAD: [...VIEW, "approve"] },
  // approve: admins review customer change requests. CUSTOMER "YES" = sign + request changes, never edit the text.
  agreement:         { ADMIN: [...YES, "approve"], STAFF: VIEW, CUSTOMER: YES, QC_HEAD: NONE },
  accounts:          { ADMIN: YES,  STAFF: YES,    CUSTOMER: YES,  QC_HEAD: NONE },
  protocol:          { ADMIN: VIEW, STAFF: VIEW,   CUSTOMER: YES,  QC_HEAD: YES },
  drugReceipt:       { ADMIN: VIEW, STAFF: VIEW,   CUSTOMER: VIEW, QC_HEAD: YES },
  validationProcess: { ADMIN: VIEW, STAFF: VIEW,   CUSTOMER: VIEW, QC_HEAD: YES },
  finalClosure:      { ADMIN: VIEW, STAFF: VIEW,   CUSTOMER: YES,  QC_HEAD: YES },
  reports:           { ADMIN: YES,  STAFF: YES,    CUSTOMER: YES,  QC_HEAD: YES },
};

/**
 * The QC Head never receives money data (amounts, quotations, invoices, ledger, credit terms, PO value,
 * outstanding). Queries drop it from what they return, not just the UI; only "commercially cleared" may pass.
 */
export const canSeeMoney = (role: Role): boolean => role !== "QC_HEAD";

/** Role check only. Data scope (whose records) is lib/scope.ts; server actions must check both. */
export const can = (user: { role: Role }, module: PermissionModule, action: Action): boolean =>
  PERMISSIONS[module][user.role].includes(action);

/** Whose turn it is on a pending approval: the QC Head first, then an admin. Nobody can skip or swap steps. */
export const approvalStep = (pending: { qcApprovedAt: Date | null }): "QC_HEAD" | "ADMIN" => (pending.qcApprovedAt ? "ADMIN" : "QC_HEAD");

/** The reporting chain, highest first. Each level reports to the one directly above it. */
export const STAFF_LEVELS = ["NSM", "RSM", "ASM", "SM"] as const satisfies readonly StaffLevel[];
export type ChainLevel = (typeof STAFF_LEVELS)[number];

/** Every staff level for pickers and filters: the chain, then warehouse staff, who sit outside it. */
export const ALL_STAFF_LEVELS = [...STAFF_LEVELS, "WAREHOUSE"] as const satisfies readonly StaffLevel[];

export const STAFF_LEVEL_LABELS: Record<StaffLevel, string> = {
  NSM: "NSM",
  RSM: "RSM",
  ASM: "ASM",
  SM: "SM",
  WAREHOUSE: "Warehouse",
};

/** 0 = top (NSM). */
export const staffRank = (r: ChainLevel): number => STAFF_LEVELS.indexOf(r);

/** True if `r` is `min` or higher (e.g. RSM is at least ASM). */
export const isAtLeast = (r: ChainLevel, min: ChainLevel): boolean => staffRank(r) <= staffRank(min);

/** The level a staff member reports to; null for NSM. */
export function managerLevelFor(r: ChainLevel): ChainLevel | null {
  const rank = staffRank(r);
  return rank === 0 ? null : STAFF_LEVELS[rank - 1];
}

/**
 * Who someone reports to: an admin for the QC Head and the NSM, the level directly above for other
 * staff, no one for admins, customers and warehouse staff. Admin → (QC Head, NSM → RSM → ASM → SM).
 */
export function managerFor(role: Role, level: StaffLevel | null): { role: Role; staffLevel: StaffLevel | null } | null {
  if (role === "QC_HEAD" || (role === "STAFF" && level === "NSM")) return { role: "ADMIN", staffLevel: null };
  const up = role === "STAFF" && level && level !== "WAREHOUSE" ? managerLevelFor(level) : null;
  return up ? { role: "STAFF", staffLevel: up } : null;
}

/** The level that reports to `r`; null for SM. */
export function directReportLevelFor(r: ChainLevel): ChainLevel | null {
  return STAFF_LEVELS[staffRank(r) + 1] ?? null;
}

-- Rename to the spec's names without touching data:
-- StaffRole -> StaffLevel, staffRole -> staffLevel, managerId -> reportsToId.
ALTER TYPE "StaffRole" RENAME TO "StaffLevel";
ALTER TABLE "User" RENAME COLUMN "staffRole" TO "staffLevel";
ALTER TABLE "User" RENAME COLUMN "managerId" TO "reportsToId";
ALTER INDEX "User_managerId_idx" RENAME TO "User_reportsToId_idx";
ALTER TABLE "User" RENAME CONSTRAINT "User_managerId_fkey" TO "User_reportsToId_fkey";

-- Row-level role rules, renamed to match, plus the CUSTOMER rule.
ALTER TABLE "User" DROP CONSTRAINT "User_staffRole_iff_staff";
ALTER TABLE "User" DROP CONSTRAINT "User_manager_only_for_staff_below_nsm";
ALTER TABLE "User" DROP CONSTRAINT "User_not_own_manager";

-- A staff level exists exactly when the user is STAFF.
ALTER TABLE "User" ADD CONSTRAINT "User_staffLevel_iff_staff"
  CHECK (("role" = 'STAFF') = ("staffLevel" IS NOT NULL));
-- Only staff report to someone, and NSM is the top of the hierarchy.
ALTER TABLE "User" ADD CONSTRAINT "User_reportsTo_only_staff_below_nsm"
  CHECK ("reportsToId" IS NULL OR ("role" = 'STAFF' AND "staffLevel" <> 'NSM'));
-- No one reports to themselves.
ALTER TABLE "User" ADD CONSTRAINT "User_not_own_manager"
  CHECK ("reportsToId" IS NULL OR "reportsToId" <> "id");
-- A customer company is linked exactly when the user is CUSTOMER.
ALTER TABLE "User" ADD CONSTRAINT "User_customerId_iff_customer"
  CHECK (("role" = 'CUSTOMER') = ("customerId" IS NOT NULL));

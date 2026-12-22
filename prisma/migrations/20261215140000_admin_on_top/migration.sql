-- The QC Head and the NSM report to an admin; other staff to the level above (modules/staff/territory.ts).
-- Admins and dealer logins report to no one.
ALTER TABLE "User" DROP CONSTRAINT "User_reportsTo_only_staff_below_nsm";
ALTER TABLE "User" ADD CONSTRAINT "User_reportsTo_only_staff_and_qc_head"
  CHECK ("reportsToId" IS NULL OR "role" IN ('STAFF', 'QC_HEAD'));

-- Existing NSM and QC Head: report to the first admin that isn't deactivated (no-op if there is none).
UPDATE "User"
SET "reportsToId" = (SELECT "id" FROM "User" WHERE "role" = 'ADMIN' AND "status" <> 'DEACTIVATED' ORDER BY "createdAt" LIMIT 1)
WHERE ("role" = 'QC_HEAD' OR "staffLevel" = 'NSM') AND "reportsToId" IS NULL;

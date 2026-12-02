-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('NSM', 'RSM', 'ASM', 'SM');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "managerId" TEXT,
ADD COLUMN     "staffRole" "StaffRole";

-- CreateIndex
CREATE INDEX "User_managerId_idx" ON "User"("managerId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Row-level role rules (not expressible in the Prisma schema).
-- A sub-role exists exactly when the user is STAFF.
ALTER TABLE "User" ADD CONSTRAINT "User_staffRole_iff_staff"
  CHECK (("role" = 'STAFF') = ("staffRole" IS NOT NULL));
-- Only staff have managers, and NSM is the top of the hierarchy.
ALTER TABLE "User" ADD CONSTRAINT "User_manager_only_for_staff_below_nsm"
  CHECK ("managerId" IS NULL OR ("role" = 'STAFF' AND "staffRole" <> 'NSM'));
-- No one manages themselves.
ALTER TABLE "User" ADD CONSTRAINT "User_not_own_manager"
  CHECK ("managerId" IS NULL OR "managerId" <> "id");

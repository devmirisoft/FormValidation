-- CreateEnum
CREATE TYPE "Warehouse" AS ENUM ('AHMEDABAD', 'AMBALA');

-- CreateEnum
CREATE TYPE "MaritalStatus" AS ENUM ('SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED');

-- CreateEnum
CREATE TYPE "Qualification" AS ENUM ('TWELFTH_PASS', 'BACHELORS', 'MASTERS', 'PHD');

-- AlterEnum
ALTER TYPE "StaffLevel" ADD VALUE 'WAREHOUSE';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "alternatePhone" TEXT,
ADD COLUMN     "emergencyPhone1" TEXT,
ADD COLUMN     "emergencyPhone2" TEXT,
ADD COLUMN     "localAddress" TEXT,
ADD COLUMN     "maritalStatus" "MaritalStatus",
ADD COLUMN     "nationality" TEXT,
ADD COLUMN     "permanentAddress" TEXT,
ADD COLUMN     "qualification" "Qualification",
ADD COLUMN     "warehouse" "Warehouse";

-- CreateTable
CREATE TABLE "_WarehouseRsms" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_WarehouseRsms_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_WarehouseRsms_B_index" ON "_WarehouseRsms"("B");

-- AddForeignKey
ALTER TABLE "_WarehouseRsms" ADD CONSTRAINT "_WarehouseRsms_A_fkey" FOREIGN KEY ("A") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_WarehouseRsms" ADD CONSTRAINT "_WarehouseRsms_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written. Rules: modules/staff/territory.ts. "staffLevel"::text because a new enum value
-- can't be used in the transaction that adds it.

-- A warehouse exactly for warehouse staff, and they report to no one.
ALTER TABLE "User" ADD CONSTRAINT "User_warehouse_iff_warehouse_staff"
  CHECK (("staffLevel" IS NOT NULL AND "staffLevel"::text = 'WAREHOUSE') = ("warehouse" IS NOT NULL));
ALTER TABLE "User" ADD CONSTRAINT "User_warehouse_staff_report_to_no_one"
  CHECK ("reportsToId" IS NULL OR "staffLevel" IS NULL OR "staffLevel"::text <> 'WAREHOUSE');

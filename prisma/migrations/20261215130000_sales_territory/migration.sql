-- CreateEnum
CREATE TYPE "SalesRegion" AS ENUM ('NORTH_1', 'NORTH_2', 'SOUTH_1', 'SOUTH_2', 'WEST_1', 'WEST_2', 'EAST', 'ROM', 'CENTRAL');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "dateOfBirth" DATE,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "region" "SalesRegion",
ADD COLUMN     "territoryCities" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "territoryStates" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "RegionState" (
    "state" TEXT NOT NULL,
    "region" "SalesRegion" NOT NULL,

    CONSTRAINT "RegionState_pkey" PRIMARY KEY ("state")
);

-- CreateIndex
CREATE INDEX "RegionState_region_idx" ON "RegionState"("region");

-- CreateIndex
CREATE INDEX "User_region_idx" ON "User"("region");


-- Hand-written (Prisma can't express these). Rules: modules/staff/territory.ts.

-- At most one NSM, deactivated included.
CREATE UNIQUE INDEX "User_one_nsm" ON "User" ("staffLevel") WHERE "staffLevel" = 'NSM';

-- One RSM per region. Users are never deleted, so a deactivated RSM keeps its region.
CREATE UNIQUE INDEX "User_one_rsm_per_region" ON "User" ("region") WHERE "staffLevel" = 'RSM';

-- Territory only where the level has one.
ALTER TABLE "User" ADD CONSTRAINT "User_region_only_field_staff"
  CHECK ("region" IS NULL OR "staffLevel" IN ('RSM', 'ASM', 'SM'));
ALTER TABLE "User" ADD CONSTRAINT "User_states_only_asm_sm"
  CHECK (cardinality("territoryStates") = 0 OR "staffLevel" IN ('ASM', 'SM'));
ALTER TABLE "User" ADD CONSTRAINT "User_cities_only_sm"
  CHECK (cardinality("territoryCities") = 0 OR "staffLevel" = 'SM');

-- CreateEnum
CREATE TYPE "UniversalAgreementStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'RETIRED');

-- AlterTable
ALTER TABLE "Agreement" ADD COLUMN     "universalAgreementVersionId" TEXT;

-- CreateTable
CREATE TABLE "UniversalAgreementVersion" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "UniversalAgreementStatus" NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "bodyHtml" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "publishedById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "retiredAt" TIMESTAMP(3),

    CONSTRAINT "UniversalAgreementVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UniversalAgreementVersion_version_key" ON "UniversalAgreementVersion"("version");

-- CreateIndex
CREATE INDEX "UniversalAgreementVersion_status_idx" ON "UniversalAgreementVersion"("status");

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_universalAgreementVersionId_fkey" FOREIGN KEY ("universalAgreementVersionId") REFERENCES "UniversalAgreementVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UniversalAgreementVersion" ADD CONSTRAINT "UniversalAgreementVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UniversalAgreementVersion" ADD CONSTRAINT "UniversalAgreementVersion_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One current default and one draft in progress at most.
CREATE UNIQUE INDEX "UniversalAgreementVersion_one_published" ON "UniversalAgreementVersion" ((true)) WHERE "status" = 'PUBLISHED';
CREATE UNIQUE INDEX "UniversalAgreementVersion_one_draft" ON "UniversalAgreementVersion" ((true)) WHERE "status" = 'DRAFT';

-- "No delete": universal agreement versions are retired, never deleted.
CREATE FUNCTION universal_agreement_no_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'UniversalAgreementVersion rows are never deleted: publish a new version instead';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "UniversalAgreementVersion_no_delete" BEFORE DELETE ON "UniversalAgreementVersion"
  FOR EACH ROW EXECUTE FUNCTION universal_agreement_no_delete();

-- CreateEnum
CREATE TYPE "AgreementType" AS ENUM ('NDA', 'SERVICE_AGREEMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "AgreementStatus" AS ENUM ('DRAFT', 'AWAITING_SIGNATURES', 'SIGNED', 'VOID');

-- CreateEnum
CREATE TYPE "SignatoryParty" AS ENUM ('OMSONS', 'CUSTOMER');

-- CreateEnum
CREATE TYPE "SignatureMethod" AS ENUM ('DRAWN', 'TYPED');

-- AlterTable
ALTER TABLE "DealerDocument" ADD COLUMN     "agreementId" TEXT,
ALTER COLUMN "fileId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Agreement" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "previousVersionId" TEXT,
    "dealerId" TEXT NOT NULL,
    "type" "AgreementType" NOT NULL,
    "title" TEXT NOT NULL,
    "status" "AgreementStatus" NOT NULL DEFAULT 'DRAFT',
    "bodyHtml" TEXT NOT NULL,
    "draftSignatories" JSONB NOT NULL DEFAULT '[]',
    "renderedHtml" TEXT,
    "contentHash" TEXT,
    "sentAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" TEXT,
    "voidedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Agreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgreementSignatory" (
    "id" TEXT NOT NULL,
    "agreementId" TEXT NOT NULL,
    "party" "SignatoryParty" NOT NULL,
    "order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "contactId" TEXT,
    "userId" TEXT NOT NULL,
    "method" "SignatureMethod",
    "signatureFileId" TEXT,
    "signedAt" TIMESTAMP(3),
    "signedIp" TEXT,
    "signedUserAgent" TEXT,

    CONSTRAINT "AgreementSignatory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgreementChangeRequest" (
    "id" TEXT NOT NULL,
    "agreementId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "quotedText" TEXT,
    "status" "ChangeStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "resultingAgreementId" TEXT,

    CONSTRAINT "AgreementChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Agreement_previousVersionId_key" ON "Agreement"("previousVersionId");

-- CreateIndex
CREATE INDEX "Agreement_dealerId_status_idx" ON "Agreement"("dealerId", "status");

-- CreateIndex
CREATE INDEX "Agreement_status_idx" ON "Agreement"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Agreement_number_version_key" ON "Agreement"("number", "version");

-- CreateIndex
CREATE UNIQUE INDEX "AgreementSignatory_signatureFileId_key" ON "AgreementSignatory"("signatureFileId");

-- CreateIndex
CREATE INDEX "AgreementSignatory_userId_signedAt_idx" ON "AgreementSignatory"("userId", "signedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AgreementSignatory_agreementId_order_key" ON "AgreementSignatory"("agreementId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "AgreementChangeRequest_resultingAgreementId_key" ON "AgreementChangeRequest"("resultingAgreementId");

-- CreateIndex
CREATE INDEX "AgreementChangeRequest_agreementId_status_idx" ON "AgreementChangeRequest"("agreementId", "status");

-- CreateIndex
CREATE INDEX "AgreementChangeRequest_status_idx" ON "AgreementChangeRequest"("status");

-- CreateIndex
CREATE UNIQUE INDEX "DealerDocument_agreementId_key" ON "DealerDocument"("agreementId");

-- AddForeignKey
ALTER TABLE "DealerDocument" ADD CONSTRAINT "DealerDocument_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "Agreement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_previousVersionId_fkey" FOREIGN KEY ("previousVersionId") REFERENCES "Agreement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgreementSignatory" ADD CONSTRAINT "AgreementSignatory_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "Agreement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgreementSignatory" ADD CONSTRAINT "AgreementSignatory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgreementSignatory" ADD CONSTRAINT "AgreementSignatory_signatureFileId_fkey" FOREIGN KEY ("signatureFileId") REFERENCES "UploadedFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgreementChangeRequest" ADD CONSTRAINT "AgreementChangeRequest_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "Agreement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgreementChangeRequest" ADD CONSTRAINT "AgreementChangeRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgreementChangeRequest" ADD CONSTRAINT "AgreementChangeRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgreementChangeRequest" ADD CONSTRAINT "AgreementChangeRequest_resultingAgreementId_fkey" FOREIGN KEY ("resultingAgreementId") REFERENCES "Agreement"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A dealer document is either an upload or an agreement signed in the app, never both or neither.
ALTER TABLE "DealerDocument" ADD CONSTRAINT "DealerDocument_file_or_agreement"
  CHECK (num_nonnulls("fileId", "agreementId") = 1);

-- "No delete": agreements, their signatories and change requests are never deleted.
CREATE FUNCTION agreement_no_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows are never deleted: void the agreement instead', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Agreement_no_delete" BEFORE DELETE ON "Agreement"
  FOR EACH ROW EXECUTE FUNCTION agreement_no_delete();
CREATE TRIGGER "AgreementSignatory_no_delete" BEFORE DELETE ON "AgreementSignatory"
  FOR EACH ROW EXECUTE FUNCTION agreement_no_delete();
CREATE TRIGGER "AgreementChangeRequest_no_delete" BEFORE DELETE ON "AgreementChangeRequest"
  FOR EACH ROW EXECUTE FUNCTION agreement_no_delete();

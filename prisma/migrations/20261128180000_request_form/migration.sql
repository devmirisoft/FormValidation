
-- CreateEnum
CREATE TYPE "ProjectStage" AS ENUM ('REQUEST', 'QUOTED', 'PO_RECEIVED', 'PROTOCOL_APPROVED', 'DRUG_RECEIVED', 'IN_VALIDATION', 'CLOSURE_SIGNED', 'LOCKED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'AWAITING_SIGNATURES', 'SIGNED', 'REVISION_PENDING_APPROVAL', 'CANCELLED');

-- AlterTable
ALTER TABLE "UploadedFile" ADD COLUMN     "requestFormId" TEXT;

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "stage" "ProjectStage" NOT NULL DEFAULT 'REQUEST',
    "cancelledReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "testProductName" TEXT,
    "filterType" TEXT,
    "membraneType" TEXT,
    "studies" TEXT[],

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestForm" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'DRAFT',
    "currentRevisionId" TEXT,
    "submittedAt" TIMESTAMP(3),
    "signedAt" TIMESTAMP(3),

    CONSTRAINT "RequestForm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestRevision" (
    "id" TEXT NOT NULL,
    "requestFormId" TEXT NOT NULL,
    "revisionNo" INTEGER NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "reason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedById" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectionNote" TEXT,

    CONSTRAINT "RequestRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Signatory" (
    "id" TEXT NOT NULL,
    "requestRevisionId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "contactId" TEXT,
    "otpVerifiedAt" TIMESTAMP(3),
    "signedIp" TEXT,
    "signedUserAgent" TEXT,

    CONSTRAINT "Signatory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignToken" (
    "id" TEXT NOT NULL,
    "signatoryId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Otp" (
    "id" TEXT NOT NULL,
    "signatoryId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Otp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomOption" (
    "id" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomOption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Project_number_key" ON "Project"("number");

-- CreateIndex
CREATE INDEX "Project_customerId_idx" ON "Project"("customerId");

-- CreateIndex
CREATE INDEX "Project_stage_idx" ON "Project"("stage");

-- CreateIndex
CREATE UNIQUE INDEX "RequestForm_projectId_key" ON "RequestForm"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "RequestForm_currentRevisionId_key" ON "RequestForm"("currentRevisionId");

-- CreateIndex
CREATE UNIQUE INDEX "RequestRevision_requestFormId_revisionNo_key" ON "RequestRevision"("requestFormId", "revisionNo");

-- CreateIndex
CREATE UNIQUE INDEX "Signatory_requestRevisionId_order_key" ON "Signatory"("requestRevisionId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "SignToken_tokenHash_key" ON "SignToken"("tokenHash");

-- CreateIndex
CREATE INDEX "SignToken_signatoryId_idx" ON "SignToken"("signatoryId");

-- CreateIndex
CREATE INDEX "Otp_signatoryId_createdAt_idx" ON "Otp"("signatoryId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CustomOption_field_value_key" ON "CustomOption"("field", "value");

-- CreateIndex
CREATE INDEX "UploadedFile_requestFormId_idx" ON "UploadedFile"("requestFormId");

-- AddForeignKey
ALTER TABLE "UploadedFile" ADD CONSTRAINT "UploadedFile_requestFormId_fkey" FOREIGN KEY ("requestFormId") REFERENCES "RequestForm"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestForm" ADD CONSTRAINT "RequestForm_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestForm" ADD CONSTRAINT "RequestForm_currentRevisionId_fkey" FOREIGN KEY ("currentRevisionId") REFERENCES "RequestRevision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestRevision" ADD CONSTRAINT "RequestRevision_requestFormId_fkey" FOREIGN KEY ("requestFormId") REFERENCES "RequestForm"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestRevision" ADD CONSTRAINT "RequestRevision_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestRevision" ADD CONSTRAINT "RequestRevision_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestRevision" ADD CONSTRAINT "RequestRevision_rejectedById_fkey" FOREIGN KEY ("rejectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signatory" ADD CONSTRAINT "Signatory_requestRevisionId_fkey" FOREIGN KEY ("requestRevisionId") REFERENCES "RequestRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signatory" ADD CONSTRAINT "Signatory_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CustomerContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignToken" ADD CONSTRAINT "SignToken_signatoryId_fkey" FOREIGN KEY ("signatoryId") REFERENCES "Signatory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Otp" ADD CONSTRAINT "Otp_signatoryId_fkey" FOREIGN KEY ("signatoryId") REFERENCES "Signatory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomOption" ADD CONSTRAINT "CustomOption_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Request numbers: OFV-0001, OFV-0002, … (modules/request-form/numbering.ts). nextval is race-free.
CREATE SEQUENCE "project_number_seq" START 1;

-- Revision 1 onwards must say why it was revised.
ALTER TABLE "RequestRevision" ADD CONSTRAINT "RequestRevision_reason_check"
  CHECK ("revisionNo" = 0 OR ("reason" IS NOT NULL AND length(trim("reason")) > 0));
-- A revision is approved or rejected, never both.
ALTER TABLE "RequestRevision" ADD CONSTRAINT "RequestRevision_decision_check"
  CHECK ("approvedAt" IS NULL OR "rejectedAt" IS NULL);
-- A cancelled project carries its reason.
ALTER TABLE "Project" ADD CONSTRAINT "Project_cancelled_reason_check"
  CHECK ("stage" <> 'CANCELLED' OR "cancelledReason" IS NOT NULL);

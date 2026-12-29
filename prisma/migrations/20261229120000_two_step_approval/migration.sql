-- Two-step approval: the QC Head approves first (these columns), then an admin.
-- Additive and nullable: anything already pending simply waits for the QC Head.

-- AlterTable
ALTER TABLE "PendingChange" ADD COLUMN     "qcApprovedAt" TIMESTAMP(3),
ADD COLUMN     "qcApprovedById" TEXT;

-- AlterTable
ALTER TABLE "RequestRevision" ADD COLUMN     "qcApprovedAt" TIMESTAMP(3),
ADD COLUMN     "qcApprovedById" TEXT;

-- AddForeignKey
ALTER TABLE "PendingChange" ADD CONSTRAINT "PendingChange_qcApprovedById_fkey" FOREIGN KEY ("qcApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestRevision" ADD CONSTRAINT "RequestRevision_qcApprovedById_fkey" FOREIGN KEY ("qcApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

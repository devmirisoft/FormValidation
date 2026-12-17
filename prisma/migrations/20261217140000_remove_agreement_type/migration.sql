-- Agreements no longer have a type, and signing no longer adds a customer document.
-- Customer documents are manual uploads again, so every row has a file.

-- Rows the removed "signed NDA becomes a customer document" step created have no file (development data only).
DELETE FROM "CustomerDocument" WHERE "fileId" IS NULL;

ALTER TABLE "CustomerDocument" DROP CONSTRAINT "CustomerDocument_file_or_agreement";

-- DropForeignKey
ALTER TABLE "CustomerDocument" DROP CONSTRAINT "CustomerDocument_agreementId_fkey";

-- DropIndex
DROP INDEX "CustomerDocument_agreementId_key";

-- AlterTable
ALTER TABLE "Agreement" DROP COLUMN "type";

-- AlterTable
ALTER TABLE "CustomerDocument" DROP COLUMN "agreementId",
ALTER COLUMN "fileId" SET NOT NULL;

-- DropEnum
DROP TYPE "AgreementType";

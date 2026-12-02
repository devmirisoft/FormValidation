BEGIN;

-- PostgreSQL renames retain the tables, enum values, foreign keys and sequence state in place.
ALTER TYPE "Role" RENAME VALUE 'CUSTOMER' TO 'DEALER';
ALTER TYPE "CustomerType" RENAME TO "DealerType";
ALTER TYPE "CustomerStatus" RENAME TO "DealerStatus";
ALTER TYPE "CustomerDocumentType" RENAME TO "DealerDocumentType";

ALTER TABLE "Customer" RENAME TO "Dealer";
ALTER TABLE "CustomerContact" RENAME TO "DealerContact";
ALTER TABLE "CustomerDocument" RENAME TO "DealerDocument";
ALTER TABLE "Dealer" RENAME COLUMN "customerCode" TO "dealerCode";
ALTER TABLE "DealerContact" RENAME COLUMN "customerId" TO "dealerId";
ALTER TABLE "DealerDocument" RENAME COLUMN "customerId" TO "dealerId";
ALTER TABLE "PendingChange" RENAME COLUMN "customerId" TO "dealerId";
ALTER TABLE "User" RENAME COLUMN "customerId" TO "dealerId";
ALTER TABLE "Project" RENAME COLUMN "customerId" TO "dealerId";
ALTER SEQUENCE "customer_code_seq" RENAME TO "dealer_code_seq";

ALTER TABLE "Dealer" RENAME CONSTRAINT "Customer_pkey" TO "Dealer_pkey";
ALTER TABLE "Dealer" RENAME CONSTRAINT "Customer_assignedStaffId_fkey" TO "Dealer_assignedStaffId_fkey";
ALTER TABLE "Dealer" RENAME CONSTRAINT "Customer_createdById_fkey" TO "Dealer_createdById_fkey";
ALTER TABLE "Dealer" RENAME CONSTRAINT "Customer_credit_iff_credit_terms" TO "Dealer_credit_iff_credit_terms";
ALTER TABLE "Dealer" RENAME CONSTRAINT "Customer_credit_values" TO "Dealer_credit_values";
ALTER TABLE "Dealer" RENAME CONSTRAINT "Customer_domestic_tax_ids" TO "Dealer_domestic_tax_ids";
ALTER TABLE "Dealer" RENAME CONSTRAINT "Customer_reason_only_when_inactive" TO "Dealer_reason_only_when_inactive";

ALTER TABLE "DealerContact" RENAME CONSTRAINT "CustomerContact_pkey" TO "DealerContact_pkey";
ALTER TABLE "DealerContact" RENAME CONSTRAINT "CustomerContact_customerId_fkey" TO "DealerContact_dealerId_fkey";
ALTER TABLE "DealerContact" RENAME CONSTRAINT "CustomerContact_portalUserId_fkey" TO "DealerContact_portalUserId_fkey";
ALTER TABLE "DealerContact" RENAME CONSTRAINT "CustomerContact_designation_other" TO "DealerContact_designation_other";

ALTER TABLE "DealerDocument" RENAME CONSTRAINT "CustomerDocument_pkey" TO "DealerDocument_pkey";
ALTER TABLE "DealerDocument" RENAME CONSTRAINT "CustomerDocument_customerId_fkey" TO "DealerDocument_dealerId_fkey";
ALTER TABLE "DealerDocument" RENAME CONSTRAINT "CustomerDocument_fileId_fkey" TO "DealerDocument_fileId_fkey";
ALTER TABLE "DealerDocument" RENAME CONSTRAINT "CustomerDocument_uploadedById_fkey" TO "DealerDocument_uploadedById_fkey";
ALTER TABLE "DealerDocument" RENAME CONSTRAINT "CustomerDocument_valid_after_signed" TO "DealerDocument_valid_after_signed";

ALTER TABLE "PendingChange" RENAME CONSTRAINT "PendingChange_customerId_fkey" TO "PendingChange_dealerId_fkey";
ALTER TABLE "User" RENAME CONSTRAINT "User_customerId_fkey" TO "User_dealerId_fkey";
ALTER TABLE "User" RENAME CONSTRAINT "User_customerId_iff_customer" TO "User_dealerId_iff_dealer";
ALTER TABLE "Project" RENAME CONSTRAINT "Project_customerId_fkey" TO "Project_dealerId_fkey";

ALTER INDEX "Customer_customerCode_key" RENAME TO "Dealer_dealerCode_key";
ALTER INDEX "Customer_gstin_key" RENAME TO "Dealer_gstin_key";
ALTER INDEX "Customer_assignedStaffId_idx" RENAME TO "Dealer_assignedStaffId_idx";
ALTER INDEX "Customer_status_idx" RENAME TO "Dealer_status_idx";
ALTER INDEX "CustomerContact_portalUserId_key" RENAME TO "DealerContact_portalUserId_key";
ALTER INDEX "CustomerContact_customerId_priority_key" RENAME TO "DealerContact_dealerId_priority_key";
ALTER INDEX "CustomerContact_customerId_email_key" RENAME TO "DealerContact_dealerId_email_key";
ALTER INDEX "CustomerDocument_customerId_idx" RENAME TO "DealerDocument_dealerId_idx";
ALTER INDEX "PendingChange_status_customerId_idx" RENAME TO "PendingChange_status_dealerId_idx";
ALTER INDEX "User_customerId_idx" RENAME TO "User_dealerId_idx";
ALTER INDEX "Project_customerId_idx" RENAME TO "Project_dealerId_idx";

-- Rename system discriminators without rewriting submitted revision snapshots or free-form text.
UPDATE "PendingChange"
SET "entity" = CASE "entity" WHEN 'Customer' THEN 'Dealer' ELSE 'DealerContact' END
WHERE "entity" IN ('Customer', 'CustomerContact');

UPDATE "AuditLog"
SET "entity" = replace("entity", 'Customer', 'Dealer'),
    "action" = regexp_replace("action", '^CUSTOMER_', 'DEALER_')
WHERE "entity" IN ('Customer', 'CustomerContact', 'CustomerDocument');

UPDATE "AuditLog"
SET "meta" = jsonb_set("meta", '{entity}', to_jsonb(replace("meta"->>'entity', 'Customer', 'Dealer')))
WHERE "meta"->>'entity' IN ('Customer', 'CustomerContact');

UPDATE "AuditLog" SET "meta" = ("meta" - 'customerCode') || jsonb_build_object('dealerCode', "meta"->'customerCode')
WHERE "meta" ? 'customerCode' AND jsonb_typeof("meta") = 'object';
UPDATE "AuditLog" SET "meta" = ("meta" - 'customerId') || jsonb_build_object('dealerId', "meta"->'customerId')
WHERE "meta" ? 'customerId' AND jsonb_typeof("meta") = 'object';
UPDATE "AuditLog"
SET "meta" = jsonb_set("meta", '{changes}',
  (("meta"->'changes') - 'customerCode') || jsonb_build_object('dealerCode', "meta"->'changes'->'customerCode'))
WHERE ("meta"->'changes') ? 'customerCode' AND jsonb_typeof("meta"->'changes') = 'object';

UPDATE "Notification" SET "href" = regexp_replace("href", '^/customers', '/dealers')
WHERE "href" ~ '^/customers($|[/?#])';

COMMIT;

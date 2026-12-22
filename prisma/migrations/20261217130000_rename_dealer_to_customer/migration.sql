BEGIN;

-- Rename the existing objects in place. PostgreSQL retains their rows and references.
ALTER TYPE "Role" RENAME VALUE 'DEALER' TO 'CUSTOMER';
ALTER TYPE "DealerType" RENAME TO "CustomerType";
ALTER TYPE "DealerStatus" RENAME TO "CustomerStatus";
ALTER TYPE "DealerDocumentType" RENAME TO "CustomerDocumentType";

ALTER TABLE "Dealer" RENAME TO "Customer";
ALTER TABLE "DealerContact" RENAME TO "CustomerContact";
ALTER TABLE "DealerDocument" RENAME TO "CustomerDocument";
ALTER TABLE "Customer" RENAME COLUMN "dealerCode" TO "customerCode";
ALTER TABLE "CustomerContact" RENAME COLUMN "dealerId" TO "customerId";
ALTER TABLE "CustomerDocument" RENAME COLUMN "dealerId" TO "customerId";
ALTER TABLE "PendingChange" RENAME COLUMN "dealerId" TO "customerId";
ALTER TABLE "User" RENAME COLUMN "dealerId" TO "customerId";
ALTER TABLE "Project" RENAME COLUMN "dealerId" TO "customerId";
ALTER TABLE "Quotation" RENAME COLUMN "dealerId" TO "customerId";
ALTER TABLE "ProformaInvoice" RENAME COLUMN "dealerId" TO "customerId";
ALTER TABLE "PurchaseOrder" RENAME COLUMN "dealerId" TO "customerId";
ALTER TABLE "PaymentSubmission" RENAME COLUMN "dealerId" TO "customerId";
ALTER TABLE "LedgerEntry" RENAME COLUMN "dealerId" TO "customerId";
ALTER TABLE "Agreement" RENAME COLUMN "dealerId" TO "customerId";
ALTER SEQUENCE "dealer_code_seq" RENAME TO "customer_code_seq";

ALTER TABLE "Customer" RENAME CONSTRAINT "Dealer_pkey" TO "Customer_pkey";
ALTER TABLE "Customer" RENAME CONSTRAINT "Dealer_assignedStaffId_fkey" TO "Customer_assignedStaffId_fkey";
ALTER TABLE "Customer" RENAME CONSTRAINT "Dealer_createdById_fkey" TO "Customer_createdById_fkey";
ALTER TABLE "Customer" RENAME CONSTRAINT "Dealer_credit_iff_credit_terms" TO "Customer_credit_iff_credit_terms";
ALTER TABLE "Customer" RENAME CONSTRAINT "Dealer_credit_values" TO "Customer_credit_values";
ALTER TABLE "Customer" RENAME CONSTRAINT "Dealer_domestic_tax_ids" TO "Customer_domestic_tax_ids";
ALTER TABLE "Customer" RENAME CONSTRAINT "Dealer_reason_only_when_inactive" TO "Customer_reason_only_when_inactive";

ALTER TABLE "CustomerContact" RENAME CONSTRAINT "DealerContact_pkey" TO "CustomerContact_pkey";
ALTER TABLE "CustomerContact" RENAME CONSTRAINT "DealerContact_dealerId_fkey" TO "CustomerContact_customerId_fkey";
ALTER TABLE "CustomerContact" RENAME CONSTRAINT "DealerContact_portalUserId_fkey" TO "CustomerContact_portalUserId_fkey";
ALTER TABLE "CustomerContact" RENAME CONSTRAINT "DealerContact_designation_other" TO "CustomerContact_designation_other";

ALTER TABLE "CustomerDocument" RENAME CONSTRAINT "DealerDocument_pkey" TO "CustomerDocument_pkey";
ALTER TABLE "CustomerDocument" RENAME CONSTRAINT "DealerDocument_dealerId_fkey" TO "CustomerDocument_customerId_fkey";
ALTER TABLE "CustomerDocument" RENAME CONSTRAINT "DealerDocument_fileId_fkey" TO "CustomerDocument_fileId_fkey";
ALTER TABLE "CustomerDocument" RENAME CONSTRAINT "DealerDocument_uploadedById_fkey" TO "CustomerDocument_uploadedById_fkey";
ALTER TABLE "CustomerDocument" RENAME CONSTRAINT "DealerDocument_valid_after_signed" TO "CustomerDocument_valid_after_signed";

ALTER TABLE "PendingChange" RENAME CONSTRAINT "PendingChange_dealerId_fkey" TO "PendingChange_customerId_fkey";
ALTER TABLE "User" RENAME CONSTRAINT "User_dealerId_fkey" TO "User_customerId_fkey";
ALTER TABLE "User" RENAME CONSTRAINT "User_dealerId_iff_dealer" TO "User_customerId_iff_customer";
ALTER TABLE "Project" RENAME CONSTRAINT "Project_dealerId_fkey" TO "Project_customerId_fkey";
ALTER TABLE "Quotation" RENAME CONSTRAINT "Quotation_dealerId_fkey" TO "Quotation_customerId_fkey";
ALTER TABLE "ProformaInvoice" RENAME CONSTRAINT "ProformaInvoice_dealerId_fkey" TO "ProformaInvoice_customerId_fkey";
ALTER TABLE "PurchaseOrder" RENAME CONSTRAINT "PurchaseOrder_dealerId_fkey" TO "PurchaseOrder_customerId_fkey";
ALTER TABLE "PaymentSubmission" RENAME CONSTRAINT "PaymentSubmission_dealerId_fkey" TO "PaymentSubmission_customerId_fkey";
ALTER TABLE "LedgerEntry" RENAME CONSTRAINT "LedgerEntry_dealerId_fkey" TO "LedgerEntry_customerId_fkey";
ALTER TABLE "Agreement" RENAME CONSTRAINT "Agreement_dealerId_fkey" TO "Agreement_customerId_fkey";
ALTER TABLE "CustomerDocument" RENAME CONSTRAINT "DealerDocument_agreementId_fkey" TO "CustomerDocument_agreementId_fkey";
ALTER TABLE "CustomerDocument" RENAME CONSTRAINT "DealerDocument_file_or_agreement" TO "CustomerDocument_file_or_agreement";

ALTER INDEX "Dealer_dealerCode_key" RENAME TO "Customer_customerCode_key";
ALTER INDEX "Dealer_gstin_key" RENAME TO "Customer_gstin_key";
ALTER INDEX "Dealer_assignedStaffId_idx" RENAME TO "Customer_assignedStaffId_idx";
ALTER INDEX "Dealer_status_idx" RENAME TO "Customer_status_idx";
ALTER INDEX "DealerContact_portalUserId_key" RENAME TO "CustomerContact_portalUserId_key";
ALTER INDEX "DealerContact_dealerId_priority_key" RENAME TO "CustomerContact_customerId_priority_key";
ALTER INDEX "DealerContact_dealerId_email_key" RENAME TO "CustomerContact_customerId_email_key";
ALTER INDEX "DealerDocument_dealerId_idx" RENAME TO "CustomerDocument_customerId_idx";
ALTER INDEX "PendingChange_status_dealerId_idx" RENAME TO "PendingChange_status_customerId_idx";
ALTER INDEX "User_dealerId_idx" RENAME TO "User_customerId_idx";
ALTER INDEX "Project_dealerId_idx" RENAME TO "Project_customerId_idx";
ALTER INDEX "Dealer_state_idx" RENAME TO "Customer_state_idx";
ALTER INDEX "Dealer_city_idx" RENAME TO "Customer_city_idx";
ALTER INDEX "Dealer_type_idx" RENAME TO "Customer_type_idx";
ALTER INDEX "Quotation_dealerId_status_idx" RENAME TO "Quotation_customerId_status_idx";
ALTER INDEX "ProformaInvoice_dealerId_idx" RENAME TO "ProformaInvoice_customerId_idx";
ALTER INDEX "PurchaseOrder_dealerId_status_idx" RENAME TO "PurchaseOrder_customerId_status_idx";
ALTER INDEX "PaymentSubmission_dealerId_status_idx" RENAME TO "PaymentSubmission_customerId_status_idx";
ALTER INDEX "LedgerEntry_dealerId_date_idx" RENAME TO "LedgerEntry_customerId_date_idx";
ALTER INDEX "Agreement_dealerId_status_idx" RENAME TO "Agreement_customerId_status_idx";
ALTER INDEX "DealerDocument_agreementId_key" RENAME TO "CustomerDocument_agreementId_key";

-- Update system identifiers while keeping free-form text unchanged.
UPDATE "PendingChange"
SET "entity" = replace("entity", 'Dealer', 'Customer')
WHERE "entity" IN ('Dealer', 'DealerContact');

UPDATE "AuditLog"
SET "entity" = replace("entity", 'Dealer', 'Customer'),
    "action" = regexp_replace("action", '^DEALER_', 'CUSTOMER_')
WHERE "entity" IN ('Dealer', 'DealerContact', 'DealerDocument') OR "action" ~ '^DEALER_';

UPDATE "AuditLog"
SET "meta" = jsonb_set("meta", '{entity}', to_jsonb(replace("meta"->>'entity', 'Dealer', 'Customer')))
WHERE "meta"->>'entity' IN ('Dealer', 'DealerContact', 'DealerDocument');

UPDATE "AuditLog"
SET "meta" = ("meta" - 'dealerCode') || jsonb_build_object('customerCode', "meta"->'dealerCode')
WHERE jsonb_typeof("meta") = 'object' AND "meta" ? 'dealerCode' AND NOT ("meta" ? 'customerCode');

UPDATE "AuditLog"
SET "meta" = ("meta" - 'dealerId') || jsonb_build_object('customerId', "meta"->'dealerId')
WHERE jsonb_typeof("meta") = 'object' AND "meta" ? 'dealerId' AND NOT ("meta" ? 'customerId');

UPDATE "AuditLog"
SET "meta" = jsonb_set("meta", '{changes}',
  (("meta"->'changes') - 'dealerCode') || jsonb_build_object('customerCode', "meta"->'changes'->'dealerCode'))
WHERE jsonb_typeof("meta"->'changes') = 'object'
  AND ("meta"->'changes') ? 'dealerCode' AND NOT (("meta"->'changes') ? 'customerCode');

-- Rename the request snapshot's JSON key. The snapshot values and signature records stay intact.
UPDATE "RequestRevision"
SET "data" = ("data" - 'dealer') || jsonb_build_object('customer', "data"->'dealer'),
    "schemaVersion" = 3
WHERE jsonb_typeof("data") = 'object' AND "data" ? 'dealer' AND NOT ("data" ? 'customer');

UPDATE "Notification"
SET "href" = regexp_replace("href", '^/dealers', '/customers')
WHERE "href" ~ '^/dealers($|[/?#])';

COMMIT;

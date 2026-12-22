// Universal agreement: the fields its editor offers and its inputs. Pure: safe in client components.
import { z } from "zod";
import type { UniversalAgreementStatus } from "@/src/generated/prisma/enums";
import type { MergeKey } from "./html";
import { MAX_SOURCE_CHARS } from "./schema";

type Field = { key: MergeKey; label: string };

/**
 * Create Customer form fields, grouped and labelled as the form groups them (never username/password),
 * then Omsons and agreement details. Contact fields resolve to the decision maker, else priority 1.
 */
export const UNIVERSAL_FIELD_GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: "Company details",
    fields: [
      { key: "customer.name", label: "Company name" },
      { key: "customer.code", label: "Customer code" },
      { key: "customer.type", label: "Customer type" },
    ],
  },
  {
    title: "Address",
    fields: [
      { key: "customer.addressLine1", label: "Address line 1" },
      { key: "customer.addressLine2", label: "Address line 2" },
      { key: "customer.city", label: "City" },
      { key: "customer.state", label: "State" },
      { key: "customer.country", label: "Country" },
      { key: "customer.postalCode", label: "PIN or postal code" },
    ],
  },
  { title: "Tax", fields: [{ key: "customer.gstin", label: "GSTIN" }, { key: "customer.pan", label: "PAN" }] },
  {
    title: "Business terms",
    fields: [
      { key: "customer.paymentTerms", label: "Payment terms" },
      { key: "customer.creditLimit", label: "Credit limit" },
      { key: "customer.creditDays", label: "Credit period" },
    ],
  },
  { title: "Assignment", fields: [{ key: "customer.assignedStaff.name", label: "Assigned to" }] },
  {
    title: "Contacts",
    fields: [
      { key: "customer.contact.name", label: "Contact name" },
      { key: "customer.contact.designation", label: "Contact designation" },
      { key: "customer.contact.phone", label: "Contact phone" },
      { key: "customer.contact.email", label: "Contact email" },
    ],
  },
  { title: "Remarks", fields: [{ key: "customer.remarks", label: "Remarks" }] },
  {
    title: "Omsons",
    fields: [
      { key: "company.legalName", label: "Omsons legal name" },
      { key: "company.address", label: "Omsons address" },
      { key: "company.gstin", label: "Omsons GSTIN" },
    ],
  },
  {
    title: "Agreement",
    fields: [
      { key: "agreement.number", label: "Agreement number" },
      { key: "agreement.version", label: "Agreement version" },
      { key: "agreement.date", label: "Agreement date" },
    ],
  },
];

/** The only tokens a universal agreement may use, with the label its preview shows. */
export const UNIVERSAL_FIELDS: ReadonlyMap<string, string> = new Map(
  UNIVERSAL_FIELD_GROUPS.flatMap((g) => g.fields.map((f) => [f.key, f.label] as const)),
);

export const UNIVERSAL_STATUS_LABELS: Record<UniversalAgreementStatus, string> = {
  DRAFT: "Draft",
  PUBLISHED: "Published",
  RETIRED: "Retired",
};

export const universalDraftSchema = z.object({
  versionId: z.string().min(1),
  title: z.string().trim().min(1, "Enter a title.").max(200, "Keep it under 200 characters."),
  source: z.string().max(MAX_SOURCE_CHARS, "The agreement is too long."),
});
export type UniversalDraftInput = z.input<typeof universalDraftSchema>;

/** Body of version 1: a starting point with the common fields. */
export const UNIVERSAL_STARTER = {
  title: "Service agreement",
  bodyHtml: `<h1>Service agreement</h1>
<p>This agreement is made on {{agreement.date}} between {{company.legalName}}, {{company.address}} ("Omsons"), and {{customer.name}}, {{customer.addressLine1}}, {{customer.city}}, {{customer.state}} ("the Customer").</p>
<h2>1. Purpose</h2>
<p></p>
`,
};

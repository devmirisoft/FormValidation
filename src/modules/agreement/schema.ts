// Agreement inputs and labels. Pure: safe in client components.
import { z } from "zod";
import type { AgreementStatus, AgreementType, SignatoryParty, SignatureMethod } from "@/src/generated/prisma/enums";

export const AGREEMENT_TYPES = ["NDA", "SERVICE_AGREEMENT", "OTHER"] as const satisfies readonly AgreementType[];
export const AGREEMENT_STATUSES = ["DRAFT", "AWAITING_SIGNATURES", "SIGNED", "VOID"] as const satisfies readonly AgreementStatus[];

export const TYPE_LABELS: Record<AgreementType, string> = { NDA: "NDA", SERVICE_AGREEMENT: "Service agreement", OTHER: "Other" };
export const STATUS_LABELS: Record<AgreementStatus, string> = {
  DRAFT: "Draft",
  AWAITING_SIGNATURES: "Awaiting signatures",
  SIGNED: "Signed",
  VOID: "Void",
};
export const PARTY_LABELS: Record<SignatoryParty, string> = { OMSONS: "Omsons", CUSTOMER: "Customer" };
export const METHOD_LABELS: Record<SignatureMethod, string> = { DRAWN: "Drawn", TYPED: "Typed" };

export const MAX_SOURCE_CHARS = 200_000;
export const MAX_SIGNATORIES = 10;
export const SUPERSEDED_REASON = "Superseded by change request";

const text = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters.`);

export const draftSignatorySchema = z.object({
  party: z.enum(["OMSONS", "CUSTOMER"]),
  name: text(120),
  designation: text(120),
  contactId: z.string().min(1).nullable(),
  userId: z.string().min(1).nullable(),
});
export type DraftSignatory = z.output<typeof draftSignatorySchema>;

export const draftSchema = z.object({
  agreementId: z.string().min(1),
  type: z.enum(AGREEMENT_TYPES),
  title: text(200).min(1, "Enter a title."),
  source: z.string().max(MAX_SOURCE_CHARS, "The agreement is too long. Split it into separate agreements."),
  signatories: z.array(draftSignatorySchema).max(MAX_SIGNATORIES, `Add at most ${MAX_SIGNATORIES} signatories.`),
});
export type DraftInput = z.input<typeof draftSchema>;

export const createSchema = z.object({
  customerId: z.string().min(1),
  type: z.enum(AGREEMENT_TYPES, { error: "Choose a type." }),
  title: text(200).min(1, "Enter a title."),
});

export const signSchema = z.object({
  agreementId: z.string().min(1),
  signatoryId: z.string().min(1),
  method: z.enum(["DRAWN", "TYPED"]),
  /** data:image/png;base64,… from SignaturePad. Decoded and stored as a file; never kept in the DB. */
  image: z.string().max(1_500_000),
  agreed: z.literal(true, { error: "Confirm that you have read and agree to this agreement." }),
});

export const changeRequestSchema = z.object({
  agreementId: z.string().min(1),
  comment: text(5000).min(1, "Describe the change you need."),
  quotedText: text(2000).optional().transform((v) => v || null),
});

export const reasonSchema = z.object({ id: z.string().min(1), reason: text(1000).min(1, "Enter a reason.") });

/** Body of a new agreement: a starting point with the common fields, edited before sending. */
export function starterBody(title: string): string {
  const safe = title.replace(/[<>&"]/g, "");
  return `<h1>${safe}</h1>
<p>This agreement is made on {{agreement.date}} between {{company.legalName}}, {{company.address}} ("Omsons"), and {{customer.name}}, {{customer.address}}, {{customer.city}}, {{customer.state}} ("the Customer").</p>
<h2>1. Purpose</h2>
<p></p>
`;
}

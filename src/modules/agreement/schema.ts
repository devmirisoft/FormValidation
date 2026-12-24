// Agreement inputs and labels. Pure: safe in client components.
import { z } from "zod";
import type { AgreementStatus, SignatoryParty, SignatureMethod } from "@/src/generated/prisma/enums";

export const AGREEMENT_STATUSES = ["DRAFT", "AWAITING_SIGNATURES", "SIGNED", "VOID"] as const satisfies readonly AgreementStatus[];

export const STATUS_LABELS: Record<AgreementStatus, string> = {
  DRAFT: "Draft",
  AWAITING_SIGNATURES: "Awaiting signatures",
  SIGNED: "Signed",
  VOID: "Replaced", // only ever set when a newer version takes over; there is no way to void an agreement
};
export const PARTY_LABELS: Record<SignatoryParty, string> = { OMSONS: "Omsons", CUSTOMER: "Customer" };
export const METHOD_LABELS: Record<SignatureMethod, string> = { DRAWN: "Drawn", TYPED: "Typed" };

export const MAX_SOURCE_CHARS = 200_000;
export const MAX_SIGNATORIES = 10;
export const SUPERSEDED_REASON = "Superseded by change request";

/** Where one agreement (all versions of a number) stands for the customer's dashboard. */
export type AgreementStanding = "approved" | "inProcess" | "changesRequested";
export type VersionFacts = { version: number; status: AgreementStatus; sent: boolean; pendingChanges: number; fromChangeRequest: boolean };

/**
 * Judged by the newest version, except an unsent draft counts only when it answers the customer's change request
 * (Omsons is revising); any other draft is invisible to the customer, so the newest sent version decides.
 * Null when nothing was ever sent.
 */
export function agreementStanding(versions: VersionFacts[]): AgreementStanding | null {
  const desc = [...versions].sort((a, b) => b.version - a.version);
  if (desc[0]?.status === "DRAFT" && desc[0].fromChangeRequest) return "changesRequested";
  const sent = desc.find((v) => v.sent);
  if (!sent) return null;
  if (sent.status === "SIGNED") return "approved";
  if (sent.status === "AWAITING_SIGNATURES") return sent.pendingChanges ? "changesRequested" : "inProcess";
  return "inProcess"; // replaced: Omsons is preparing the next version
}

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
  title: text(200).min(1, "Enter a title."),
  source: z.string().max(MAX_SOURCE_CHARS, "The agreement is too long. Split it into separate agreements."),
  signatories: z.array(draftSignatorySchema).max(MAX_SIGNATORIES, `Add at most ${MAX_SIGNATORIES} signatories.`),
});
export type DraftInput = z.input<typeof draftSchema>;

/** A customer's one agreement starts from the published universal text, or as a personalised one with its own title. */
export const createSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("UNIVERSAL"), customerId: z.string().min(1) }),
  z.object({ type: z.literal("PERSONALISED"), customerId: z.string().min(1), title: text(200).min(1, "Enter a title.") }),
]);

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

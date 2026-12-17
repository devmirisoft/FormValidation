import type { Prisma } from "@/src/generated/prisma/client";
import type { AgreementStatus, AgreementType } from "@/src/generated/prisma/enums";
import { db } from "@/src/lib/db";
import { can } from "@/src/lib/permissions";
import { customerScopeWhere, type ScopeUser } from "@/src/lib/scope";
import { currentTurn } from "@/src/lib/signatures";
import { DESIGNATION_LABELS, TERMS_LABELS, TYPE_LABELS as CUSTOMER_TYPE_LABELS, formatINR } from "@/src/modules/customers/options";
import { formatPrintDate, formatTime24 } from "@/src/modules/request-form/options";
import { formatDate } from "@/src/modules/dashboard/admin/types";
import { signedUrl } from "@/src/lib/storage";
import type { SignatureView } from "./components/AgreementDocument";
import { renderAgreementHtml, type MergeValues } from "./html";
import { draftSignatorySchema, type DraftSignatory } from "./schema";

/** ADMIN only: create, edit drafts, send, void, new version, approve change requests. */
export const isAgreementAdmin = (user: ScopeUser) => user.role === "ADMIN" && can(user, "agreement", "edit");

/** Customers only ever see agreements that were sent to them (never drafts). */
export const visibleTo = (user: ScopeUser): Prisma.AgreementWhereInput => (user.role === "CUSTOMER" ? { sentAt: { not: null } } : {});

/**
 * The customer if `user` may see its agreements: agreement view permission AND the customer in scope.
 * Null for no permission (QC Head), missing and out-of-scope alike, so callers answer 404 for all three.
 */
export async function getAgreementCustomer(user: ScopeUser, customerId: string) {
  if (!can(user, "agreement", "view")) return null;
  return db.customer.findFirst({
    where: { AND: [await customerScopeWhere(user), { id: customerId }] },
    select: { id: true, name: true, customerCode: true, status: true, assignedStaffId: true },
  });
}

export type AgreementListFilters = { number: string; type: AgreementType | ""; title: string; status: AgreementStatus | "" };

/** Call only after getAgreementCustomer() succeeded for this customer. */
export function listAgreements(user: ScopeUser, customerId: string, f: AgreementListFilters) {
  const contains = (v: string) => ({ contains: v, mode: "insensitive" as const });
  return db.agreement.findMany({
    where: {
      customerId,
      ...visibleTo(user),
      ...(f.number ? { number: contains(f.number) } : {}),
      ...(f.title ? { title: contains(f.title) } : {}),
      ...(f.type ? { type: f.type } : {}),
      ...(f.status ? { status: f.status } : {}),
    },
    orderBy: [{ number: "desc" }, { version: "desc" }],
    select: { id: true, number: true, version: true, type: true, title: true, status: true, sentAt: true, completedAt: true },
  });
}

/** One agreement of a customer `user` can see; null otherwise (404). */
export async function getAgreement(user: ScopeUser, customerId: string, agreementId: string) {
  const customer = await getAgreementCustomer(user, customerId);
  if (!customer) return null;
  const agreement = await db.agreement.findFirst({
    where: { id: agreementId, customerId, ...visibleTo(user) },
    include: {
      signatories: { orderBy: { order: "asc" }, include: { user: { select: { status: true } } } },
      createdBy: { select: { name: true } },
      voidedBy: { select: { name: true } },
      nextVersion: { select: { id: true, version: true } },
      _count: { select: { changeRequests: { where: { status: "PENDING" } } } },
    },
  });
  return agreement && { ...agreement, customer };
}
export type AgreementDetail = NonNullable<Awaited<ReturnType<typeof getAgreement>>>;

/** Every version sharing the number, newest first. Customers see only sent versions. */
export function getVersions(user: ScopeUser, customerId: string, number: string) {
  return db.agreement.findMany({
    where: { customerId, number, ...visibleTo(user) },
    orderBy: { version: "desc" },
    select: { id: true, version: true, status: true, createdAt: true, sentAt: true, completedAt: true, voidReason: true },
  });
}

/** Audit trail of one version (print views and draft saves left out: they're noise on a timeline). */
export function getTimeline(agreementId: string) {
  return db.auditLog.findMany({
    where: { entity: "Agreement", entityId: agreementId, action: { notIn: ["AGREEMENT_DRAFT_SAVED", "AGREEMENT_PRINT_VIEWED"] } },
    orderBy: { createdAt: "asc" },
    select: { id: true, action: true, createdAt: true, meta: true, user: { select: { name: true } } },
  });
}

/** Change requests on every version of the number, newest first. */
export function getChangeRequests(customerId: string, number: string) {
  return db.agreementChangeRequest.findMany({
    where: { agreement: { customerId, number } },
    orderBy: { createdAt: "desc" },
    include: {
      agreement: { select: { id: true, version: true, status: true } },
      requestedBy: { select: { name: true } },
      reviewedBy: { select: { name: true } },
      resultingAgreement: { select: { id: true, version: true } },
    },
  });
}

/** The decision maker among active contacts, else the first by priority. */
function primaryContact<T extends { isActive: boolean; isDecisionMaker: boolean; priority: number }>(contacts: T[]): T | null {
  const active = contacts.filter((c) => c.isActive).sort((a, b) => a.priority - b.priority);
  return active.find((c) => c.isDecisionMaker) ?? active[0] ?? null;
}

const designationOf = (c: { designation: keyof typeof DESIGNATION_LABELS; designationOther: string | null }) =>
  c.designation === "OTHER" ? (c.designationOther ?? "") : DESIGNATION_LABELS[c.designation];

/** Merge field values from Customer Master + CompanySettings. agreement.date is the send date (today for a draft). */
export async function getMergeValues(customerId: string, agreement: { number: string; version: number; sentAt: Date | null }): Promise<MergeValues> {
  const [c, company] = await Promise.all([
    db.customer.findUniqueOrThrow({
      where: { id: customerId },
      include: { contacts: true, assignedStaff: { select: { name: true } } },
    }),
    db.companySettings.findUnique({ where: { id: 1 }, select: { legalName: true, address: true, gstin: true } }),
  ]);
  const contact = primaryContact(c.contacts);
  const credit = c.paymentTerms === "CREDIT";
  return {
    "customer.name": c.name,
    "customer.code": c.customerCode,
    "customer.type": CUSTOMER_TYPE_LABELS[c.type],
    "customer.address": [c.addressLine1, c.addressLine2].filter(Boolean).join(", "),
    "customer.city": c.city,
    "customer.state": c.state,
    "customer.country": c.country,
    "customer.postalCode": c.postalCode,
    "customer.gstin": c.gstin ?? "",
    "customer.pan": c.pan ?? "",
    "customer.paymentTerms": TERMS_LABELS[c.paymentTerms],
    "customer.creditLimit": credit && c.creditLimit ? formatINR(c.creditLimit.toString()) : "",
    "customer.creditDays": credit && c.creditDays != null ? String(c.creditDays) : "",
    "customer.contact.name": contact?.name ?? "",
    "customer.contact.designation": contact ? designationOf(contact) : "",
    "customer.assignedStaff.name": c.assignedStaff.name,
    "company.legalName": company?.legalName ?? "",
    "company.address": company?.address.replace(/\s*\n\s*/g, ", ") ?? "",
    "company.gstin": company?.gstin ?? "",
    "agreement.number": agreement.number,
    "agreement.version": String(agreement.version),
    "agreement.date": formatPrintDate(agreement.sentAt ?? new Date()),
  };
}

export type CustomerSigner = { userId: string | null; contactId: string; name: string; designation: string; portalStatus: "ACTIVE" | "INVITED" | "DEACTIVATED" | null };

/** Who may be picked as a signer: active admins for Omsons; this customer's active contacts (with their portal login, if any). */
export async function getSignerOptions(customerId: string) {
  const [admins, contacts] = await Promise.all([
    db.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.customerContact.findMany({
      where: { customerId, isActive: true },
      orderBy: { priority: "asc" },
      include: { portalUser: { select: { id: true, status: true } } },
    }),
  ]);
  const customer: CustomerSigner[] = contacts.map((c) => ({
    userId: c.portalUser?.id ?? null,
    contactId: c.id,
    name: c.name,
    designation: designationOf(c),
    portalStatus: c.portalUser?.status ?? null,
  }));
  return { omsons: admins, customer, defaultContactId: primaryContact(contacts)?.id ?? null };
}

/** One customer row from the decision maker (else priority 1) and one Omsons row for the creating admin. */
export async function defaultSignatories(customerId: string, adminId: string): Promise<DraftSignatory[]> {
  const { omsons, customer, defaultContactId } = await getSignerOptions(customerId);
  const c = customer.find((x) => x.contactId === defaultContactId);
  const admin = omsons.find((a) => a.id === adminId);
  return [
    ...(c ? [{ party: "CUSTOMER" as const, name: c.name, designation: c.designation, contactId: c.contactId, userId: c.portalStatus === "ACTIVE" ? c.userId : null }] : []),
    { party: "OMSONS" as const, name: admin?.name ?? "", designation: "Authorised signatory", contactId: null, userId: admin?.id ?? null },
  ];
}

/** Signatories of a sent agreement as draft rows, for a new version. */
export const toDraftSignatories = (rows: { party: "OMSONS" | "CUSTOMER"; name: string; designation: string; contactId: string | null; userId: string }[]): DraftSignatory[] =>
  rows.map((r) => ({ party: r.party, name: r.name, designation: r.designation, contactId: r.contactId, userId: r.userId }));

/** Draft signatories from the JSON column; anything malformed is dropped rather than shown. */
export function readDraftSignatories(json: Prisma.JsonValue): DraftSignatory[] {
  return Array.isArray(json) ? json.flatMap((x) => {
    const r = draftSignatorySchema.safeParse(x);
    return r.success ? [r.data] : [];
  }) : [];
}

// ─── Dashboard counts ────────────────────────────────────────────────────────

/** Sent agreements still waiting for a signature, for customers in `user`'s scope. 0 without agreement access. */
export async function agreementsAwaitingSignature(user: ScopeUser): Promise<number> {
  if (!can(user, "agreement", "view")) return 0;
  return db.agreement.count({ where: { status: "AWAITING_SIGNATURES", customer: await customerScopeWhere(user) } });
}

/** Pending customer change requests, for customers in `user`'s scope. */
export async function agreementChangeRequests(user: ScopeUser): Promise<number> {
  if (!can(user, "agreement", "view")) return 0;
  return db.agreementChangeRequest.count({ where: { status: "PENDING", agreement: { customer: await customerScopeWhere(user) } } });
}

/** Agreements where it is this customer user's turn to sign. */
export async function agreementsToSign(user: ScopeUser): Promise<number> {
  if (user.role !== "CUSTOMER" || !can(user, "agreement", "view")) return 0;
  const open = await db.agreement.findMany({
    where: { status: "AWAITING_SIGNATURES", customerId: user.customerId ?? "", signatories: { some: { userId: user.id, signedAt: null } } },
    select: { signatories: { select: { userId: true, party: true, order: true, signedAt: true } } },
  });
  return open.filter((a) => currentTurn(a.signatories)?.userId === user.id).length;
}

const signedLabel = (d: Date) => `Signed ${formatDate(d)}, ${formatTime24(d)}`;

/**
 * Signature blocks for display: sent agreements from their signatory rows (with a short-lived image URL,
 * made only after the access check that loaded `a`), drafts from the draft list.
 */
export function signatureViews(a: AgreementDetail): SignatureView[] {
  if (a.status === "DRAFT" || !a.sentAt) {
    return readDraftSignatories(a.draftSignatories).map((s, i) => ({ key: `d${i}`, party: s.party, order: i, name: s.name, designation: s.designation }));
  }
  return a.signatories.map((s) => ({
    key: s.id,
    party: s.party,
    order: s.order,
    name: s.name,
    designation: s.designation,
    imageUrl: s.signatureFileId ? signedUrl(s.signatureFileId) : null,
    signedLabel: s.signedAt ? signedLabel(s.signedAt) : null,
  }));
}

/** The HTML to show: frozen text once sent, else the draft with fields filled in (and gaps marked). */
export async function agreementHtml(a: AgreementDetail): Promise<string> {
  if (a.renderedHtml) return a.renderedHtml;
  return renderAgreementHtml(a.bodyHtml, await getMergeValues(a.customerId, a), "preview").html;
}

/** AGR-0001: one running series (DocumentCounter "AGR"); the upsert's row lock keeps numbers unique until the transaction ends. */
export async function nextAgreementNumber(tx: Prisma.TransactionClient): Promise<string> {
  const [{ last }] = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "DocumentCounter" ("series", "fy", "last") VALUES ('AGR', 'all', 1)
    ON CONFLICT ("series", "fy") DO UPDATE SET "last" = "DocumentCounter"."last" + 1
    RETURNING "last"`;
  return `AGR-${String(Number(last)).padStart(4, "0")}`;
}

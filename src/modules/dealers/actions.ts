"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { Prisma, type Dealer, type DealerContact } from "@/src/generated/prisma/client";
import { requestContext } from "@/src/lib/audit";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { sendInviteEmail } from "@/src/lib/mailer";
import { can } from "@/src/lib/permissions";
import { dealerScopeWhere, getVisibleStaffIds } from "@/src/lib/scope";
import { newStorageKey, sniffMime, storage } from "@/src/lib/storage";
import { createToken } from "@/src/lib/tokens";
import { findManager } from "@/src/modules/staff/queries";
import { userSchema } from "@/src/modules/staff/schema";
import { nextDealerCode } from "./code";
import {
  CONTACT_CHANGE_FIELDS,
  DEALER_CHANGE_FIELDS,
  MAX_DOCUMENT_BYTES,
  changeRequestSchema,
  contactSchema,
  contactsSchema,
  dealerCreateSchema,
  dealerSchema,
  dealerUpdateSchema,
  deactivateSchema,
  documentSchema,
  isSimilarName,
  type ContactInput,
  type DealerInput,
  type FieldDiff,
} from "./schema";

export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error?: string; fieldErrors?: Record<string, string>; warnings?: string[] };

type SessionUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
type Tx = Prisma.TransactionClient;
type Ctx = { userId: string; ip: string | null; userAgent: string | null };

/** Thrown inside a transaction to roll it back and show the message. */
class ActionError extends Error {}

const NOT_FOUND = "This dealer doesn't exist or isn't assigned to your team.";
const fail = (error: string): ActionResult => ({ ok: false, error });

function fromZod(error: z.ZodError): ActionResult {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) fieldErrors[issue.path.join(".")] ??= issue.message;
  return { ok: false, error: "Check the highlighted fields and try again.", fieldErrors };
}

/** Runs fn, turning ActionError and unique-constraint failures into messages. */
async function attempt(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ActionError) return fail(e.message);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return fail("Another record already uses one of these values (GSTIN, dealer code or contact email). Change it and try again.");
    }
    throw e;
  }
}

async function session(): Promise<{ user: SessionUser; ctx: Ctx }> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in"); // the proxy normally stops this first
  return { user, ctx: { userId: user.id, ...requestContext(await headers()) } };
}

/** Every dealer-related audit row hangs off the dealer, so its Activity tab is one query. */
function audit(tx: Tx, ctx: Ctx, action: string, dealerId: string, meta: Prisma.InputJsonObject = {}) {
  return tx.auditLog.create({
    data: { userId: ctx.userId, action, entity: "Dealer", entityId: dealerId, meta, ip: ctx.ip, userAgent: ctx.userAgent },
  });
}

async function scopedDealer(user: SessionUser, id: string) {
  return db.dealer.findFirst({ where: { AND: [await dealerScopeWhere(user), { id }] } });
}

/** The dealer if `user` may edit it (role AND scope), else null. */
async function editableDealer(user: SessionUser, id: string) {
  return can(user, "dealerMaster", "edit") ? scopedDealer(user, id) : null;
}

const DEALER_FIELDS = [
  "dealerCode",
  "name",
  "type",
  "gstin",
  "pan",
  "addressLine1",
  "addressLine2",
  "city",
  "state",
  "country",
  "postalCode",
  "paymentTerms",
  "creditLimit",
  "creditDays",
  "remarks",
  "assignedStaffId",
] as const;
const CONTACT_FIELDS = ["name", "designation", "designationOther", "phone", "email", "isDecisionMaker"] as const;

const show = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

function diffFields(before: object, after: object, fields: readonly string[]): FieldDiff {
  const b = before as Record<string, unknown>;
  const a = after as Record<string, unknown>;
  const out: FieldDiff = {};
  for (const f of fields) {
    const from = show(b[f]);
    const to = show(a[f]);
    if (from !== to) out[f] = { from, to };
  }
  return out;
}

const hasChanges = (d: FieldDiff) => Object.keys(d).length > 0;

function dealerData(d: DealerInput) {
  return {
    name: d.name,
    type: d.type,
    gstin: d.gstin,
    pan: d.pan,
    addressLine1: d.addressLine1,
    addressLine2: d.addressLine2,
    city: d.city,
    state: d.state,
    country: d.country ?? "",
    postalCode: d.postalCode,
    paymentTerms: d.paymentTerms,
    creditLimit: d.creditLimit,
    creditDays: d.creditDays,
    remarks: d.remarks,
    assignedStaffId: d.assignedStaffId,
  };
}

/** A stored dealer in schema-input form, for merging requested changes. */
const dealerAsInput = (c: Dealer) => ({ ...c, creditLimit: c.creditLimit?.toString() ?? null });

const contactAsInput = (c: DealerContact): ContactInput => ({
  id: c.id,
  name: c.name,
  designation: c.designation,
  designationOther: c.designationOther,
  phone: c.phone,
  email: c.email,
  isDecisionMaker: c.isDecisionMaker,
});

/** Error message if `staffId` isn't an active staff member inside `user`'s own scope. */
async function assigneeError(user: SessionUser, staffId: string): Promise<string | null> {
  const ids = await getVisibleStaffIds(user);
  const ok = await db.user.findFirst({
    where: { AND: [{ id: staffId, role: "STAFF", status: "ACTIVE", staffLevel: { not: "WAREHOUSE" } }, ids ? { id: { in: ids } } : {}] },
    select: { id: true },
  });
  return ok ? null : "Choose an active staff member from your team.";
}

// ponytail: scans every dealer name per save; fine to a few thousand rows, then use pg_trgm.
async function similarNameWarnings(user: SessionUser, name: string, excludeId?: string): Promise<string[]> {
  const all = await db.dealer.findMany({
    where: excludeId ? { id: { not: excludeId } } : {},
    select: { id: true, name: true, dealerCode: true },
  });
  const hits = all.filter((c) => isSimilarName(c.name, name));
  if (!hits.length) return [];
  const visible = new Set(
    (
      await db.dealer.findMany({
        where: { AND: [await dealerScopeWhere(user), { id: { in: hits.map((h) => h.id) } }] },
        select: { id: true },
      })
    ).map((c) => c.id),
  );
  const messages = hits.map((h) =>
    visible.has(h.id)
      ? `${h.name} (${h.dealerCode}) has a very similar name.`
      : "A dealer outside your team has a very similar name.",
  );
  return [...new Set(messages)].slice(0, 3);
}

async function revokeUser(tx: Tx, ctx: Ctx, dealerId: string, userId: string, contactName: string) {
  // sessionVersion++ ends their session at the next re-check (within a minute, lib/auth.ts).
  await tx.user.update({ where: { id: userId }, data: { status: "DEACTIVATED", sessionVersion: { increment: 1 } } });
  await audit(tx, ctx, "PORTAL_ACCESS_REVOKED", dealerId, { userId, contactName });
}

/**
 * Makes the dealer's active contacts exactly `desired`, in that priority order. Contacts left out are
 * deactivated (never deleted) and lose portal access; a new row with an inactive contact's email
 * reactivates that contact. Every add, edit, reorder and deactivation goes through here.
 */
async function syncContacts(tx: Tx, ctx: Ctx, dealerId: string, desired: ContactInput[]) {
  const existing = await tx.dealerContact.findMany({
    where: { dealerId },
    orderBy: { priority: "asc" },
    include: { portalUser: { select: { id: true, status: true } } },
  });
  const byId = new Map(existing.map((c) => [c.id, c]));

  const resolved = desired.map((c) => {
    if (c.id) {
      if (!byId.has(c.id)) throw new ActionError("A contact in this list doesn't belong to this dealer. Reload the page and try again.");
      return c;
    }
    const old = existing.find((e) => !e.isActive && e.email === c.email);
    return old ? { ...c, id: old.id } : c;
  });
  const keep = new Set(resolved.flatMap((c) => (c.id ? [c.id] : [])));
  if (keep.size !== resolved.filter((c) => c.id).length) throw new ActionError("A contact appears twice. Reload the page and try again.");

  for (const c of resolved) {
    const e = c.id ? byId.get(c.id) : undefined;
    if (e && e.email !== c.email && e.portalUser && e.portalUser.status !== "DEACTIVATED") {
      throw new ActionError(`${e.name} has portal access. Revoke it before changing their email.`);
    }
  }

  // Priorities are unique per dealer: flip them negative, then write the final 1..n.
  await tx.$executeRaw`UPDATE "DealerContact" SET "priority" = -"priority" WHERE "dealerId" = ${dealerId}`;

  for (const [i, c] of resolved.entries()) {
    const data = {
      name: c.name,
      designation: c.designation,
      designationOther: c.designationOther,
      phone: c.phone,
      email: c.email,
      isDecisionMaker: c.isDecisionMaker,
      priority: i + 1,
      isActive: true,
    };
    const e = c.id ? byId.get(c.id) : undefined;
    if (!e) {
      const created = await tx.dealerContact.create({ data: { ...data, dealerId } });
      await audit(tx, ctx, "CONTACT_ADDED", dealerId, { contactId: created.id, name: c.name });
      continue;
    }
    await tx.dealerContact.update({ where: { id: e.id }, data });
    const changes = diffFields(e, c, CONTACT_FIELDS);
    if (!e.isActive) await audit(tx, ctx, "CONTACT_REACTIVATED", dealerId, { contactId: e.id, name: c.name, changes });
    else if (hasChanges(changes)) await audit(tx, ctx, "CONTACT_UPDATED", dealerId, { contactId: e.id, name: c.name, changes });
  }

  const inactive = existing.filter((e) => !keep.has(e.id));
  for (const [j, e] of inactive.entries()) {
    await tx.dealerContact.update({ where: { id: e.id }, data: { priority: resolved.length + j + 1, isActive: false } });
    if (!e.isActive) continue;
    await audit(tx, ctx, "CONTACT_DEACTIVATED", dealerId, { contactId: e.id, name: e.name });
    if (e.portalUser && e.portalUser.status !== "DEACTIVATED") await revokeUser(tx, ctx, dealerId, e.portalUser.id, e.name);
  }

  const before = existing.filter((e) => e.isActive && keep.has(e.id)).map((e) => e.id);
  const after = resolved.flatMap((c) => (c.id && byId.get(c.id)?.isActive ? [c.id] : []));
  if (before.join() !== after.join()) {
    await audit(tx, ctx, "CONTACTS_REORDERED", dealerId, { order: resolved.map((c) => c.name) });
  }
}

const refresh = (dealerId?: string) => {
  revalidatePath("/dealers");
  if (dealerId) revalidatePath(`/dealers/${dealerId}`);
};

// ─── Dealer ────────────────────────────────────────────────────────────────

export async function createDealer(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (!can(user, "dealerMaster", "create")) return fail("You don't have permission to create dealers.");
  const parsed = dealerCreateSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  if (d.dealerCode && user.role !== "ADMIN") return fail("Only an admin can set the dealer code.");

  const staffError = await assigneeError(user, d.assignedStaffId);
  if (staffError) return { ok: false, error: staffError, fieldErrors: { assignedStaffId: staffError } };
  if (!d.confirmWarnings) {
    const warnings = await similarNameWarnings(user, d.name);
    if (warnings.length) return { ok: false, warnings };
  }

  let id = "";
  const result = await attempt(async () => {
    id = await db.$transaction(async (tx) => {
      const dealerCode = d.dealerCode ?? (await nextDealerCode(tx));
      const c = await tx.dealer.create({ data: { ...dealerData(d), dealerCode, createdById: user.id } });
      await audit(tx, ctx, "DEALER_CREATED", c.id, { dealerCode, name: c.name });
      await syncContacts(tx, ctx, c.id, d.contacts);
      return c.id;
    });
    return { ok: true };
  });
  if (!result.ok) return result;
  refresh(id);
  redirect(`/dealers/${id}`);
}

export async function updateDealer(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  const parsed = dealerUpdateSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  const before = await editableDealer(user, d.id);
  if (!before) return fail(NOT_FOUND);

  const dealerCode = user.role === "ADMIN" && d.dealerCode ? d.dealerCode : before.dealerCode;
  if (d.dealerCode && d.dealerCode !== before.dealerCode && user.role !== "ADMIN") {
    return fail("Only an admin can change the dealer code.");
  }
  if (d.assignedStaffId !== before.assignedStaffId) {
    const staffError = await assigneeError(user, d.assignedStaffId);
    if (staffError) return { ok: false, error: staffError, fieldErrors: { assignedStaffId: staffError } };
  }
  if (!d.confirmWarnings && d.name !== before.name) {
    const warnings = await similarNameWarnings(user, d.name, d.id);
    if (warnings.length) return { ok: false, warnings };
  }

  const result = await attempt(async () => {
    await db.$transaction(async (tx) => {
      const data = { ...dealerData(d), dealerCode };
      const changes = diffFields(dealerAsInput(before), data, DEALER_FIELDS);
      if (hasChanges(changes)) {
        await tx.dealer.update({ where: { id: d.id }, data });
        await audit(tx, ctx, "DEALER_UPDATED", d.id, { changes });
      }
      await syncContacts(tx, ctx, d.id, d.contacts);
    });
    return { ok: true };
  });
  if (!result.ok) return result;
  refresh(d.id);
  redirect(`/dealers/${d.id}`);
}

export async function deactivateDealer(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  const parsed = deactivateSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const { id, reason } = parsed.data;
  const dealer = await editableDealer(user, id);
  if (!dealer) return fail(NOT_FOUND);
  if (dealer.status === "INACTIVE") return fail("This dealer is already inactive.");

  await db.$transaction(async (tx) => {
    await tx.dealer.update({ where: { id }, data: { status: "INACTIVE", deactivatedReason: reason } });
    const { count } = await tx.user.updateMany({
      where: { dealerId: id, status: { not: "DEACTIVATED" } },
      data: { status: "DEACTIVATED", sessionVersion: { increment: 1 } },
    });
    await audit(tx, ctx, "DEALER_DEACTIVATED", id, { reason, portalAccessRevoked: count });
  });
  refresh(id);
  return { ok: true, message: "Dealer deactivated. Their portal logins no longer work." };
}

export async function reactivateDealer(id: string): Promise<ActionResult> {
  const { user, ctx } = await session();
  const dealer = await editableDealer(user, id);
  if (!dealer) return fail(NOT_FOUND);
  if (dealer.status === "ACTIVE") return fail("This dealer is already active.");
  await db.$transaction(async (tx) => {
    await tx.dealer.update({ where: { id }, data: { status: "ACTIVE", deactivatedReason: null } });
    await audit(tx, ctx, "DEALER_REACTIVATED", id);
  });
  refresh(id);
  return { ok: true, message: "Dealer reactivated. Give portal access again to any contacts who need it." };
}

// ─── Contacts (single-contact edits; the edit form saves the whole list through updateDealer) ──────

async function changeContacts(
  dealerId: string,
  build: (active: ContactInput[]) => ContactInput[] | string,
): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (!(await editableDealer(user, dealerId))) return fail(NOT_FOUND);
  const active = await db.dealerContact.findMany({ where: { dealerId, isActive: true }, orderBy: { priority: "asc" } });
  const next = build(active.map(contactAsInput));
  if (typeof next === "string") return fail(next);
  const parsed = contactsSchema.safeParse(next);
  if (!parsed.success) return fromZod(parsed.error);
  const result = await attempt(async () => {
    await db.$transaction((tx) => syncContacts(tx, ctx, dealerId, parsed.data));
    return { ok: true };
  });
  if (result.ok) refresh(dealerId);
  return result;
}

export async function addContact(dealerId: string, raw: unknown): Promise<ActionResult> {
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  return changeContacts(dealerId, (list) => [...list, { ...parsed.data, id: undefined }]);
}

export async function updateContact(dealerId: string, raw: unknown): Promise<ActionResult> {
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const c = parsed.data;
  return changeContacts(dealerId, (list) =>
    list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : "This contact isn't active.",
  );
}

export async function reorderContacts(dealerId: string, orderedIds: string[]): Promise<ActionResult> {
  return changeContacts(dealerId, (list) => {
    const byId = new Map(list.map((c) => [c.id, c]));
    if (orderedIds.length !== list.length || !orderedIds.every((id) => byId.has(id))) {
      return "The contact list changed. Reload the page and try again.";
    }
    return orderedIds.map((id) => byId.get(id)!);
  });
}

export async function deactivateContact(contactId: string): Promise<ActionResult> {
  const contact = await db.dealerContact.findUnique({ where: { id: contactId }, select: { dealerId: true } });
  if (!contact) return fail(NOT_FOUND);
  return changeContacts(contact.dealerId, (list) =>
    list.length > 1 ? list.filter((c) => c.id !== contactId) : "A dealer needs at least one active contact.",
  );
}

// ─── Portal access ───────────────────────────────────────────────────────────

async function editableContact(user: SessionUser, contactId: string) {
  const contact = await db.dealerContact.findUnique({ where: { id: contactId }, include: { portalUser: true } });
  const dealer = contact && (await editableDealer(user, contact.dealerId));
  return contact && dealer ? { contact, dealer } : null;
}

/** Creates (or re-invites) the contact's DEALER login and emails a set-password link. No password is ever set here. */
export async function grantPortalAccess(contactId: string): Promise<ActionResult> {
  const { user, ctx } = await session();
  const found = await editableContact(user, contactId);
  if (!found) return fail(NOT_FOUND);
  const { contact, dealer } = found;
  if (dealer.status !== "ACTIVE") return fail("Reactivate this dealer before giving portal access.");
  if (!contact.isActive) return fail("This contact is inactive.");
  const existing = contact.portalUser;
  if (existing?.status === "ACTIVE") return fail(`${contact.name} already has portal access.`);

  const taken = await db.user.findFirst({
    where: { OR: [{ email: contact.email }, { username: contact.email }], ...(existing ? { id: { not: existing.id } } : {}) },
    select: { id: true },
  });
  if (taken) return fail("This email already has a login (staff or another dealer). Use a different email for this contact.");
  const input = await userSchema(findManager).safeParseAsync({
    id: existing?.id,
    name: contact.name,
    username: contact.email,
    email: contact.email,
    role: "DEALER",
    dealerId: dealer.id,
  });
  if (!input.success) return fail(input.error.issues[0]?.message ?? "This contact can't be given a login.");
  const u = input.data;

  const userId = await db.$transaction(async (tx) => {
    const fields = { name: u.name, username: u.username, email: u.email, dealerId: dealer.id, status: "INVITED" as const };
    const id = existing
      ? (await tx.user.update({
          where: { id: existing.id },
          data: { ...fields, passwordHash: null, sessionVersion: { increment: 1 } },
        })).id
      : (await tx.user.create({ data: { ...fields, role: "DEALER" } })).id;
    if (!existing) await tx.dealerContact.update({ where: { id: contact.id }, data: { portalUserId: id } });
    await audit(tx, ctx, existing?.status === "INVITED" ? "PORTAL_INVITE_RESENT" : "PORTAL_ACCESS_GRANTED", dealer.id, {
      userId: id,
      contactName: contact.name,
      email: contact.email,
    });
    return id;
  });
  await sendInviteEmail({ email: contact.email, name: contact.name }, await createToken(userId, "INVITE"));
  refresh(dealer.id);
  return { ok: true, message: `Invite sent to ${contact.email}.` };
}

export async function revokePortalAccess(contactId: string): Promise<ActionResult> {
  const { user, ctx } = await session();
  const found = await editableContact(user, contactId);
  if (!found) return fail(NOT_FOUND);
  const { contact, dealer } = found;
  if (!contact.portalUser || contact.portalUser.status === "DEACTIVATED") return fail(`${contact.name} doesn't have portal access.`);
  const portalUserId = contact.portalUser.id;
  await db.$transaction((tx) => revokeUser(tx, ctx, dealer.id, portalUserId, contact.name));
  refresh(dealer.id);
  return { ok: true, message: `Portal access revoked for ${contact.name}. They'll be signed out within a minute.` };
}

// ─── Documents ───────────────────────────────────────────────────────────────

export async function uploadDocument(formData: FormData): Promise<ActionResult> {
  const { user, ctx } = await session();
  const parsed = documentSchema.safeParse({
    dealerId: formData.get("dealerId"),
    type: formData.get("type"),
    title: formData.get("title"),
    signedOn: formData.get("signedOn"),
    validUntil: formData.get("validUntil"),
  });
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  if (!(await editableDealer(user, d.dealerId))) return fail(NOT_FOUND);

  const file = formData.get("file");
  const fileError = (message: string): ActionResult => ({ ok: false, error: message, fieldErrors: { file: message } });
  if (!(file instanceof File) || file.size === 0) return fileError("Choose a file to upload.");
  if (file.size > MAX_DOCUMENT_BYTES) return fileError("Files can be up to 20 MB. Compress it or split it and try again.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffMime(bytes);
  if (!mime) return fileError("Upload a PDF, JPG or PNG file.");

  const storageKey = newStorageKey(mime);
  await storage.put(storageKey, bytes, mime); // ponytail: a failed DB write below leaves an orphan file; sweep by storageKey if it matters
  await db.$transaction(async (tx) => {
    const stored = await tx.uploadedFile.create({
      data: { storageKey, originalName: file.name.slice(0, 255) || "document", mimeType: mime, size: file.size, uploadedById: user.id },
    });
    const doc = await tx.dealerDocument.create({
      data: {
        dealerId: d.dealerId,
        type: d.type,
        title: d.title,
        fileId: stored.id,
        signedOn: d.signedOn,
        validUntil: d.validUntil,
        uploadedById: user.id,
      },
    });
    await audit(tx, ctx, "DOCUMENT_UPLOADED", d.dealerId, { documentId: doc.id, title: d.title, type: d.type });
  });
  refresh(d.dealerId);
  return { ok: true, message: "Document uploaded." };
}

// ─── Change requests (DEALER) and approvals ────────────────────────────────

/** A dealer asks for an edit to their own record. Nothing changes until it's approved. */
export async function requestChange(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (user.role !== "DEALER" || !user.dealerId) return fail("Only dealer users request changes. Edit the record directly instead.");
  const parsed = changeRequestSchema.safeParse(raw);
  if (!parsed.success) return fail("Check the form and try again.");
  const { entity, entityId, values } = parsed.data;
  const allowed: readonly string[] = entity === "Dealer" ? DEALER_CHANGE_FIELDS : CONTACT_CHANGE_FIELDS;
  if (Object.keys(values).some((k) => !allowed.includes(k))) return fail("Some of these fields can't be changed here.");

  let changes: FieldDiff;
  if (entity === "Dealer") {
    if (entityId !== user.dealerId) return fail(NOT_FOUND);
    const current = await db.dealer.findUnique({ where: { id: entityId } });
    if (!current) return fail(NOT_FOUND);
    const next = dealerSchema.safeParse({ ...dealerAsInput(current), ...values });
    if (!next.success) return fromZod(next.error);
    changes = diffFields(dealerAsInput(current), next.data, DEALER_CHANGE_FIELDS);
  } else {
    const contact = await db.dealerContact.findUnique({ where: { id: entityId }, include: { portalUser: true } });
    if (!contact || contact.dealerId !== user.dealerId || !contact.isActive) return fail("This contact isn't available.");
    const next = contactSchema.safeParse({ ...contactAsInput(contact), ...values });
    if (!next.success) return fromZod(next.error);
    changes = diffFields(contact, next.data, CONTACT_CHANGE_FIELDS);
    if (changes.email) {
      if (contact.portalUser && contact.portalUser.status !== "DEACTIVATED") {
        return fail("This contact signs in with this email. Ask Omsons to change it for you.");
      }
      const clash = await db.dealerContact.findFirst({ where: { dealerId: contact.dealerId, email: next.data.email, id: { not: contact.id } } });
      if (clash) return { ok: false, fieldErrors: { email: "Another contact already uses this email." } };
    }
  }
  if (!hasChanges(changes)) return fail("You haven't changed anything yet.");

  await db.$transaction(async (tx) => {
    const change = await tx.pendingChange.create({
      data: { entity, entityId, dealerId: user.dealerId!, requestedById: user.id, changes },
    });
    await audit(tx, ctx, "CHANGE_REQUESTED", user.dealerId!, { changeId: change.id, entity, entityId, changes });
  });
  refresh(user.dealerId);
  return { ok: true, message: "Change request sent. Omsons will review it, and you'll be notified." };
}

/** The pending change, if `user` may review it (role AND the dealer's scope). */
async function reviewableChange(user: SessionUser, id: string) {
  if (!can(user, "dealerMaster", "approve")) return null;
  return db.pendingChange.findFirst({
    where: { id, status: "PENDING", entity: { in: [...changeRequestSchema.shape.entity.options] }, dealer: await dealerScopeWhere(user) },
  });
}

/** Marks the change reviewed; throws if someone else reviewed it first. */
async function claim(tx: Tx, id: string, reviewerId: string, status: "APPROVED" | "REJECTED", reviewNote: string | null) {
  const { count } = await tx.pendingChange.updateMany({
    where: { id, status: "PENDING" },
    data: { status, reviewedById: reviewerId, reviewedAt: new Date(), reviewNote },
  });
  if (count !== 1) throw new ActionError("This request was already reviewed.");
}

const STALE = "The record changed after this request was made. Reject it and ask the dealer to send a new one.";

export async function approveChange(id: string): Promise<ActionResult> {
  const { user, ctx } = await session();
  const change = await reviewableChange(user, id);
  if (!change) return fail("This request doesn't exist, was already reviewed, or isn't in your team.");
  const changes = change.changes as FieldDiff;
  const to = Object.fromEntries(Object.entries(changes).map(([f, v]) => [f, v.to ?? ""]));

  const result = await attempt(async () => {
    await db.$transaction(async (tx) => {
      await claim(tx, change.id, user.id, "APPROVED", null);
      if (change.entity === "Dealer") {
        const current = await tx.dealer.findUnique({ where: { id: change.entityId } });
        if (!current) throw new ActionError(NOT_FOUND);
        const before = dealerAsInput(current);
        if (Object.entries(changes).some(([f, v]) => show((before as Record<string, unknown>)[f]) !== v.from)) throw new ActionError(STALE);
        const next = dealerSchema.safeParse({ ...before, ...to });
        if (!next.success) throw new ActionError(`This change is no longer valid: ${next.error.issues[0]?.message ?? "check the values"}`);
        await tx.dealer.update({ where: { id: current.id }, data: dealerData(next.data) });
      } else {
        const active = await tx.dealerContact.findMany({ where: { dealerId: change.dealerId, isActive: true }, orderBy: { priority: "asc" } });
        const target = active.find((c) => c.id === change.entityId);
        if (!target) throw new ActionError("This contact is no longer active.");
        if (Object.entries(changes).some(([f, v]) => show((target as Record<string, unknown>)[f]) !== v.from)) throw new ActionError(STALE);
        const list = contactsSchema.safeParse(active.map((c) => (c.id === target.id ? { ...contactAsInput(c), ...to } : contactAsInput(c))));
        if (!list.success) throw new ActionError(`This change is no longer valid: ${list.error.issues[0]?.message ?? "check the values"}`);
        await syncContacts(tx, ctx, change.dealerId, list.data);
      }
      await audit(tx, ctx, "CHANGE_APPROVED", change.dealerId, { changeId: change.id, entity: change.entity, entityId: change.entityId, changes });
      await tx.notification.create({
        data: {
          userId: change.requestedById,
          title: "Your change request was approved",
          body: `Updated: ${Object.keys(changes).join(", ")}.`,
          href: `/dealers/${change.dealerId}`,
        },
      });
    });
    return { ok: true, message: "Change approved and applied." };
  });
  if (result.ok) {
    refresh(change.dealerId);
    revalidatePath("/approvals");
  }
  return result;
}

export async function rejectChange(raw: { id: string; note: string }): Promise<ActionResult> {
  const { user, ctx } = await session();
  const note = typeof raw?.note === "string" ? raw.note.trim() : "";
  if (note.length < 3) return { ok: false, fieldErrors: { note: "Tell the dealer why (at least 3 characters)." } };
  if (note.length > 1000) return { ok: false, fieldErrors: { note: "Use at most 1,000 characters." } };
  const change = await reviewableChange(user, String(raw?.id ?? ""));
  if (!change) return fail("This request doesn't exist, was already reviewed, or isn't in your team.");

  const result = await attempt(async () => {
    await db.$transaction(async (tx) => {
      await claim(tx, change.id, user.id, "REJECTED", note);
      await audit(tx, ctx, "CHANGE_REJECTED", change.dealerId, { changeId: change.id, entity: change.entity, entityId: change.entityId, note });
      await tx.notification.create({
        data: { userId: change.requestedById, title: "Your change request was rejected", body: note, href: `/dealers/${change.dealerId}` },
      });
    });
    return { ok: true, message: "Change rejected. The dealer has been notified." };
  });
  if (result.ok) {
    refresh(change.dealerId);
    revalidatePath("/approvals");
  }
  return result;
}

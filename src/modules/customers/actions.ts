"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { Prisma, type Customer, type CustomerContact } from "@/src/generated/prisma/client";
import { requestContext } from "@/src/lib/audit";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { sendInviteEmail } from "@/src/lib/mailer";
import { notify, userIdsInRole } from "@/src/lib/notify";
import { approvalStep, can } from "@/src/lib/permissions";
import { customerScopeWhere, getVisibleStaffIds } from "@/src/lib/scope";
import { newStorageKey, sniffMime, storage } from "@/src/lib/storage";
import { createToken } from "@/src/lib/tokens";
import { draftFromUniversal } from "@/src/modules/agreement/queries";
import { inTx } from "@/src/modules/request-form/signing";
import { findManager } from "@/src/modules/staff/queries";
import { userSchema } from "@/src/modules/staff/schema";
import { nextCustomerCode } from "./code";
import {
  CONTACT_CHANGE_FIELDS,
  CUSTOMER_CHANGE_FIELDS,
  INDIAN_PHONE_MESSAGE,
  INDIAN_PHONE_RE,
  MAX_DOCUMENT_BYTES,
  changeRequestSchema,
  contactSchema,
  contactsSchema,
  customerCreateSchema,
  customerSchema,
  customerUpdateSchema,
  deactivateSchema,
  documentSchema,
  isSimilarName,
  type ContactInput,
  type CustomerInput,
  type FieldDiff,
} from "./schema";

export type ActionResult =
  | { ok: true; message?: string; /** The new customer, from createCustomer with `open: false`. */ id?: string }
  | { ok: false; error?: string; fieldErrors?: Record<string, string>; warnings?: string[] };

type SessionUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
type Tx = Prisma.TransactionClient;
type Ctx = { userId: string; ip: string | null; userAgent: string | null };

/** Thrown inside a transaction to roll it back and show the message. */
class ActionError extends Error {}

const NOT_FOUND = "This customer doesn't exist or isn't assigned to your team.";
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
      return fail("Another record already uses one of these values (GSTIN, customer code or contact email). Change it and try again.");
    }
    throw e;
  }
}

async function session(): Promise<{ user: SessionUser; ctx: Ctx }> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in"); // the proxy normally stops this first
  return { user, ctx: { userId: user.id, ...requestContext(await headers()) } };
}

/** Every customer-related audit row hangs off the customer, so its Activity tab is one query. */
function audit(tx: Tx, ctx: Ctx, action: string, customerId: string, meta: Prisma.InputJsonObject = {}) {
  return tx.auditLog.create({
    data: { userId: ctx.userId, action, entity: "Customer", entityId: customerId, meta, ip: ctx.ip, userAgent: ctx.userAgent },
  });
}

async function scopedCustomer(user: SessionUser, id: string) {
  return db.customer.findFirst({ where: { AND: [await customerScopeWhere(user), { id }] } });
}

/** The customer if `user` may edit it (role AND scope), else null. */
async function editableCustomer(user: SessionUser, id: string) {
  return can(user, "customerMaster", "edit") ? scopedCustomer(user, id) : null;
}

const CUSTOMER_FIELDS = [
  "customerCode",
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

function customerData(d: CustomerInput) {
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

/** A stored customer in schema-input form, for merging requested changes. */
const customerAsInput = (c: Customer) => ({ ...c, creditLimit: c.creditLimit?.toString() ?? null });

const contactAsInput = (c: CustomerContact): ContactInput => ({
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

// ponytail: scans every customer name per save; fine to a few thousand rows, then use pg_trgm.
async function similarNameWarnings(user: SessionUser, name: string, excludeId?: string): Promise<string[]> {
  const all = await db.customer.findMany({
    where: excludeId ? { id: { not: excludeId } } : {},
    select: { id: true, name: true, customerCode: true },
  });
  const hits = all.filter((c) => isSimilarName(c.name, name));
  if (!hits.length) return [];
  const visible = new Set(
    (
      await db.customer.findMany({
        where: { AND: [await customerScopeWhere(user), { id: { in: hits.map((h) => h.id) } }] },
        select: { id: true },
      })
    ).map((c) => c.id),
  );
  const messages = hits.map((h) =>
    visible.has(h.id)
      ? `${h.name} (${h.customerCode}) has a very similar name.`
      : "A customer outside your team has a very similar name.",
  );
  return [...new Set(messages)].slice(0, 3);
}

async function revokeUser(tx: Tx, ctx: Ctx, customerId: string, userId: string, contactName: string) {
  // sessionVersion++ ends their session at the next re-check (within a minute, lib/auth.ts).
  await tx.user.update({ where: { id: userId }, data: { status: "DEACTIVATED", sessionVersion: { increment: 1 } } });
  await audit(tx, ctx, "PORTAL_ACCESS_REVOKED", customerId, { userId, contactName });
}

/**
 * Makes the customer's active contacts exactly `desired`, in that priority order. Contacts left out are
 * deactivated (never deleted) and lose portal access; a new row with an inactive contact's email
 * reactivates that contact. Every add, edit, reorder and deactivation goes through here.
 */
async function syncContacts(tx: Tx, ctx: Ctx, customerId: string, desired: ContactInput[]) {
  const existing = await tx.customerContact.findMany({
    where: { customerId },
    orderBy: { priority: "asc" },
    include: { portalUser: { select: { id: true, status: true } } },
  });
  const byId = new Map(existing.map((c) => [c.id, c]));

  const resolved = desired.map((c) => {
    if (c.id) {
      if (!byId.has(c.id)) throw new ActionError("A contact in this list doesn't belong to this customer. Reload the page and try again.");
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

  // Priorities are unique per customer: flip them negative, then write the final 1..n.
  await tx.$executeRaw`UPDATE "CustomerContact" SET "priority" = -"priority" WHERE "customerId" = ${customerId}`;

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
      const created = await tx.customerContact.create({ data: { ...data, customerId } });
      await audit(tx, ctx, "CONTACT_ADDED", customerId, { contactId: created.id, name: c.name });
      continue;
    }
    await tx.customerContact.update({ where: { id: e.id }, data });
    const changes = diffFields(e, c, CONTACT_FIELDS);
    if (!e.isActive) await audit(tx, ctx, "CONTACT_REACTIVATED", customerId, { contactId: e.id, name: c.name, changes });
    else if (hasChanges(changes)) await audit(tx, ctx, "CONTACT_UPDATED", customerId, { contactId: e.id, name: c.name, changes });
  }

  const inactive = existing.filter((e) => !keep.has(e.id));
  for (const [j, e] of inactive.entries()) {
    await tx.customerContact.update({ where: { id: e.id }, data: { priority: resolved.length + j + 1, isActive: false } });
    if (!e.isActive) continue;
    await audit(tx, ctx, "CONTACT_DEACTIVATED", customerId, { contactId: e.id, name: e.name });
    if (e.portalUser && e.portalUser.status !== "DEACTIVATED") await revokeUser(tx, ctx, customerId, e.portalUser.id, e.name);
  }

  const before = existing.filter((e) => e.isActive && keep.has(e.id)).map((e) => e.id);
  const after = resolved.flatMap((c) => (c.id && byId.get(c.id)?.isActive ? [c.id] : []));
  if (before.join() !== after.join()) {
    await audit(tx, ctx, "CONTACTS_REORDERED", customerId, { order: resolved.map((c) => c.name) });
  }
}

const refresh = (customerId?: string) => {
  revalidatePath("/customers");
  if (customerId) revalidatePath(`/customers/${customerId}`);
};

// ─── Customer ────────────────────────────────────────────────────────────────

/** Opens the new customer's page, or with `open: false` (the request form's pop-up) returns its id instead. */
export async function createCustomer(raw: unknown, open = true): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (!can(user, "customerMaster", "create")) return fail("You don't have permission to create customers.");
  const parsed = customerCreateSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  if (d.customerCode && user.role !== "ADMIN") return fail("Only an admin can set the customer code.");

  const staffError = await assigneeError(user, d.assignedStaffId);
  if (staffError) return { ok: false, error: staffError, fieldErrors: { assignedStaffId: staffError } };
  if (!d.confirmWarnings) {
    const warnings = await similarNameWarnings(user, d.name);
    if (warnings.length) return { ok: false, warnings };
  }

  let id = "";
  const result = await attempt(async () => {
    // inTx: the universal agreement draft adds queries, past $transaction's 5 s default on a slow link.
    id = await inTx(async (tx) => {
      const customerCode = d.customerCode ?? (await nextCustomerCode(tx));
      const c = await tx.customer.create({ data: { ...customerData(d), customerCode, createdById: user.id } });
      await audit(tx, ctx, "CUSTOMER_CREATED", c.id, { customerCode, name: c.name });
      await syncContacts(tx, ctx, c.id, d.contacts);
      await draftFromUniversal(tx, ctx, c.id);
      return c.id;
    });
    return { ok: true };
  });
  if (!result.ok) return result;
  refresh(id);
  if (!open) return { ok: true, id };
  redirect(`/customers/${id}`);
}

export async function updateCustomer(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  const parsed = customerUpdateSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  const before = await editableCustomer(user, d.id);
  if (!before) return fail(NOT_FOUND);

  const customerCode = user.role === "ADMIN" && d.customerCode ? d.customerCode : before.customerCode;
  if (d.customerCode && d.customerCode !== before.customerCode && user.role !== "ADMIN") {
    return fail("Only an admin can change the customer code.");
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
      const data = { ...customerData(d), customerCode };
      const changes = diffFields(customerAsInput(before), data, CUSTOMER_FIELDS);
      if (hasChanges(changes)) {
        await tx.customer.update({ where: { id: d.id }, data });
        await audit(tx, ctx, "CUSTOMER_UPDATED", d.id, { changes });
      }
      await syncContacts(tx, ctx, d.id, d.contacts);
    });
    return { ok: true };
  });
  if (!result.ok) return result;
  refresh(d.id);
  redirect(`/customers/${d.id}`);
}

export async function deactivateCustomer(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  const parsed = deactivateSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const { id, reason } = parsed.data;
  const customer = await editableCustomer(user, id);
  if (!customer) return fail(NOT_FOUND);
  if (customer.status === "INACTIVE") return fail("This customer is already inactive.");

  await db.$transaction(async (tx) => {
    await tx.customer.update({ where: { id }, data: { status: "INACTIVE", deactivatedReason: reason } });
    const { count } = await tx.user.updateMany({
      where: { customerId: id, status: { not: "DEACTIVATED" } },
      data: { status: "DEACTIVATED", sessionVersion: { increment: 1 } },
    });
    await audit(tx, ctx, "CUSTOMER_DEACTIVATED", id, { reason, portalAccessRevoked: count });
  });
  refresh(id);
  return { ok: true, message: "Customer deactivated. Their portal logins no longer work." };
}

export async function reactivateCustomer(id: string): Promise<ActionResult> {
  const { user, ctx } = await session();
  const customer = await editableCustomer(user, id);
  if (!customer) return fail(NOT_FOUND);
  if (customer.status === "ACTIVE") return fail("This customer is already active.");
  await db.$transaction(async (tx) => {
    await tx.customer.update({ where: { id }, data: { status: "ACTIVE", deactivatedReason: null } });
    await audit(tx, ctx, "CUSTOMER_REACTIVATED", id);
  });
  refresh(id);
  return { ok: true, message: "Customer reactivated. Give portal access again to any contacts who need it." };
}

// ─── Contacts (single-contact edits; the edit form saves the whole list through updateCustomer) ──────

async function changeContacts(
  customerId: string,
  build: (active: ContactInput[]) => ContactInput[] | string,
): Promise<ActionResult> {
  const { user, ctx } = await session();
  const customer = await editableCustomer(user, customerId);
  if (!customer) return fail(NOT_FOUND);
  const active = await db.customerContact.findMany({ where: { customerId, isActive: true }, orderBy: { priority: "asc" } });
  const next = build(active.map(contactAsInput));
  if (typeof next === "string") return fail(next);
  const parsed = contactsSchema.safeParse(next);
  if (!parsed.success) return fromZod(parsed.error);
  if (customer.type === "DOMESTIC" && parsed.data.some((c) => !INDIAN_PHONE_RE.test(c.phone))) {
    return { ok: false, fieldErrors: { phone: INDIAN_PHONE_MESSAGE } };
  }
  const result = await attempt(async () => {
    await db.$transaction((tx) => syncContacts(tx, ctx, customerId, parsed.data));
    return { ok: true };
  });
  if (result.ok) refresh(customerId);
  return result;
}

export async function addContact(customerId: string, raw: unknown): Promise<ActionResult> {
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  return changeContacts(customerId, (list) => [...list, { ...parsed.data, id: undefined }]);
}

export async function updateContact(customerId: string, raw: unknown): Promise<ActionResult> {
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) return fromZod(parsed.error);
  const c = parsed.data;
  return changeContacts(customerId, (list) =>
    list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : "This contact isn't active.",
  );
}

export async function reorderContacts(customerId: string, orderedIds: string[]): Promise<ActionResult> {
  return changeContacts(customerId, (list) => {
    const byId = new Map(list.map((c) => [c.id, c]));
    if (orderedIds.length !== list.length || !orderedIds.every((id) => byId.has(id))) {
      return "The contact list changed. Reload the page and try again.";
    }
    return orderedIds.map((id) => byId.get(id)!);
  });
}

export async function deactivateContact(contactId: string): Promise<ActionResult> {
  const contact = await db.customerContact.findUnique({ where: { id: contactId }, select: { customerId: true } });
  if (!contact) return fail(NOT_FOUND);
  return changeContacts(contact.customerId, (list) =>
    list.length > 1 ? list.filter((c) => c.id !== contactId) : "A customer needs at least one active contact.",
  );
}

// ─── Portal access ───────────────────────────────────────────────────────────

async function editableContact(user: SessionUser, contactId: string) {
  const contact = await db.customerContact.findUnique({ where: { id: contactId }, include: { portalUser: true } });
  const customer = contact && (await editableCustomer(user, contact.customerId));
  return contact && customer ? { contact, customer } : null;
}

/** Creates (or re-invites) the contact's CUSTOMER login and emails a set-password link. No password is ever set here. */
export async function grantPortalAccess(contactId: string): Promise<ActionResult> {
  const { user, ctx } = await session();
  const found = await editableContact(user, contactId);
  if (!found) return fail(NOT_FOUND);
  const { contact, customer } = found;
  if (customer.status !== "ACTIVE") return fail("Reactivate this customer before giving portal access.");
  if (!contact.isActive) return fail("This contact is inactive.");
  const existing = contact.portalUser;
  if (existing?.status === "ACTIVE") return fail(`${contact.name} already has portal access.`);

  const taken = await db.user.findFirst({
    where: { OR: [{ email: contact.email }, { username: contact.email }], ...(existing ? { id: { not: existing.id } } : {}) },
    select: { id: true },
  });
  if (taken) return fail("This email already has a login (staff or another customer). Use a different email for this contact.");
  const input = await userSchema(findManager).safeParseAsync({
    id: existing?.id,
    name: contact.name,
    username: contact.email,
    email: contact.email,
    role: "CUSTOMER",
    customerId: customer.id,
  });
  if (!input.success) return fail(input.error.issues[0]?.message ?? "This contact can't be given a login.");
  const u = input.data;

  const userId = await db.$transaction(async (tx) => {
    const fields = { name: u.name, username: u.username, email: u.email, customerId: customer.id, status: "INVITED" as const };
    const id = existing
      ? (await tx.user.update({
          where: { id: existing.id },
          data: { ...fields, passwordHash: null, sessionVersion: { increment: 1 } },
        })).id
      : (await tx.user.create({ data: { ...fields, role: "CUSTOMER" } })).id;
    if (!existing) await tx.customerContact.update({ where: { id: contact.id }, data: { portalUserId: id } });
    await audit(tx, ctx, existing?.status === "INVITED" ? "PORTAL_INVITE_RESENT" : "PORTAL_ACCESS_GRANTED", customer.id, {
      userId: id,
      contactName: contact.name,
      email: contact.email,
    });
    return id;
  });
  await sendInviteEmail({ email: contact.email, name: contact.name }, await createToken(userId, "INVITE"));
  refresh(customer.id);
  return { ok: true, message: `Invite sent to ${contact.email}.` };
}

export async function revokePortalAccess(contactId: string): Promise<ActionResult> {
  const { user, ctx } = await session();
  const found = await editableContact(user, contactId);
  if (!found) return fail(NOT_FOUND);
  const { contact, customer } = found;
  if (!contact.portalUser || contact.portalUser.status === "DEACTIVATED") return fail(`${contact.name} doesn't have portal access.`);
  const portalUserId = contact.portalUser.id;
  await db.$transaction((tx) => revokeUser(tx, ctx, customer.id, portalUserId, contact.name));
  refresh(customer.id);
  return { ok: true, message: `Portal access revoked for ${contact.name}. They'll be signed out within a minute.` };
}

// ─── Documents ───────────────────────────────────────────────────────────────

export async function uploadDocument(formData: FormData): Promise<ActionResult> {
  const { user, ctx } = await session();
  const parsed = documentSchema.safeParse({
    customerId: formData.get("customerId"),
    type: formData.get("type"),
    title: formData.get("title"),
    signedOn: formData.get("signedOn"),
    validUntil: formData.get("validUntil"),
  });
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  if (!(await editableCustomer(user, d.customerId))) return fail(NOT_FOUND);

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
    const doc = await tx.customerDocument.create({
      data: {
        customerId: d.customerId,
        type: d.type,
        title: d.title,
        fileId: stored.id,
        signedOn: d.signedOn,
        validUntil: d.validUntil,
        uploadedById: user.id,
      },
    });
    await audit(tx, ctx, "DOCUMENT_UPLOADED", d.customerId, { documentId: doc.id, title: d.title, type: d.type });
  });
  refresh(d.customerId);
  return { ok: true, message: "Document uploaded." };
}

// ─── Change requests (CUSTOMER) and approvals ────────────────────────────────

/** A customer asks for an edit to their own record. Nothing changes until it's approved. */
export async function requestChange(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  if (user.role !== "CUSTOMER" || !user.customerId) return fail("Only customer users request changes. Edit the record directly instead.");
  const parsed = changeRequestSchema.safeParse(raw);
  if (!parsed.success) return fail("Check the form and try again.");
  const { entity, entityId, values } = parsed.data;
  const allowed: readonly string[] = entity === "Customer" ? CUSTOMER_CHANGE_FIELDS : CONTACT_CHANGE_FIELDS;
  if (Object.keys(values).some((k) => !allowed.includes(k))) return fail("Some of these fields can't be changed here.");

  let changes: FieldDiff;
  if (entity === "Customer") {
    if (entityId !== user.customerId) return fail(NOT_FOUND);
    const current = await db.customer.findUnique({ where: { id: entityId } });
    if (!current) return fail(NOT_FOUND);
    const next = customerSchema.safeParse({ ...customerAsInput(current), ...values });
    if (!next.success) return fromZod(next.error);
    changes = diffFields(customerAsInput(current), next.data, CUSTOMER_CHANGE_FIELDS);
  } else {
    const contact = await db.customerContact.findUnique({
      where: { id: entityId },
      include: { portalUser: true, customer: { select: { type: true } } },
    });
    if (!contact || contact.customerId !== user.customerId || !contact.isActive) return fail("This contact isn't available.");
    const next = contactSchema.safeParse({ ...contactAsInput(contact), ...values });
    if (!next.success) return fromZod(next.error);
    if (contact.customer.type === "DOMESTIC" && !INDIAN_PHONE_RE.test(next.data.phone)) {
      return { ok: false, fieldErrors: { phone: INDIAN_PHONE_MESSAGE } };
    }
    changes = diffFields(contact, next.data, CONTACT_CHANGE_FIELDS);
    if (changes.email) {
      if (contact.portalUser && contact.portalUser.status !== "DEACTIVATED") {
        return fail("This contact signs in with this email. Ask Omsons to change it for you.");
      }
      const clash = await db.customerContact.findFirst({ where: { customerId: contact.customerId, email: next.data.email, id: { not: contact.id } } });
      if (clash) return { ok: false, fieldErrors: { email: "Another contact already uses this email." } };
    }
  }
  if (!hasChanges(changes)) return fail("You haven't changed anything yet.");

  await inTx(async (tx) => {
    const change = await tx.pendingChange.create({
      data: { entity, entityId, customerId: user.customerId!, requestedById: user.id, changes },
      include: { customer: { select: { name: true } } },
    });
    await notify(tx, await userIdsInRole(tx, "QC_HEAD"), changeNotice(change.customer.name));
    await audit(tx, ctx, "CHANGE_REQUESTED", user.customerId!, { changeId: change.id, entity, entityId, changes });
  });
  refresh(user.customerId);
  revalidatePath("/approvals");
  return { ok: true, message: "Change request sent. Omsons will review it, and you'll be notified." };
}

const changeNotice = (customer: string) => ({ title: `A change to ${customer} needs your approval`, href: "/approvals" });

/** The pending change, if it's `user`'s turn to review it (role, step AND the customer's scope). */
async function reviewableChange(user: SessionUser, id: string) {
  if (!can(user, "customerMaster", "approve")) return null;
  const change = await db.pendingChange.findFirst({
    where: { id, status: "PENDING", entity: { in: [...changeRequestSchema.shape.entity.options] }, customer: await customerScopeWhere(user) },
    include: { customer: { select: { name: true } } },
  });
  return change && approvalStep(change) === user.role ? change : null;
}

/** Records one step's decision; throws if that step was decided since `change` was read. */
async function claim(tx: Tx, change: { id: string; qcApprovedAt: Date | null }, decision: Prisma.PendingChangeUncheckedUpdateManyInput) {
  const { count } = await tx.pendingChange.updateMany({
    where: { id: change.id, status: "PENDING", qcApprovedAt: change.qcApprovedAt },
    data: decision,
  });
  if (count !== 1) throw new ActionError("This request was already reviewed.");
}

const NOT_REVIEWABLE = "This change was already reviewed or isn't waiting for you. Reload the page.";
const STALE = "The record changed after this request was made. Reject it and ask the customer to send a new one.";

/** QC Head: passes the change to the admins. Admin: applies it to the record. */
export async function approveChange(id: string): Promise<ActionResult> {
  const { user, ctx } = await session();
  const change = await reviewableChange(user, id);
  if (!change) return fail(NOT_REVIEWABLE);
  if (approvalStep(change) === "QC_HEAD") {
    const passed = await attempt(async () => {
      await inTx(async (tx) => {
        await claim(tx, change, { qcApprovedById: user.id, qcApprovedAt: new Date() });
        await notify(tx, await userIdsInRole(tx, "ADMIN"), changeNotice(change.customer.name));
        await audit(tx, ctx, "CHANGE_QC_APPROVED", change.customerId, { changeId: change.id, entity: change.entity, entityId: change.entityId });
      });
      return { ok: true, message: "Change approved. An admin reviews it next." };
    });
    if (passed.ok) {
      refresh(change.customerId);
      revalidatePath("/approvals");
    }
    return passed;
  }
  const changes = change.changes as FieldDiff;
  const to = Object.fromEntries(Object.entries(changes).map(([f, v]) => [f, v.to ?? ""]));

  const result = await attempt(async () => {
    await db.$transaction(async (tx) => {
      await claim(tx, change, { status: "APPROVED", reviewedById: user.id, reviewedAt: new Date() });
      if (change.entity === "Customer") {
        const current = await tx.customer.findUnique({ where: { id: change.entityId } });
        if (!current) throw new ActionError(NOT_FOUND);
        const before = customerAsInput(current);
        if (Object.entries(changes).some(([f, v]) => show((before as Record<string, unknown>)[f]) !== v.from)) throw new ActionError(STALE);
        const next = customerSchema.safeParse({ ...before, ...to });
        if (!next.success) throw new ActionError(`This change is no longer valid: ${next.error.issues[0]?.message ?? "check the values"}`);
        await tx.customer.update({ where: { id: current.id }, data: customerData(next.data) });
      } else {
        const active = await tx.customerContact.findMany({ where: { customerId: change.customerId, isActive: true }, orderBy: { priority: "asc" } });
        const target = active.find((c) => c.id === change.entityId);
        if (!target) throw new ActionError("This contact is no longer active.");
        if (Object.entries(changes).some(([f, v]) => show((target as Record<string, unknown>)[f]) !== v.from)) throw new ActionError(STALE);
        const list = contactsSchema.safeParse(active.map((c) => (c.id === target.id ? { ...contactAsInput(c), ...to } : contactAsInput(c))));
        if (!list.success) throw new ActionError(`This change is no longer valid: ${list.error.issues[0]?.message ?? "check the values"}`);
        await syncContacts(tx, ctx, change.customerId, list.data);
      }
      await audit(tx, ctx, "CHANGE_APPROVED", change.customerId, { changeId: change.id, entity: change.entity, entityId: change.entityId, changes });
      await tx.notification.create({
        data: {
          userId: change.requestedById,
          title: "Your change request was approved",
          body: `Updated: ${Object.keys(changes).join(", ")}.`,
          href: `/customers/${change.customerId}`,
        },
      });
    });
    return { ok: true, message: "Change approved and applied." };
  });
  if (result.ok) {
    refresh(change.customerId);
    revalidatePath("/approvals");
  }
  return result;
}

export async function rejectChange(raw: { id: string; note: string }): Promise<ActionResult> {
  const { user, ctx } = await session();
  const note = typeof raw?.note === "string" ? raw.note.trim() : "";
  if (note.length < 3) return { ok: false, fieldErrors: { note: "Tell the customer why (at least 3 characters)." } };
  if (note.length > 1000) return { ok: false, fieldErrors: { note: "Use at most 1,000 characters." } };
  const change = await reviewableChange(user, String(raw?.id ?? ""));
  if (!change) return fail(NOT_REVIEWABLE);

  const result = await attempt(async () => {
    await db.$transaction(async (tx) => {
      await claim(tx, change, { status: "REJECTED", reviewedById: user.id, reviewedAt: new Date(), reviewNote: note });
      await audit(tx, ctx, "CHANGE_REJECTED", change.customerId, { changeId: change.id, entity: change.entity, entityId: change.entityId, note });
      await tx.notification.create({
        data: { userId: change.requestedById, title: "Your change request was rejected", body: note, href: `/customers/${change.customerId}` },
      });
    });
    return { ok: true, message: "Change rejected. The customer has been notified." };
  });
  if (result.ok) {
    refresh(change.customerId);
    revalidatePath("/approvals");
  }
  return result;
}

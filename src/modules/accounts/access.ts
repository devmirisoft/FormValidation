// Server-only helpers shared by the accounts actions (not a "use server" file: nothing here is callable from the browser).
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import type { z } from "zod";
import { Prisma, type LedgerEntryType } from "@/src/generated/prisma/client";
import { requestContext } from "@/src/lib/audit";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { can, type Action } from "@/src/lib/permissions";
import { projectScopeWhere, type SessionUser } from "@/src/modules/request-form/queries";
import { inTx } from "@/src/modules/request-form/signing";
import { newStorageKey, sniffMime, storage, type AllowedMime } from "@/src/lib/storage";
import { nextDocumentNumber } from "./numbering";
import { MAX_ACCOUNTS_UPLOAD_BYTES, issuesToErrors } from "./schema";

export type Fail = { ok: false; error?: string; fieldErrors?: Record<string, string> };
export type ActionResult = { ok: true; message?: string } | Fail;
export type Tx = Prisma.TransactionClient;
export type Ctx = { userId: string; ip: string | null; userAgent: string | null };
export { inTx };

/** Thrown inside a transaction to roll it back and show the message. */
export class ActionError extends Error {}

export const fail = (error: string): Fail => ({ ok: false, error });
export const fromZod = (error: z.ZodError): Fail => ({
  ok: false,
  error: "Some fields need attention. Fix them and try again.",
  fieldErrors: issuesToErrors(error.issues),
});

export async function attempt<T extends { ok: boolean }>(fn: () => Promise<T>): Promise<T | Fail> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ActionError) return fail(e.message);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return fail("Someone else changed this at the same time. Reload the page and try again.");
    }
    throw e;
  }
}

/** The QC Head never gets past this: accounts are invisible to them (404). */
export async function accountsSession(action: Action = "view"): Promise<{ user: SessionUser; ctx: Ctx }> {
  const user = await getCurrentUser();
  if (!user || !can(user, "accounts", "view")) notFound();
  if (!can(user, "accounts", action)) throw new Error("Not allowed");
  return { user, ctx: { userId: user.id, ...requestContext(await headers()) } };
}

/** Omsons staff and admins: they quote, review and post. Customers only answer, upload and pay. */
export { isInternal } from "./queries";

/** Status changes and ledger posts: before/after go in meta. */
export function audit(tx: Tx, ctx: Ctx, action: string, entity: string, entityId: string, meta: Prisma.InputJsonObject) {
  return tx.auditLog.create({ data: { ...ctx, action, entity, entityId, meta } });
}

/** Scope-checked project for an accounts write, or null (missing and out of scope look the same). */
export async function scopedProject(user: SessionUser, projectId: string) {
  if (projectId.length > 64) return null;
  return db.project.findFirst({
    where: { AND: [await projectScopeWhere(user), { id: projectId }] },
    select: {
      id: true,
      number: true,
      stage: true,
      testProductName: true,
      customer: {
        select: {
          id: true, name: true, type: true, state: true, country: true, status: true, assignedStaffId: true,
          paymentTerms: true, creditLimit: true, creditDays: true,
        },
      },
      requestForm: { select: { status: true, signedAt: true, currentRevision: { select: { data: true } } } },
    },
  });
}
export type ScopedProject = NonNullable<Awaited<ReturnType<typeof scopedProject>>>;

/** Row lock on the project: every accounts write on one project runs one at a time. */
export async function lockProject(tx: Tx, projectId: string) {
  const [row] = await tx.$queryRaw<{ stage: string }[]>`SELECT stage FROM "Project" WHERE id = ${projectId} FOR UPDATE`;
  if (!row) throw new ActionError("This project no longer exists.");
  if (row.stage === "LOCKED") throw new ActionError("This project is locked and can't be changed.");
  if (row.stage === "CANCELLED") throw new ActionError("This project is cancelled.");
  return row;
}

/** Portal logins of the customer, for "your quotation is ready" style notices. */
export async function customerUserIds(tx: Tx, customerId: string): Promise<string[]> {
  const users = await tx.user.findMany({ where: { customerId, role: "CUSTOMER", status: "ACTIVE" }, select: { id: true } });
  return users.map((u) => u.id);
}

/** Appends one ledger row and its audit entry. The ledger is never updated: corrections post a reversal. */
export async function postLedger(
  tx: Tx,
  ctx: Ctx,
  entry: {
    customerId: string;
    projectId?: string | null;
    date: string;
    type: LedgerEntryType;
    debit?: Prisma.Decimal | string;
    credit?: Prisma.Decimal | string;
    reference: string;
    narration: string;
    dueDate?: string | null;
    sourceId?: string | null;
    reversesId?: string | null;
  },
) {
  const row = await tx.ledgerEntry.create({
    data: {
      customerId: entry.customerId,
      projectId: entry.projectId ?? null,
      date: new Date(`${entry.date}T00:00:00Z`),
      type: entry.type,
      debit: entry.debit ?? "0",
      credit: entry.credit ?? "0",
      reference: entry.reference,
      narration: entry.narration,
      dueDate: entry.dueDate ? new Date(`${entry.dueDate}T00:00:00Z`) : null,
      sourceId: entry.sourceId ?? null,
      reversesId: entry.reversesId ?? null,
      createdById: ctx.userId,
    },
  });
  await audit(tx, ctx, "LEDGER_POSTED", "LedgerEntry", row.id, {
    customerId: row.customerId,
    projectId: row.projectId,
    before: null,
    after: { type: row.type, date: entry.date, debit: row.debit.toString(), credit: row.credit.toString(), reference: row.reference, reversesId: row.reversesId },
  });
  return row;
}

/** Proforma from an accepted quotation: its own number, the quotation's lines and totals. Caller holds the project lock. */
export async function issueProformaInTx(tx: Tx, ctx: Ctx, quotationId: string) {
  const q = await tx.quotation.findUniqueOrThrow({ where: { id: quotationId } });
  if (q.status !== "ACCEPTED") throw new ActionError("A proforma can only be issued from an accepted quotation.");
  if (await tx.proformaInvoice.count({ where: { quotationId, status: "ISSUED" } })) {
    throw new ActionError("A proforma invoice is already issued for this quotation.");
  }
  const number = await nextDocumentNumber(tx, "PI");
  const pi = await tx.proformaInvoice.create({
    data: {
      number,
      quotationId: q.id,
      projectId: q.projectId,
      customerId: q.customerId,
      placeOfSupply: q.placeOfSupply,
      taxType: q.taxType,
      gstRate: q.gstRate,
      currency: q.currency,
      subtotal: q.subtotal,
      discountTotal: q.discountTotal,
      taxableValue: q.taxableValue,
      cgst: q.cgst,
      sgst: q.sgst,
      igst: q.igst,
      roundOff: q.roundOff,
      total: q.total,
      amountInWords: q.amountInWords,
      issuedById: ctx.userId,
    },
  });
  await audit(tx, ctx, "PROFORMA_ISSUED", "ProformaInvoice", pi.id, {
    projectId: q.projectId,
    before: null,
    after: { status: "ISSUED", number, quotation: `${q.number} v${q.version}`, total: q.total.toString() },
  });
  return pi;
}

/**
 * A form's file, type checked from its bytes, stored, and ready for an UploadedFile row (create it in the
 * caller's transaction). A message instead when the file isn't acceptable.
 */
export async function storeUpload(file: FormDataEntryValue | null, allowed: readonly AllowedMime[], typeLabel: string) {
  if (!(file instanceof File) || file.size === 0) return "Choose a file to upload.";
  if (file.size > MAX_ACCOUNTS_UPLOAD_BYTES) return "Files can be up to 20 MB. Compress it and try again.";
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffMime(bytes, allowed);
  if (!mime) return `Upload a ${typeLabel} file.`;
  const storageKey = newStorageKey(mime);
  await storage.put(storageKey, bytes, mime); // ponytail: a failed DB write afterwards leaves an orphan file; sweep by storageKey if it matters
  return { storageKey, mimeType: mime, originalName: file.name.slice(0, 255) || "upload", size: file.size };
}

/** A @db.Date column as YYYY-MM-DD. */
export const ymdOf = (d: Date) => d.toISOString().slice(0, 10);

export function refresh(projectId?: string | null) {
  revalidatePath("/accounts", "layout");
  if (projectId) revalidatePath(`/projects/${projectId}`, "layout");
}

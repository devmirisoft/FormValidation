"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/src/generated/prisma/client";
import { requestContext } from "@/src/lib/audit";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { notify, userIdsInRole } from "@/src/lib/notify";
import { approvalStep, can } from "@/src/lib/permissions";
import { customerScopeWhere } from "@/src/lib/scope";
import { newStorageKey, sniffMime, storage, type AllowedMime } from "@/src/lib/storage";

import { nextProjectNumber } from "./numbering";
import { MEMBRANE_TYPES, SCHEMA_VERSION, UPLOAD_KINDS, isPastCancelling, maxUploadBytes, revisionLabel, type UploadKind } from "./options";
import { customerSelect, getProject, listMembraneOptions, projectScopeWhere, toSnapshot, type SessionUser } from "./queries";
import {
  customOptionSchema,
  draftSchema,
  issuesToErrors,
  readDraft,
  reasonSchema,
  submitSchema,
  type FileRef,
  type RequestDraft,
} from "./schema";
import {
  checkSignToken,
  inTx,
  isSigningOpen,
  lockRequest,
  createSignatories,
  issueSignToken,
  sendOtp,
  sendSignLinks,
  signWithOtp,
  type PendingLink,
} from "./signing";


type Fail = { ok: false; error?: string; fieldErrors?: Record<string, string> };
export type ActionResult = { ok: true; message?: string } | Fail;
type Tx = Prisma.TransactionClient;
type Ctx = { userId: string | null; ip: string | null; userAgent: string | null };

/** Thrown inside a transaction to roll it back and show the message. */
class ActionError extends Error {}

const NOT_FOUND = "This request doesn't exist or isn't in your scope.";
const NO_PERMISSION = "You don't have permission to change validation requests.";
const fail = (error: string): Fail => ({ ok: false, error });
const fromZod = (error: z.ZodError): Fail => ({
  ok: false,
  error: "Some fields need attention. Fix them and try again.",
  fieldErrors: issuesToErrors(error.issues),
});

async function attempt<T extends { ok: boolean }>(fn: () => Promise<T>): Promise<T | Fail> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ActionError) return fail(e.message);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return fail("Someone else changed this request at the same time. Reload the page and try again.");
    }
    throw e;
  }
}

async function session(): Promise<{ user: SessionUser; ctx: Ctx }> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in"); // the proxy normally stops this first
  return { user, ctx: { userId: user.id, ...requestContext(await headers()) } };
}

/** Every request-form audit row hangs off the project, so its history is one query. */
function audit(tx: Tx, ctx: Ctx, action: string, projectId: string, meta: Prisma.InputJsonObject = {}) {
  return tx.auditLog.create({ data: { ...ctx, action, entity: "Project", entityId: projectId, meta } });
}

const refresh = (projectId: string) => {
  revalidatePath("/projects");
  revalidatePath("/approvals");
  revalidatePath(`/projects/${projectId}`, "layout");
  revalidatePath(`/fillForm/${projectId}`);
};

const json = (d: RequestDraft) => d as Prisma.InputJsonObject;

/** Fields copied onto Project for lists and search. */
const denorm = (d: RequestDraft) => ({
  testProductName: d.product.name,
  filterType: d.filter.filterType,
  membraneType: d.filter.membraneType,
  studies: d.studies.selected,
});

/**
 * The project and its open draft revision, if `user` may edit it; otherwise the reason why not.
 * Deliberately lean (autosave calls it every 30 s): no history, no signatories.
 */
async function editableDraft(user: SessionUser, projectId: string) {
  if (!can(user, "requestForm", "edit")) return NO_PERMISSION;
  const p = await db.project.findFirst({
    where: { AND: [await projectScopeWhere(user), { id: projectId }] },
    select: {
      id: true,
      number: true,
      customerId: true,
      stage: true,
      requestForm: {
        select: {
          id: true,
          status: true,
          currentRevisionId: true,
          revisions: { orderBy: { revisionNo: "desc" }, take: 1, select: { id: true, revisionNo: true, submittedAt: true, updatedAt: true, reason: true } },
        },
      },
    },
  });
  const form = p?.requestForm;
  const rev = form?.revisions[0];
  if (!p || !form || !rev) notFound();
  if (p.stage === "LOCKED") return "This project is locked and can’t be changed.";
  if (form.status === "CANCELLED") return "This request is cancelled and can't be changed.";
  if (rev.submittedAt) return "This revision was submitted and can't be changed. Start a revision instead.";
  return { project: { id: p.id, number: p.number, customerId: p.customerId, form }, rev };
}
type DraftTarget = Exclude<Awaited<ReturnType<typeof editableDraft>>, string>["project"];

/**
 * The customer the draft belongs to. Only R0 (nothing submitted yet) can move to another customer,
 * and only to an active one in the user's own scope.
 */
async function resolveCustomerId(user: SessionUser, project: DraftTarget, requested: string | undefined): Promise<string> {
  if (!requested || requested === project.customerId) return project.customerId;
  if (user.role === "CUSTOMER" || project.form.currentRevisionId) throw new ActionError("The customer can't be changed on this request.");
  const c = await db.customer.findFirst({
    where: { AND: [await customerScopeWhere(user), { id: requested, status: "ACTIVE" }] },
    select: { id: true },
  });
  if (!c) throw new ActionError("Choose an active customer from your list.");
  return c.id;
}

/** Resolve file references under the transaction that publishes the snapshot. */
async function attachFiles(tx: Tx, formId: string | null, user: SessionUser, d: RequestDraft) {
  const refs: [UploadKind, FileRef | null][] = [
    ["manufacturing", d.product.unprepared ? d.product.manufacturingFile : null],
    ["disposition", d.disposition.file],
    ...d.signatories.map((s): [UploadKind, FileRef | null] => ["signature", s.signature]),
  ];
  const stagedIds: string[] = [];
  const validate = async (kind: UploadKind, ref: FileRef | null): Promise<FileRef | null> => {
    if (!ref) return null;
    const file = await tx.uploadedFile.findFirst({
      where: {
        id: ref.id,
        OR: [
          ...(formId ? [{ requestFormId: formId, OR: [{ requestAttachmentKind: kind }, { requestAttachmentKind: null }] }] : []),
          { requestFormId: null, requestAttachmentKind: kind, uploadedById: user.id },
        ],
      },
      select: { id: true, originalName: true, size: true, mimeType: true, requestFormId: true },
    });
    if (!file || file.size > maxUploadBytes(kind) || !(UPLOAD_KINDS[kind].mimes as readonly string[]).includes(file.mimeType)) {
      throw new ActionError("An attached file is unavailable. Remove it and attach it again.");
    }
    if (!file.requestFormId) stagedIds.push(file.id);
    return { id: file.id, name: file.originalName, size: file.size };
  };
  const [manufacturingFile, dispositionFile, ...signatures] = await Promise.all(refs.map(([kind, ref]) => validate(kind, ref)));
  return {
    stagedIds,
    data: {
      ...d,
      product: { ...d.product, manufacturingFile },
      disposition: { ...d.disposition, file: dispositionFile },
      signatories: d.signatories.map((s, i) => ({ ...s, signature: signatures[i] })),
    },
  };
}

const persistedDraft = z.object({
  projectId: z.string().min(1).max(64),
  revisionId: z.string().min(1).max(64),
  savedAt: z.iso.datetime(),
});
const draftInput = z.object({
  target: z.union([persistedDraft, z.object({ newId: z.uuid() })]),
  customerId: z.string().max(64),
  data: z.unknown(),
  autosave: z.boolean().default(false),
});

async function persistRequest(raw: unknown, submit: boolean) {
  const { user, ctx } = await session();
  const input = draftInput.safeParse(raw);
  if (!input.success) return fail("The form couldn't be read. Reload the page and try again.");
  const { target, customerId, data: formData, autosave } = input.data;
  const draft = draftSchema.safeParse(formData);
  if (!draft.success) return fromZod(draft.error);

  const creating = "newId" in target;
  if (!can(user, "requestForm", creating ? "create" : "edit")) return fail(NO_PERMISSION);
  const found = creating ? null : await editableDraft(user, target.projectId);
  if (typeof found === "string") return fail(found);
  const scopedCustomers = await customerScopeWhere(user);

  return attempt(async () => {
    const chosen = found
      ? await resolveCustomerId(user, found.project, customerId)
      : user.role === "CUSTOMER" ? user.customerId : customerId;

    const customer = chosen && await db.customer.findFirst({
      where: { AND: [scopedCustomers, { id: chosen, ...(found?.project.customerId === chosen ? {} : { status: "ACTIVE" }) }] },
      select: customerSelect,
    });
    if (!customer) return { ok: false as const, fieldErrors: { customer: "Choose an active customer from your list." } };

    if (submit && draft.data.filter.membraneType && !(await listMembraneOptions()).includes(draft.data.filter.membraneType)) {
      return { ok: false as const, fieldErrors: { "filter.membraneType": "Choose a membrane type from the list." } };
    }
    return inTx(async (tx) => {
      if (creating) {
        // The browser reuses the creation ID when retrying after a lost response.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${target.newId}, 0))`;
        const existing = await tx.project.findUnique({
          where: { id: target.newId },
          select: { id: true, number: true, createdById: true, customerId: true, requestForm: {
            select: { status: true, revisions: { take: 1, orderBy: { revisionNo: "desc" }, select: { updatedAt: true, submittedAt: true } } },
          } },
        });
        if (existing) {
          const rev = existing.requestForm?.revisions[0];
          if (existing.requestForm?.status === "CANCELLED") throw new ActionError("This request has been cancelled.");
          if (existing.createdById !== user.id || existing.customerId !== customer.id || !rev) notFound();
          if (submit && !rev.submittedAt) throw new ActionError("The draft was already created. Reopen it before submitting.");
          return { ok: true as const, id: existing.id, number: existing.number, savedAt: rev.updatedAt.toISOString() };
        }
      } else if (found) {
        const current = await lockRequest(tx, found.project.form.id);
        if (!current || current.status === "CANCELLED" || current.stage === "LOCKED" || current.customerId !== found.project.customerId) {
          throw new ActionError("This request changed. Reload the page before editing it.");
        }
        if (found.rev.id !== target.revisionId || found.rev.updatedAt.getTime() !== Date.parse(target.savedAt)) {
          throw new ActionError("A newer draft is available. Reload the page before saving.");
        }
      }

      const { stagedIds, data: withFiles } = await attachFiles(tx, found?.project.form.id ?? null, user, draft.data);
      const contacts = withFiles.signatories.flatMap((s) => s.contactId ? [s.contactId] : []);
      if (contacts.length) {
        const rows = await tx.customerContact.findMany({ where: { id: { in: contacts }, customerId: customer.id }, select: { id: true, email: true } });
        const emails = new Map(rows.map((r) => [r.id, r.email.toLowerCase()]));
        // A manually edited or stale contact remains a valid manually entered signatory.
        withFiles.signatories = withFiles.signatories.map((s) =>
          s.contactId && emails.get(s.contactId) !== s.email ? { ...s, contactId: null } : s,
        );
      }

      let data = { ...withFiles, customer: submit ? toSnapshot(customer) : null };
      if (submit) {
        const parsed = submitSchema.safeParse(data);
        if (!parsed.success) return fromZod(parsed.error);
        data = parsed.data;
      }
      const now = new Date(Math.max(Date.now(), (found?.rev.updatedAt.getTime() ?? 0) + 1));
      const project = found?.project ?? (await tx.project.create({
        data: {
          id: creating ? target.newId : undefined,
          number: await nextProjectNumber(tx),
          customerId: customer.id,
          createdById: user.id,
          ...denorm(data),
          requestForm: { create: {} },
        },
        select: { id: true, number: true, requestForm: { select: { id: true, currentRevisionId: true } } },
      }).then(({ requestForm, ...p }) => {
        if (!requestForm) throw new Error("Request form missing after create");
        return { ...p, form: requestForm };
      }));
      if (!project) throw new Error("Request project missing after create");
      if (creating) await audit(tx, ctx, "REQUEST_CREATED", project.id, { number: project.number, customerId: customer.id });
      if (stagedIds.length) {
        const claimed = await tx.uploadedFile.updateMany({
          where: { id: { in: stagedIds }, requestFormId: null, uploadedById: user.id },
          data: { requestFormId: project.form.id },
        });
        if (claimed.count !== stagedIds.length) throw new ActionError("An attachment has already been used. Remove it and attach it again.");
        await audit(tx, ctx, "REQUEST_ATTACHMENTS_LINKED", project.id, { fileIds: stagedIds });
      }
      const revisionNo = found?.rev.revisionNo ?? 0;
      const saved = found
        ? await tx.requestRevision.updateManyAndReturn({
            where: { id: found.rev.id, submittedAt: null, updatedAt: found.rev.updatedAt },
            data: { data: json(data), schemaVersion: SCHEMA_VERSION, submittedAt: submit ? now : null, updatedAt: now },
            select: { id: true, updatedAt: true },
          }).then((rows) => rows[0])
        : await tx.requestRevision.create({
            data: { requestFormId: project.form.id, revisionNo, schemaVersion: SCHEMA_VERSION, data: json(data),
              createdById: user.id, submittedAt: submit ? now : null, updatedAt: now },
            select: { id: true, updatedAt: true },
          });
      if (!saved) throw new ActionError("A newer draft is available. Reload the page before saving.");

      const result = { ok: true as const, id: project.id, number: project.number, savedAt: saved.updatedAt.toISOString() };
      if (!submit) {
        if (found) await tx.project.update({
          where: { id: project.id },
          data: project.form.currentRevisionId ? { updatedAt: now } : { ...denorm(data), customerId: customer.id },
        });
        await audit(tx, ctx, "REQUEST_DRAFT_SAVED", project.id, { revisionNo, autosave });
      } else {
        // Signatories get their links only once the QC Head and then an admin approve (approveRevision).
        const inEffect = project.form.currentRevisionId;
        await tx.pendingChange.create({
          data: {
            entity: "RequestRevision",
            entityId: saved.id,
            customerId: customer.id,
            requestedById: user.id,
            changes: { revision: { from: inEffect, to: saved.id } },
          },
        });
        await tx.requestForm.update({
          where: { id: project.form.id },
          data: { status: "REVISION_PENDING_APPROVAL", ...(inEffect ? {} : { submittedAt: now }) },
        });
        if (found) await tx.project.update({
          where: { id: project.id },
          data: inEffect ? { updatedAt: now } : { ...denorm(data), customerId: customer.id },
        });
        await notify(tx, await userIdsInRole(tx, "QC_HEAD"), {
          title: `${revisionLabel(revisionNo)} of ${project.number} needs your approval`,
          body: [customer.name, found?.rev.reason].filter(Boolean).join(": ").slice(0, 500),
          href: `/projects/${project.id}/request?rev=${revisionNo}`,
        });
        await audit(tx, ctx, revisionNo ? "REQUEST_REVISION_SUBMITTED" : "REQUEST_SUBMITTED", project.id, { revisionNo });
      }
      return result;
    });
  });
}

export async function saveDraft(raw: unknown): Promise<{ ok: true; id: string; savedAt: string } | Fail> {
  const result = await persistRequest(raw, false);
  if (!result.ok) return result;
  return { ok: true, id: result.id, savedAt: result.savedAt };
}

export async function submitRequest(raw: unknown): Promise<{ ok: true; href: string } | Fail> {
  const result = await persistRequest(raw, true);
  if (!result.ok) return result;
  refresh(result.id);
  return { ok: true, href: `/projects/${result.id}/request` };
}

const projectIdSchema = z.string().min(1).max(64);
const revisionInput = z.object({ projectId: projectIdSchema, reason: reasonSchema });
const reviewInput = z.object({ projectId: projectIdSchema, revisionId: projectIdSchema });

/** New draft revision R(n+1), prefilled from the current one. The current revision stays in effect meanwhile. */
export async function startRevision(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  const input = revisionInput.safeParse(raw);
  if (!input.success) return fromZod(input.error);
  if (!can(user, "requestForm", "edit")) return fail(NO_PERMISSION);
  const project = await getProject(user, input.data.projectId);
  if (!project) notFound();
  if (!project.latest.submittedAt) redirect(`/fillForm/${project.id}`); // a draft is already open
  if (project.form.status !== "AWAITING_SIGNATURES" && project.form.status !== "SIGNED") {
    return fail(project.form.status === "REVISION_PENDING_APPROVAL" ? "A revision is already waiting for approval." : "This request can't be revised now.");
  }
  if (project.stage === "LOCKED" || project.stage === "CANCELLED" || !project.current) return fail("This request can't be revised now.");
  const source = project.current;
  const revisionNo = project.latest.revisionNo + 1;

  const result = await attempt(async () => {
    await inTx(async (tx) => {
      const current = await lockRequest(tx, project.form.id);
      if (!current || current.stage === "LOCKED" || !["SIGNED", "AWAITING_SIGNATURES"].includes(current.status) ||
          current.currentRevisionId !== source.id) throw new ActionError("This request changed. Reload the page and try again.");
      await tx.requestRevision.create({
        data: {
          requestFormId: project.form.id,
          revisionNo,
          schemaVersion: SCHEMA_VERSION,
          data: json(readDraft(source.data)),
          reason: input.data.reason,
          createdById: user.id,
        },
      });
      await tx.project.update({ where: { id: project.id }, data: { updatedAt: new Date() } });
      await audit(tx, ctx, "REQUEST_REVISION_STARTED", project.id, { revisionNo, reason: input.data.reason, from: source.revisionNo });
    });
    return { ok: true as const };
  });
  if (!result.ok) return result;
  refresh(project.id);
  redirect(`/fillForm/${project.id}`);
}

/** The submission waiting for `user`'s decision, or why there isn't one. */
async function pendingRevision(user: SessionUser, projectId: string, revisionId: string) {
  if (!can(user, "requestForm", "approve")) return "Only the QC Head and admins can review requests.";
  const project = await getProject(user, projectId);
  if (!project) return NOT_FOUND;
  if (project.form.status !== "REVISION_PENDING_APPROVAL") return "Nothing is waiting for approval on this request.";
  const rev = project.latest;
  if (rev.id !== revisionId || !rev.submittedAt || rev.approvedAt || rev.rejectedAt) return "This revision is no longer waiting for approval.";
  const step = approvalStep(rev);
  if (step !== user.role) return step === "QC_HEAD" ? "The QC Head has to approve this first." : "The QC Head already approved this. It's waiting for an admin.";
  return { project, rev: { ...rev, submittedAt: rev.submittedAt }, step };
}

/** Records one step's decision under the request lock. Fails if the step was decided since `rev` was read. */
async function decideRevision(
  tx: Tx,
  formId: string,
  rev: { id: string; qcApprovedAt: Date | null },
  decision: Prisma.RequestRevisionUncheckedUpdateManyInput,
) {
  const current = await lockRequest(tx, formId);
  if (!current || current.status !== "REVISION_PENDING_APPROVAL" || current.stage === "LOCKED") {
    throw new ActionError("This revision is no longer waiting for approval.");
  }
  const { count } = await tx.requestRevision.updateMany({
    where: { id: rev.id, approvedAt: null, rejectedAt: null, qcApprovedAt: rev.qcApprovedAt },
    data: decision,
  });
  if (count !== 1) throw new ActionError("This revision was already reviewed. Reload the page.");
  return current;
}

/** QC Head: passes it to the admins. Admin: puts the revision in effect and emails the signatories. */
export async function approveRevision(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  const input = reviewInput.safeParse(raw);
  if (!input.success) return fail(NOT_FOUND);
  const found = await pendingRevision(user, input.data.projectId, input.data.revisionId);
  if (typeof found === "string") return fail(found);
  const { project, rev, step } = found;
  const label = revisionLabel(rev.revisionNo);
  const change = { entity: "RequestRevision", entityId: rev.id, status: "PENDING" } as const;

  if (step === "QC_HEAD") {
    const result = await attempt(async () => {
      await inTx(async (tx) => {
        const approved = { qcApprovedById: user.id, qcApprovedAt: new Date() };
        await decideRevision(tx, project.form.id, rev, approved);
        await tx.pendingChange.updateMany({ where: change, data: approved });
        await notify(tx, await userIdsInRole(tx, "ADMIN"), {
          title: `${label} of ${project.number} needs your approval`,
          body: `${project.customer.name}: approved by ${user.name}, QC Head.`,
          href: `/projects/${project.id}/request?rev=${rev.revisionNo}`,
        });
        await audit(tx, ctx, "REQUEST_REVISION_QC_APPROVED", project.id, { revisionNo: rev.revisionNo });
      });
      return { ok: true as const, message: `${label} approved. An admin reviews it next.` };
    });
    if (result.ok) refresh(project.id);
    return result;
  }

  const data = readDraft(rev.data);
  let links: PendingLink[] = [];
  const result = await attempt(async () => {
    links = await inTx(async (tx) => {
      const now = new Date();
      await decideRevision(tx, project.form.id, rev, { approvedById: user.id, approvedAt: now });
      await tx.requestForm.update({
        where: { id: project.form.id },
        data: { status: "AWAITING_SIGNATURES", currentRevisionId: rev.id, submittedAt: rev.submittedAt, signedAt: null },
      });
      await tx.pendingChange.updateMany({ where: change, data: { status: "APPROVED", reviewedById: user.id, reviewedAt: now } });
      const pending = await createSignatories(tx, rev.id, data.signatories);
      await tx.project.update({ where: { id: project.id }, data: denorm(data) });
      await notify(tx, [rev.createdById], {
        title: `${label} of ${project.number} was approved`,
        body: "It has been sent to the signatories.",
        href: `/projects/${project.id}/request`,
      });
      await audit(tx, ctx, "REQUEST_REVISION_APPROVED", project.id, { revisionNo: rev.revisionNo, signatories: pending.length });
      return pending;
    });
    return { ok: true as const, message: `${label} approved and sent for signature.` };
  });
  if (!result.ok) return result;
  const failed = await sendSignLinks(links, project.number);
  refresh(project.id);
  return failed ? { ok: true, message: `${label} approved. Some signing emails could not be sent. Use Resend link to try again.` } : result;
}

/** Either step can reject. The revision in effect stays; a rejected first submission reopens as a draft to correct. */
export async function rejectRevision(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  const input = reviewInput.extend({ note: reasonSchema }).safeParse(raw);
  if (!input.success) return fromZod(input.error);
  const found = await pendingRevision(user, input.data.projectId, input.data.revisionId);
  if (typeof found === "string") return fail(found);
  const { project, rev } = found;
  const { note } = input.data;
  const label = revisionLabel(rev.revisionNo);

  const result = await attempt(async () => {
    await inTx(async (tx) => {
      const now = new Date();
      const current = await decideRevision(tx, project.form.id, rev, { rejectedById: user.id, rejectedAt: now, rejectionNote: note });
      const inEffect = current.currentRevisionId;
      await tx.requestForm.update({
        where: { id: project.form.id },
        data: inEffect ? { status: current.signedAt ? "SIGNED" : "AWAITING_SIGNATURES" } : { status: "DRAFT", submittedAt: null },
      });
      if (!inEffect) {
        await tx.requestRevision.create({
          data: {
            requestFormId: project.form.id,
            revisionNo: rev.revisionNo + 1,
            schemaVersion: SCHEMA_VERSION,
            data: json(readDraft(rev.data)),
            reason: `${label} was rejected: ${note}`,
            createdById: rev.createdById,
          },
        });
      }
      await tx.pendingChange.updateMany({
        where: { entity: "RequestRevision", entityId: rev.id, status: "PENDING" },
        data: { status: "REJECTED", reviewedById: user.id, reviewedAt: now, reviewNote: note },
      });
      await notify(tx, [rev.createdById], {
        title: `${label} of ${project.number} was rejected`,
        body: note,
        href: `/projects/${project.id}/request?rev=${rev.revisionNo}`,
      });
      await audit(tx, ctx, "REQUEST_REVISION_REJECTED", project.id, { revisionNo: rev.revisionNo, note });
    });
    return { ok: true as const, message: `${label} rejected. The requester has been notified.` };
  });
  if (result.ok) refresh(project.id);
  return result;
}

// ─── Cancel & signatures ─────────────────────────────────────────────────────

/** Cancels the request and the project, until the QC Head approves it. Nothing is deleted; every revision stays viewable. */
export async function cancelRequest(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  const input = revisionInput.safeParse(raw);
  if (!input.success) return fromZod(input.error);
  if (!can(user, "requestForm", "edit")) return fail(NO_PERMISSION);
  const project = await getProject(user, input.data.projectId);
  if (!project) notFound();
  if (project.form.status === "CANCELLED" || project.stage === "CANCELLED") return fail("This request is already cancelled.");
  if (project.stage === "LOCKED") return fail("This project is locked and can't be cancelled.");

  const result = await attempt(async () => {
    await inTx(async (tx) => {
      const current = await lockRequest(tx, project.form.id);
      if (!current || current.status === "CANCELLED" || current.stage === "LOCKED" || current.customerId !== project.customerId) {
        throw new ActionError("This request can no longer be cancelled.");
      }
      // Read under the lock, so an approval made since the page loaded still blocks this.
      const rev = await tx.requestRevision.findFirstOrThrow({
        where: { requestFormId: project.form.id }, orderBy: { revisionNo: "desc" }, select: { id: true, qcApprovedAt: true, rejectedAt: true },
      });
      if (isPastCancelling(current, rev)) throw new ActionError("This request has been approved, so it can't be cancelled.");
      await tx.requestForm.update({ where: { id: project.form.id }, data: { status: "CANCELLED" } });
      if (current.status === "REVISION_PENDING_APPROVAL") {
        await tx.pendingChange.updateMany({
          where: { entity: "RequestRevision", entityId: rev.id, status: "PENDING" },
          data: { status: "REJECTED", reviewedById: user.id, reviewedAt: new Date(), reviewNote: input.data.reason },
        });
      }
      await tx.project.update({ where: { id: project.id }, data: { stage: "CANCELLED", cancelledReason: input.data.reason } });
      await audit(tx, ctx, "REQUEST_CANCELLED", project.id, { reason: input.data.reason, from: current.status });
    });
    return { ok: true as const, message: "Request cancelled." };
  });
  if (result.ok) refresh(project.id);
  return result;
}

/** Omsons users only: a fresh 72-hour link for one signatory who hasn't signed yet. */
export async function resendSignatureLink(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await session();
  const id = z.string().min(1).max(64).safeParse((raw as { signatoryId?: unknown } | null)?.signatoryId);
  if (!id.success) return fail(NOT_FOUND);
  if (user.role === "CUSTOMER" || !can(user, "requestForm", "edit")) return fail("Only Omsons staff can resend signing links.");
  const s = await db.signatory.findUnique({
    where: { id: id.data },
    include: { requestRevision: { select: { revisionNo: true, requestForm: { select: { projectId: true } } } } },
  });
  const project = s && (await getProject(user, s.requestRevision.requestForm.projectId));
  if (!s || !project) notFound();
  if (s.otpVerifiedAt) return fail(`${s.name} has already signed.`);
  if (!isSigningOpen(project.form) || project.form.currentRevisionId !== s.requestRevisionId || project.stage === "LOCKED") {
    return fail("This revision isn't waiting for signatures.");
  }
  const result = await attempt(async () => inTx(async (tx) => {
    const current = await lockRequest(tx, project.form.id);
    if (!current || !isSigningOpen(current) || current.stage === "LOCKED" || current.currentRevisionId !== s.requestRevisionId ||
        await tx.signatory.count({ where: { id: s.id, otpVerifiedAt: { not: null } } })) {
      throw new ActionError("This signatory no longer needs a link.");
    }
    const token = await issueSignToken(tx, s.id);
    await audit(tx, ctx, "SIGN_LINK_RESENT", project.id, { signatoryId: s.id, email: s.email, revisionNo: s.requestRevision.revisionNo });
    return { ok: true as const, token };
  }));
  if (!result.ok) return result;
  const failed = await sendSignLinks([{ to: { name: s.name, email: s.email }, token: result.token }], project.number);
  if (failed) return fail("The signing email couldn’t be sent. Try resending the link.");
  return { ok: true, message: `New signing link sent to ${s.email}.` };
}

// ─── Options & files ─────────────────────────────────────────────────────────

/** Adds a choice (e.g. a membrane type) everyone sees from now on. Returns the stored value. */
export async function addCustomOption(raw: unknown): Promise<{ ok: true; value: string } | Fail> {
  const { user, ctx } = await session();
  if (!can(user, "requestForm", "edit")) return fail(NO_PERMISSION);
  const input = customOptionSchema.safeParse(raw);
  if (!input.success) return { ok: false, error: input.error.issues[0]?.message ?? "Enter a name." };
  const { field, value } = input.data;
  const builtIn = MEMBRANE_TYPES.find((m) => m.toLowerCase() === value.toLowerCase());
  if (builtIn) return { ok: true, value: builtIn };
  return inTx(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${field}, 0))`;
    const existing = await tx.customOption.findFirst({ where: { field, value: { equals: value, mode: "insensitive" } } });
    if (existing) return { ok: true as const, value: existing.value };
    const option = await tx.customOption.create({ data: { field, value, createdById: user.id } });
    await tx.auditLog.create({ data: { ...ctx, action: "CUSTOM_OPTION_ADDED", entity: "CustomOption", entityId: option.id, meta: { field, value } } });
    return { ok: true as const, value };
  });
}

/** Stores an attachment for the open draft. Type and size limit are checked here, from the bytes. */
export async function uploadRequestFile(formData: FormData): Promise<{ ok: true; file: FileRef } | Fail> {
  const { user, ctx } = await session();
  const kind = formData.get("kind");
  if (kind !== "manufacturing" && kind !== "disposition" && kind !== "signature") return fail("Unknown attachment.");
  const projectId = formData.get("projectId");
  if (projectId !== null && (typeof projectId !== "string" || projectId.length > 64)) return fail(NOT_FOUND);
  if (!can(user, "requestForm", projectId ? "edit" : "create")) return fail(NO_PERMISSION);
  const found = projectId ? await editableDraft(user, projectId) : null;
  if (typeof found === "string") return fail(found);
  if (!found) {
    const requested = user.role === "CUSTOMER" ? user.customerId : formData.get("customerId");
    const customerId = projectIdSchema.safeParse(requested);
    const customer = customerId.success && await db.customer.findFirst({
      where: { AND: [await customerScopeWhere(user), { id: customerId.data, status: "ACTIVE" }] },
      select: { id: true },
    });
    if (!customer) return fail("Choose an active customer before attaching a file.");
  }

  const file = formData.get("file");
  const spec = UPLOAD_KINDS[kind];
  if (!(file instanceof File) || file.size === 0) return fail("Choose a file to upload.");
  if (file.size > maxUploadBytes(kind)) {
    return fail(kind === "signature" ? "Signature images can be up to 2 MB. Use a smaller image and try again." : "Files can be up to 100 MB. Compress it or split it and try again.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffMime(bytes, spec.mimes as readonly AllowedMime[]);
  const extensions: Record<AllowedMime, string[]> = {
    "application/pdf": [".pdf"],
    "application/msword": [".doc"],
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
    "image/png": [".png"],
    "image/jpeg": [".jpg", ".jpeg"],
  };
  if (!mime || !extensions[mime].some((x) => file.name.toLowerCase().endsWith(x))) {
    return fail(`Upload a ${spec.label} file.`);
  }

  const storageKey = newStorageKey(mime);
  await storage.put(storageKey, bytes, mime); // ponytail: a failed DB write below leaves an orphan file; sweep by storageKey if it matters
  const result = await attempt(async () => inTx(async (tx) => {
    if (found) {
      const current = await lockRequest(tx, found.project.form.id);
      if (!current || current.stage === "LOCKED" || current.status === "CANCELLED" ||
          current.customerId !== found.project.customerId ||
          await tx.requestRevision.count({ where: { id: found.rev.id, submittedAt: { not: null } } })) {
        throw new ActionError("This draft is no longer editable.");
      }
    }
    const f = await tx.uploadedFile.create({
      data: {
        storageKey,
        originalName: file.name.slice(0, 255) || "attachment",
        mimeType: mime,
        size: file.size,
        uploadedById: user.id,
        requestFormId: found?.project.form.id,
        requestAttachmentKind: kind,
      },
    });
    if (found) await audit(tx, ctx, "REQUEST_FILE_UPLOADED", found.project.id, { fileId: f.id, kind, name: f.originalName, size: f.size });
    return { ok: true as const, file: { id: f.id, name: f.originalName, size: f.size } };
  }));
  return result;
}

// ─── Public signing page (/sign/[token]) — no session; the token is the credential ──

const TOKEN_ERRORS = {
  invalid: "This signing link isn't valid. Open the whole link from your email.",
  expired: "This link has expired. Ask Omsons to send you a new one.",
  closed: "This request is no longer waiting for your signature. It may have been revised or cancelled.",
  signed: "You've already signed this request.",
} as const;

export async function sendSignCode(token: string): Promise<ActionResult> {
  const check = await checkSignToken(String(token));
  if (!check.ok) return fail(TOKEN_ERRORS[check.reason]);
  const s = check.ctx.signatory;
  const project = s.requestRevision.requestForm.project;
  const sent = await sendOtp(check.ctx);
  if (!sent.ok) return sent;
  await db.auditLog.create({
    data: { ...requestContext(await headers()), action: "SIGN_CODE_SENT", entity: "Project", entityId: project.id, meta: { signatoryId: s.id } },
  });
  return { ok: true, message: `We've emailed a 6-digit code to ${s.email}. It expires in 10 minutes.` };
}

export async function signWithCode(raw: unknown): Promise<ActionResult> {
  const input = z.object({ token: z.string().max(200), code: z.string().trim().max(20) }).safeParse(raw);
  if (!input.success) return fail("Enter the 6-digit code from your email.");
  const check = await checkSignToken(input.data.token);
  if (!check.ok) return fail(TOKEN_ERRORS[check.reason]);
  const code = input.data.code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { ok: false, fieldErrors: { code: "Enter the 6-digit code from your email." } };

  const signed = await signWithOtp(check.ctx, code, requestContext(await headers()));
  const codeError = (message: string): Fail => ({ ok: false, fieldErrors: { code: message } });
  if (signed.result !== "ok") {
    if (signed.result === "closed") return fail(TOKEN_ERRORS.closed);
    if (signed.result === "none") return codeError("Send yourself a code first.");
    if (signed.result === "expired") return codeError("This code has expired. Send a new one.");
    if (signed.result === "locked") return codeError("Too many wrong tries. Send a new code.");
    return codeError(`That code isn't right. ${signed.attemptsLeft} ${signed.attemptsLeft === 1 ? "try" : "tries"} left.`);
  }

  refresh(check.ctx.signatory.requestRevision.requestForm.projectId);
  return { ok: true, message: signed.allSigned ? "Signed. Everyone has now signed this request." : "Signed. Thank you." };
}

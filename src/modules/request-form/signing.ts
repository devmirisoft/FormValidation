// Signatory links and OTPs. Server-only (not a "use server" file: none of this is callable from the browser;
// the public sign page goes through sendSignCode / signWithCode in actions.ts, which check the token first).
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { Prisma, ProjectStage, RequestStatus } from "@/src/generated/prisma/client";
import { db } from "@/src/lib/db";
import { sendSignCodeEmail, sendSignatureRequestEmail } from "@/src/lib/mailer";
import { storage } from "@/src/lib/storage";
import type { RequestDraft } from "./schema";

const LINK_TTL_MS = 72 * 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_RESENDS_PER_HOUR = 3;
const HOUR_MS = 60 * 60 * 1000;

type Tx = Prisma.TransactionClient;

const sha256 = (raw: string) => createHash("sha256").update(raw).digest("hex");

/** Keyed hash: a 6-digit code has too few values for a plain hash to protect it if the table leaks. */
function otpHash(signatoryId: string, code: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(`${signatoryId}:${code}`).digest("hex");
}

/** Interactive transaction with room for several round trips: the DB is remote, so Prisma's 5 s default is too tight. */
export const inTx = <T>(fn: (tx: Tx) => Promise<T>) => db.$transaction(fn, { timeout: 20_000, maxWait: 10_000 });

export async function lockRequest(tx: Tx, id: string) {
  const [request] = await tx.$queryRaw<{
    status: RequestStatus;
    currentRevisionId: string | null;
    signedAt: Date | null;
    customerId: string;
    stage: ProjectStage;
  }[]>`SELECT f.status, f."currentRevisionId", f."signedAt", p."customerId", p.stage
      FROM "RequestForm" f JOIN "Project" p ON p.id = f."projectId"
      WHERE f.id = ${id} FOR UPDATE OF f, p`;
  return request;
}

function newToken() {
  const raw = randomBytes(32).toString("base64url");
  return { raw, row: { tokenHash: sha256(raw), expiresAt: new Date(Date.now() + LINK_TTL_MS) } };
}

/** A new 72-hour link for the signatory; their older unused links stop working. Returns the raw token. */
export async function issueSignToken(tx: Tx, signatoryId: string): Promise<string> {
  const t = newToken();
  const now = new Date();
  await tx.signToken.updateMany({ where: { signatoryId, usedAt: null, expiresAt: { gt: now } }, data: { expiresAt: now } });
  await tx.signToken.create({ data: { signatoryId, ...t.row } });
  return t.raw;
}

/** Creates the revision's signatories from its submitted data and issues each a link. Send with sendSignLinks after commit. */
export async function createSignatories(
  tx: Tx,
  revisionId: string,
  list: { name: string | null; designation: string | null; email: string | null; contactId: string | null }[],
): Promise<PendingLink[]> {
  const links: PendingLink[] = [];
  for (const [i, s] of list.entries()) {
    const t = newToken();
    const row = await tx.signatory.create({
      data: {
        requestRevisionId: revisionId,
        order: i + 1,
        name: s.name ?? "",
        designation: s.designation ?? "",
        email: s.email ?? "",
        contactId: s.contactId,
        tokens: { create: t.row },
      },
    });
    links.push({ to: { name: row.name, email: row.email }, token: t.raw });
  }
  return links;
}

export type PendingLink = { to: { name: string; email: string }; token: string };

export async function sendSignLinks(links: PendingLink[], requestNo: string): Promise<number> {
  let failed = 0;
  for (const link of links) {
    try {
      await sendSignatureRequestEmail(link.to, link.token, requestNo);
    } catch {
      failed += 1;
      console.error(`[mailer] Signing email failed for request ${requestNo}`);
    }
  }
  return failed;
}

/** Signature images by file id, embedded as data URLs: the public signing page has no session for /api/uploads. */
export async function embedSignatures(formId: string, data: RequestDraft): Promise<Map<string, string>> {
  const ids = data.signatories.flatMap((s) => (s.signature ? [s.signature.id] : []));
  if (!ids.length) return new Map();
  const files = await db.uploadedFile.findMany({
    where: { id: { in: ids }, requestFormId: formId, requestAttachmentKind: "signature" },
    select: { id: true, mimeType: true, storageKey: true },
  });
  return new Map(await Promise.all(files.map(async (f): Promise<[string, string]> =>
    [f.id, `data:${f.mimeType};base64,${Buffer.from(await storage.get(f.storageKey)).toString("base64")}`])));
}

export function isSigningOpen(form: { status: RequestStatus; signedAt: Date | null }) {
  return !form.signedAt && (form.status === "AWAITING_SIGNATURES" || form.status === "REVISION_PENDING_APPROVAL");
}

export type SignContext = NonNullable<Awaited<ReturnType<typeof findToken>>>;
export type TokenCheck =
  | { ok: true; ctx: SignContext }
  | { ok: false; reason: "invalid" | "expired" | "closed" }
  | { ok: false; reason: "signed"; ctx: SignContext };

function findToken(raw: string) {
  return db.signToken.findUnique({
    where: { tokenHash: sha256(raw) },
    include: {
      signatory: {
        include: {
          requestRevision: {
            include: {
              signatories: { orderBy: { order: "asc" } },
              requestForm: { include: { project: { include: { customer: { select: { name: true } } } } } },
            },
          },
        },
      },
    },
  });
}

/** What a raw link token may do: sign, or why not. */
export async function checkSignToken(raw: string): Promise<TokenCheck> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(raw)) return { ok: false, reason: "invalid" };
  const ctx = await findToken(raw);
  if (!ctx) return { ok: false, reason: "invalid" };
  if (ctx.expiresAt <= new Date()) return { ok: false, reason: "expired" };
  if (ctx.usedAt && ctx.signatory.otpVerifiedAt) return { ok: false, reason: "signed", ctx };
  if (ctx.usedAt) return { ok: false, reason: "expired" };
  const form = ctx.signatory.requestRevision.requestForm;
  if (!isSigningOpen(form) || form.project.stage === "LOCKED" || form.currentRevisionId !== ctx.signatory.requestRevisionId) {
    return { ok: false, reason: "closed" };
  }
  return { ok: true, ctx };
}

/** Recheck the token while holding the same lock used by cancellation and revision changes. */
async function activeSignToken(tx: Tx, ctx: SignContext) {
  const s = ctx.signatory;
  const form = await lockRequest(tx, s.requestRevision.requestForm.id);
  if (!form || !isSigningOpen(form) || form.currentRevisionId !== s.requestRevisionId || form.stage === "LOCKED") return null;
  const active = await tx.signToken.findFirst({
    where: { id: ctx.id, usedAt: null, expiresAt: { gt: new Date() }, signatory: { otpVerifiedAt: null } },
    select: { id: true },
  });
  return active ? form : null;
}

/** Reserve the initial code and at most three resends per rolling hour, even under concurrent sends. */
export async function sendOtp(ctx: SignContext): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = ctx.signatory;
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const reserved = await inTx(async (tx) => {
    if (!await activeSignToken(tx, ctx)) return { ok: false as const, error: "This signing link is no longer active." };
    const now = Date.now();
    const initial = await tx.otp.findFirst({
      where: { signatoryId: s.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    });
    if (initial) {
      const resends = await tx.otp.findMany({
        where: { signatoryId: s.id, id: { not: initial.id }, createdAt: { gt: new Date(now - HOUR_MS) } },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true },
      });
      if (resends.length >= OTP_MAX_RESENDS_PER_HOUR) {
        const minutes = Math.max(1, Math.ceil((resends[0].createdAt.getTime() + HOUR_MS - now) / 60_000));
        return { ok: false as const, error: `You've requested ${OTP_MAX_RESENDS_PER_HOUR} new codes in the last hour. Try again in ${minutes} min.` };
      }
    }
    const otp = await tx.otp.create({
      data: { signatoryId: s.id, codeHash: otpHash(s.id, code), expiresAt: new Date(now + OTP_TTL_MS) },
      select: { id: true },
    });
    return { ok: true as const, id: otp.id };
  });
  if (!reserved.ok) return reserved;
  try {
    await sendSignCodeEmail({ name: s.name, email: s.email }, code, s.requestRevision.requestForm.project.number);
    return { ok: true };
  } catch {
    await db.otp.update({ where: { id: reserved.id }, data: { consumedAt: new Date() } });
    return { ok: false, error: "The code couldn’t be emailed. Try again or contact Omsons." };
  }
}

type OtpResult = "wrong" | "expired" | "locked" | "none" | "closed";

/** Verify and record in a single transaction so consuming a code and signing cannot get out of sync. */
export async function signWithOtp(
  ctx: SignContext,
  code: string,
  meta: { ip: string | null; userAgent: string | null },
): Promise<{ result: "ok"; allSigned: boolean } | { result: OtpResult; attemptsLeft?: number }> {
  const s = ctx.signatory;
  const rev = s.requestRevision;
  const form = rev.requestForm;
  return inTx(async (tx) => {
    const current = await activeSignToken(tx, ctx);
    if (!current) return { result: "closed" };
    const now = new Date();
    const otp = await tx.otp.findFirst({ where: { signatoryId: s.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
    if (!otp || otp.consumedAt) return { result: "none" };
    if (otp.expiresAt <= now) return { result: "expired" };
    if (otp.attempts >= OTP_MAX_ATTEMPTS) return { result: "locked" };
    const attemptsLeft = OTP_MAX_ATTEMPTS - otp.attempts - 1;
    const correct = timingSafeEqual(Buffer.from(otpHash(s.id, code)), Buffer.from(otp.codeHash));
    await tx.otp.update({
      where: { id: otp.id },
      data: { attempts: { increment: 1 }, consumedAt: correct ? now : null },
    });
    if (!correct) return { result: attemptsLeft > 0 ? "wrong" : "locked", attemptsLeft };
    const { count } = await tx.signatory.updateMany({
      where: { id: s.id, otpVerifiedAt: null },
      data: { otpVerifiedAt: now, signedIp: meta.ip, signedUserAgent: meta.userAgent },
    });
    if (count !== 1) throw new Error("Signatory changed while verifying the code");
    await tx.signToken.update({ where: { id: ctx.id }, data: { usedAt: now } });
    const remaining = await tx.signatory.count({ where: { requestRevisionId: rev.id, otpVerifiedAt: null } });
    await tx.auditLog.create({
      data: {
        action: "REQUEST_SIGNED",
        entity: "Project",
        entityId: form.projectId,
        meta: { signatoryId: s.id, name: s.name, email: s.email, revisionNo: rev.revisionNo, verifiedBy: "email OTP" },
        ...meta,
      },
    });
    if (remaining === 0) {
      await tx.requestForm.update({
        where: { id: form.id },
        data: { status: current.status === "REVISION_PENDING_APPROVAL" ? current.status : "SIGNED", signedAt: now },
      });
      await tx.auditLog.create({
        data: { action: "REQUEST_FULLY_SIGNED", entity: "Project", entityId: form.projectId, meta: { revisionNo: rev.revisionNo } },
      });
    }
    return { result: "ok", allSigned: remaining === 0 };
  });
}

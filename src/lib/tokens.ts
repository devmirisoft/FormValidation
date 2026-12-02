import { createHash, randomBytes } from "node:crypto";
import type { AuthTokenType, Prisma } from "../generated/prisma/client";
import { db } from "./db";

const TTL_MS: Record<AuthTokenType, number> = {
  INVITE: 72 * 60 * 60 * 1000,
  RESET: 30 * 60 * 1000,
};
// Invites activate INVITED users; resets are only for ACTIVE ones.
const REQUIRED_STATUS = { INVITE: "INVITED", RESET: "ACTIVE" } as const;

const sha256 = (raw: string) => createHash("sha256").update(raw).digest("hex");

/** Issues a single-use token and returns the raw value for the link. Older unused tokens of the same type are dropped. */
export async function createToken(userId: string, type: AuthTokenType): Promise<string> {
  const raw = randomBytes(32).toString("base64url");
  await db.$transaction([
    db.authToken.deleteMany({ where: { userId, type, usedAt: null } }),
    db.authToken.create({
      data: { userId, type, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + TTL_MS[type]) },
    }),
  ]);
  return raw;
}

/** Looks a token up without using it (for rendering the form). */
export async function findValidToken(raw: string, type: AuthTokenType) {
  const token = await db.authToken.findUnique({
    where: { tokenHash: sha256(raw) },
    select: {
      type: true,
      usedAt: true,
      expiresAt: true,
      user: { select: { id: true, username: true, email: true, name: true, status: true } },
    },
  });
  if (!token || token.type !== type || token.usedAt || token.expiresAt <= new Date()) return null;
  if (token.user.status !== REQUIRED_STATUS[type]) return null;
  return token.user;
}

/** Atomically marks the token used. Returns its userId, or null if it was invalid, expired or already used. */
export async function consumeToken(
  raw: string,
  type: AuthTokenType,
  tx: Prisma.TransactionClient = db,
): Promise<string | null> {
  const tokenHash = sha256(raw);
  const { count } = await tx.authToken.updateMany({
    where: { tokenHash, type, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (count !== 1) return null;
  const token = await tx.authToken.findUnique({ where: { tokenHash }, select: { userId: true } });
  return token?.userId ?? null;
}

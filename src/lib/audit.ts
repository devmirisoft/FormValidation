import type { Prisma } from "../generated/prisma/client";
import { db } from "./db";

export type AuditEntry = {
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  meta?: Prisma.InputJsonValue;
  ip?: string | null;
  userAgent?: string | null;
};

/** Writes an audit row. Never throws: a logging failure must not break the action being logged. */
export async function log(entry: AuditEntry): Promise<void> {
  try {
    await db.auditLog.create({ data: entry });
  } catch (error) {
    console.error("[audit] failed to write", entry.action, error);
  }
}

/** Client IP and user agent from request headers. */
export function requestContext(headers: Headers): { ip: string | null; userAgent: string | null } {
  // ponytail: trusts the first X-Forwarded-For hop; behind a known proxy chain, take the hop your proxy appends.
  const ip = headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || null;
  return { ip, userAgent: headers.get("user-agent")?.slice(0, 512) ?? null };
}

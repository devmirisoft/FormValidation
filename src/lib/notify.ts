import type { Prisma, Role } from "../generated/prisma/client";
import { sendNoticeEmail } from "./mailer";

export type Notice = { title: string; body?: string | null; href: string };
export type PendingEmail = Notice & { to: { name: string; email: string } };

/**
 * In-app notifications, written inside the caller's transaction so they appear only if it commits.
 * Returns the emails to send once it has: pass them to sendEmails() after the transaction.
 */
export async function notify(tx: Prisma.TransactionClient, userIds: (string | null | undefined)[], n: Notice): Promise<PendingEmail[]> {
  const ids = [...new Set(userIds.filter((x): x is string => !!x))];
  if (!ids.length) return [];
  const users = await tx.user.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: { id: true, name: true, email: true } });
  await tx.notification.createMany({ data: users.map((u) => ({ userId: u.id, title: n.title, body: n.body ?? null, href: n.href })) });
  return users.map((u) => ({ ...n, to: { name: u.name, email: u.email } }));
}

/** Everyone active in a role, e.g. all admins when an approval reaches them. */
export async function userIdsInRole(tx: Prisma.TransactionClient, role: Role): Promise<string[]> {
  return (await tx.user.findMany({ where: { role, status: "ACTIVE" }, select: { id: true } })).map((u) => u.id);
}

/** Best effort: a mail failure never undoes the action; the in-app notification is already there. */
export async function sendEmails(list: PendingEmail[]): Promise<void> {
  for (const m of list) {
    try {
      await sendNoticeEmail(m.to, m.title, m.body ?? null, m.href);
    } catch (error) {
      console.error(`[mailer] notice "${m.title}" failed`, error);
    }
  }
}

"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { log, requestContext } from "@/src/lib/audit";
import { getCurrentUser, signIn, signOut } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { sendResetEmail } from "@/src/lib/mailer";
import { hash, validatePasswordStrength } from "@/src/lib/password";
import { resetRequestLimiter } from "@/src/lib/rate-limit";
import { consumeToken, createToken, findValidToken } from "@/src/lib/tokens";
import { loginSchema, passwordFormSchema, resetRequestSchema, safeCallbackUrl } from "./schema";

export type LoginState = { error: string | null };
export type ResetRequestState = { sent: boolean; error: string | null };
export type PasswordFormState = { error: string | null };

const GENERIC_LOGIN_ERROR = "Invalid username or password.";

function loginErrorMessage(code: string): string {
  if (code === "inactive") return "Your account is inactive. Contact Omsons.";
  const minutes = /^rate_limited:(\d+)$/.exec(code)?.[1];
  if (minutes) return `Too many attempts. Try again in ${minutes} minute${minutes === "1" ? "" : "s"}.`;
  return GENERIC_LOGIN_ERROR;
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    identifier: formData.get("identifier"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: GENERIC_LOGIN_ERROR };

  try {
    await signIn("credentials", {
      ...parsed.data,
      redirectTo: safeCallbackUrl(formData.get("callbackUrl")),
    });
  } catch (error) {
    if (error instanceof CredentialsSignin) return { error: loginErrorMessage(error.code) };
    if (error instanceof AuthError) return { error: GENERIC_LOGIN_ERROR };
    throw error; // the success redirect is thrown, so let it through
  }
  return { error: null };
}

export async function logout(): Promise<void> {
  const user = await getCurrentUser();
  if (user) {
    await log({ userId: user.id, action: "LOGOUT", entity: "User", entityId: user.id, ...requestContext(await headers()) });
  }
  await signOut({ redirectTo: "/login" });
}

export async function requestReset(_prev: ResetRequestState, formData: FormData): Promise<ResetRequestState> {
  const parsed = resetRequestSchema.safeParse({ identifier: formData.get("identifier") });
  if (!parsed.success) return { sent: false, error: parsed.error.issues[0]?.message ?? "Enter your username or email." };
  const { identifier } = parsed.data;
  const ctx = requestContext(await headers());

  // Same response whatever happens below, and the lookup/email run after it is sent, so neither
  // the message nor the timing says whether the account exists.
  const { allowed } = await resetRequestLimiter.hit(identifier);
  if (allowed) {
    after(async () => {
      try {
        const user = await db.user.findFirst({
          where: { status: "ACTIVE", OR: [{ username: identifier }, { email: identifier }] },
          select: { id: true, email: true, name: true },
        });
        if (!user) return;
        const raw = await createToken(user.id, "RESET");
        await sendResetEmail(user, raw);
        await log({ userId: user.id, action: "PASSWORD_RESET_REQUESTED", entity: "User", entityId: user.id, ...ctx });
      } catch (error) {
        console.error("[auth] reset request failed", error);
      }
    });
  }
  return { sent: true, error: null };
}

async function completePassword(type: "INVITE" | "RESET", formData: FormData): Promise<PasswordFormState> {
  const parsed = passwordFormSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  const { token, password } = parsed.data;
  const page = `/${type === "INVITE" ? "set" : "reset"}-password/${token}`;

  const user = await findValidToken(token, type);
  if (!user) redirect(page); // page re-checks the token and shows the expired view

  const failed = validatePasswordStrength(password, user);
  if (failed.length) return { error: `Password must meet every rule: ${failed.join(", ").toLowerCase()}.` };

  const passwordHash = await hash(password);
  const done = await db.$transaction(async (tx) => {
    const userId = await consumeToken(token, type, tx);
    if (userId !== user.id) return false;
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        sessionVersion: { increment: 1 }, // ends every existing session
        failedLoginCount: 0,
        lockedUntil: null,
        ...(type === "INVITE" ? { status: "ACTIVE" as const } : {}),
      },
    });
    return true;
  });
  if (!done) redirect(page);

  await log({
    userId: user.id,
    action: type === "INVITE" ? "PASSWORD_SET" : "PASSWORD_RESET",
    entity: "User",
    entityId: user.id,
    ...requestContext(await headers()),
  });
  redirect(`/login?status=${type === "INVITE" ? "password-set" : "password-reset"}`);
}

export async function setPassword(prev: PasswordFormState, formData: FormData): Promise<PasswordFormState> {
  return completePassword("INVITE", formData);
}

export async function resetPassword(prev: PasswordFormState, formData: FormData): Promise<PasswordFormState> {
  return completePassword("RESET", formData);
}

import NextAuth, { CredentialsSignin, type DefaultSession } from "next-auth";
import type {} from "@auth/core/jwt";
import Credentials from "next-auth/providers/credentials";
import { connection } from "next/server";
import type { Role, StaffLevel } from "../generated/prisma/client";
import { loginSchema, safeCallbackUrl } from "../modules/auth/schema";
import { log, requestContext } from "./audit";
import { db } from "./db";
import { verify, verifyAgainstDummy } from "./password";
import { loginLimiter } from "./rate-limit";

declare module "next-auth" {
  interface User {
    role: Role;
    staffLevel: StaffLevel | null;
    customerId: string | null;
    sessionVersion: number;
  }
  interface Session {
    user: {
      id: string;
      role: Role;
      staffLevel: StaffLevel | null;
      customerId: string | null;
      sessionVersion: number;
    } & DefaultSession["user"];
  }
}

// next-auth/jwt only re-exports this module, so augment the declaring one.
declare module "@auth/core/jwt" {
  interface JWT {
    userId?: string;
    role?: Role;
    staffLevel?: StaffLevel | null;
    customerId?: string | null;
    sessionVersion?: number;
    /** Last time (ms) the user row was re-checked. */
    checkedAt?: number;
  }
}

const SESSION_MAX_AGE_S = 8 * 60 * 60;
const RECHECK_MS = 60_000;
const LOCK_AFTER_FAILURES = 10;
const LOCK_MS = 30 * 60 * 1000;

/** Codes surface to the login form; never one that reveals whether an account exists. */
export class InvalidLogin extends CredentialsSignin {
  code = "invalid";
}
export class InactiveAccount extends CredentialsSignin {
  code = "inactive";
}
export class RateLimited extends CredentialsSignin {
  constructor(minutes: number) {
    super();
    this.code = `rate_limited:${minutes}`;
  }
}

async function authorize(raw: Partial<Record<string, unknown>>, request: Request) {
  const ctx = requestContext(request.headers);
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) throw new InvalidLogin();
  const { identifier, password } = parsed.data;

  const limiterKey = `${identifier}|${ctx.ip ?? "unknown"}`;
  const audit = (action: string, reason: string | null, userId?: string) =>
    log({ userId, action, entity: "User", entityId: userId, meta: { identifier, reason }, ...ctx });
  const fail = async (reason: string, userId?: string) => {
    await loginLimiter.hit(limiterKey);
    await audit("LOGIN_FAILED", reason, userId);
    return new InvalidLogin();
  };

  const limit = await loginLimiter.check(limiterKey);
  if (!limit.allowed) {
    await audit("LOGIN_FAILED", "rate_limited");
    throw new RateLimited(Math.max(1, Math.ceil(limit.retryAfterMs / 60_000)));
  }

  const user = await db.user.findFirst({ where: { OR: [{ username: identifier }, { email: identifier }] } });
  if (!user?.passwordHash) {
    await verifyAgainstDummy(password);
    throw await fail(user ? "no_password_set" : "unknown_user", user?.id);
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await verifyAgainstDummy(password);
    throw await fail("account_locked", user.id);
  }
  if (!(await verify(user.passwordHash, password))) {
    const { failedLoginCount } = await db.user.update({
      where: { id: user.id },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    const lock = failedLoginCount >= LOCK_AFTER_FAILURES;
    if (lock) {
      await db.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCK_MS) },
      });
    }
    throw await fail(lock ? "wrong_password_locked" : "wrong_password", user.id);
  }
  // Status is only revealed once the password is proven, so it can't be used to probe accounts.
  if (user.status === "INVITED") throw await fail("invited", user.id);
  if (user.status === "DEACTIVATED") {
    await audit("LOGIN_FAILED", "deactivated", user.id);
    throw new InactiveAccount();
  }

  await db.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
  });
  await loginLimiter.reset(limiterKey);
  await audit("LOGIN_SUCCESS", null, user.id);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    staffLevel: user.staffLevel,
    customerId: user.customerId,
    sessionVersion: user.sessionVersion,
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  pages: { signIn: "/login" },
  // JWT cookie is re-issued on each proxied request, so the 8h lifetime slides.
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_S },
  // HttpOnly + SameSite=Lax are Auth.js defaults; Secure (and the __Secure- prefix) in production.
  useSecureCookies: process.env.NODE_ENV === "production",
  providers: [
    Credentials({
      credentials: { identifier: {}, password: {} },
      authorize,
    }),
  ],
  callbacks: {
    // Every post-login redirect (server action or direct POST) goes through the same guard.
    redirect({ url, baseUrl }) {
      return `${baseUrl}${safeCallbackUrl(url.startsWith(baseUrl) ? url.slice(baseUrl.length) || "/" : url)}`;
    },
    async jwt({ token, user }) {
      if (user) {
        if (!user.id) return null;
        return {
          ...token,
          userId: user.id,
          role: user.role,
          staffLevel: user.staffLevel,
          customerId: user.customerId,
          sessionVersion: user.sessionVersion,
          checkedAt: Date.now(),
        };
      }
      if (!token.userId) return null;
      // Sessions minted before the rename lack customerId, even for internal roles. Reload them
      // before applying the current permission matrix or customer scope.
      if (token.customerId !== undefined && Date.now() - (token.checkedAt ?? 0) < RECHECK_MS) return token;

      // Deactivation and "log out everywhere" (sessionVersion++) take effect here.
      const current = await db.user.findUnique({
        where: { id: token.userId },
        select: { status: true, sessionVersion: true, role: true, staffLevel: true, customerId: true, name: true, email: true },
      });
      if (!current || current.status !== "ACTIVE" || current.sessionVersion !== token.sessionVersion) return null;
      return {
        ...token,
        name: current.name,
        email: current.email,
        role: current.role,
        staffLevel: current.staffLevel,
        customerId: current.customerId,
        checkedAt: Date.now(),
      };
    },
    session({ session, token }) {
      if (token.userId && token.role && token.sessionVersion !== undefined) {
        session.user = {
          ...session.user,
          id: token.userId,
          role: token.role,
          staffLevel: token.staffLevel ?? null,
          customerId: token.customerId ?? null,
          sessionVersion: token.sessionVersion,
        };
      }
      return session;
    },
  },
});

/** Current user for Server Components and actions, or null. */
export async function getCurrentUser() {
  await connection(); // session checks read the clock; keep them out of prerendering
  const session = await auth();
  return session?.user?.id ? session.user : null;
}

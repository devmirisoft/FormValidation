import { z } from "zod";

// Pure module: imported by client components for live feedback and by the server for enforcement.

export const DEFAULT_REDIRECT = "/dashboard";

/** Username or email: trimmed and lowercased before any lookup. */
export const identifierSchema = z
  .string({ error: "Enter your username or email." })
  .trim()
  .toLowerCase()
  .min(1, "Enter your username or email.")
  .max(254);

export const loginSchema = z.object({
  identifier: identifierSchema,
  // Upper bound keeps hashing cost bounded for hostile input.
  password: z.string().min(1).max(256),
});

export const resetRequestSchema = z.object({ identifier: identifierSchema });

export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Invalid link.");

export const passwordFormSchema = z
  .object({
    token: tokenSchema,
    password: z.string().min(1, "Enter a password.").max(256, "Use at most 256 characters."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match." });

export type PasswordIdentity = { username: string; email: string };

/** Password rules, as a checklist. */
export function passwordChecks(password: string, identity: PasswordIdentity) {
  const lower = password.toLowerCase();
  return [
    { id: "length", label: "At least 10 characters", ok: password.length >= 10 },
    { id: "letter", label: "At least one letter", ok: /\p{L}/u.test(password) },
    { id: "number", label: "At least one number", ok: /\p{N}/u.test(password) },
    {
      id: "identity",
      label: "Not the same as your username or email",
      ok: password.length > 0 && lower !== identity.username.toLowerCase() && lower !== identity.email.toLowerCase(),
    },
  ];
}

/** Only same-origin relative paths; anything else (//evil.com, https://…, /\evil) falls back to the dashboard. */
export function safeCallbackUrl(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return DEFAULT_REDIRECT;
  }
  try {
    const base = "http://internal.invalid";
    const url = new URL(value, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : DEFAULT_REDIRECT;
  } catch {
    return DEFAULT_REDIRECT;
  }
}

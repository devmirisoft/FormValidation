import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";
import { passwordChecks, type PasswordIdentity } from "../modules/auth/schema";

// Argon2id (library default) with OWASP's minimum recommended cost.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hash(password: string): Promise<string> {
  return argon2Hash(password, OPTIONS);
}

export async function verify(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await argon2Verify(passwordHash, password);
  } catch {
    return false; // malformed hash
  }
}

let dummy: Promise<string> | undefined;
/** Burns the same time as a real check, so unknown usernames aren't faster to reject. */
export async function verifyAgainstDummy(password: string): Promise<void> {
  dummy ??= hash("timing-equaliser-not-a-real-password-1");
  await verify(await dummy, password);
}

/** Returns the labels of the rules the password fails (empty = strong enough). */
export function validatePasswordStrength(password: string, identity: PasswordIdentity): string[] {
  return passwordChecks(password, identity)
    .filter((c) => !c.ok)
    .map((c) => c.label);
}

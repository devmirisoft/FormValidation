import { z } from "zod";
import { managerLevelFor, ROLES, STAFF_LEVELS, type Role, type StaffLevel } from "../../lib/permissions";

// Forms send "" for an empty select; treat it as "none".
const emptyToNull = (v: unknown) => (v === "" || v === undefined ? null : v);
const optionalId = z.preprocess(emptyToNull, z.string().min(1).nullable());

/**
 * Shape + single-row rules for creating or updating a user. Use `userSchema(lookup)` to also check
 * the reporting line; never write a user without it. The DB enforces the single-row rules as well.
 */
export const userInputSchema = z
  .object({
    /** Present when editing an existing user. */
    id: z.string().min(1).optional(),
    name: z.string().trim().min(1, "Enter a name.").max(120),
    // A handle, or (portal users) the user's own email address — see the superRefine below.
    username: z
      .string()
      .trim()
      .toLowerCase()
      .refine(
        (v) => /^[a-z0-9._-]{3,32}$/.test(v) || (v.length <= 254 && z.email().safeParse(v).success),
        "Use 3–32 letters, numbers, dots, dashes or underscores, or the user's email address.",
      ),
    email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
    role: z.enum(ROLES),
    staffLevel: z.preprocess(emptyToNull, z.enum(STAFF_LEVELS).nullable()).default(null),
    reportsToId: optionalId.default(null),
    dealerId: optionalId.default(null),
  })
  .superRefine((u, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    // Login matches "username OR email", so an email-shaped username must be this user's own email;
    // otherwise it could equal another user's email and make sign-in ambiguous.
    if (u.username.includes("@") && u.username !== u.email) issue("username", "An email username must match this user's email.");
    if (u.role === "STAFF") {
      if (!u.staffLevel) issue("staffLevel", "Choose a staff level (NSM, RSM, ASM or SM).");
      if (u.staffLevel === "NSM" && u.reportsToId) issue("reportsToId", "An NSM is the top of the hierarchy and doesn't report to anyone.");
      if (u.id && u.reportsToId === u.id) issue("reportsToId", "A user can't report to themselves.");
    } else {
      if (u.staffLevel) issue("staffLevel", "Only staff users have a staff level.");
      if (u.reportsToId) issue("reportsToId", "Only staff users report to a manager.");
    }
    if (u.role === "DEALER" && !u.dealerId) issue("dealerId", "Choose the dealer company for this user.");
    if (u.role !== "DEALER" && u.dealerId) issue("dealerId", "Only dealer users are linked to a dealer company.");
  });

export type UserInput = z.output<typeof userInputSchema>;

/** Loads the proposed manager: the DB in the app (staff/queries.ts), a map in tests. */
export type ManagerLookup = (id: string) => Promise<{ role: Role; staffLevel: StaffLevel | null } | null>;

/** Full validation for every user create/update: adds "reports to someone exactly one level up". */
export function userSchema(lookupManager: ManagerLookup) {
  return userInputSchema.superRefine(async (u, ctx) => {
    if (u.role !== "STAFF" || !u.staffLevel || !u.reportsToId) return;
    const expected = managerLevelFor(u.staffLevel);
    if (!expected) return; // NSM: already reported above
    const manager = await lookupManager(u.reportsToId);
    if (!manager || manager.role !== "STAFF" || manager.staffLevel !== expected) {
      ctx.addIssue({ code: "custom", path: ["reportsToId"], message: `An ${u.staffLevel} reports to an ${expected}.` });
    }
  });
}

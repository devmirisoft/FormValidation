import { z } from "zod";
import { Gender, MaritalStatus, Qualification, SalesRegion, StaffLevel, Warehouse } from "../../generated/prisma/enums";
import { managerFor, ROLES, type Role } from "../../lib/permissions";
import { CITIES_BY_STATE } from "../../lib/territory";

// Forms send "" for an empty select; treat it as "none".
const emptyToNull = (v: unknown) => (v === "" || v === undefined ? null : v);
const optionalId = z.preprocess(emptyToNull, z.string().min(1).nullable());
const optionalEnum = <T extends Record<string, string>>(e: T) => z.preprocess(emptyToNull, z.enum(e).nullable()).default(null);
// Optional free text: trimmed, blank stored as null.
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() || null : (v ?? null)), z.string().max(max).nullable()).default(null);
// Optional 10-digit number; spaces and dashes are dropped.
const phone = z
  .preprocess(
    (v) => (typeof v === "string" ? v.replace(/[\s-]/g, "") || null : (v ?? null)),
    z.string().regex(/^[0-9]{10}$/, "Enter a 10-digit number.").nullable(),
  )
  .default(null);
const names = z.array(z.string().max(120)).max(500).default([]);

/** Today minus 18 years as YYYY-MM-DD: anyone born after this is under 18. */
export function adultCutoff(today = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${today.getFullYear() - 18}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
}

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
    staffLevel: optionalEnum(StaffLevel),
    reportsToId: optionalId.default(null),
    customerId: optionalId.default(null),
    // Location: a city of the state, both from public/data/places.json (checked below).
    city: optionalText(100),
    state: optionalText(100),
    gender: optionalEnum(Gender),
    phone,
    alternatePhone: phone,
    emergencyPhone1: phone,
    emergencyPhone2: phone,
    dateOfBirth: z.preprocess(emptyToNull, z.iso.date("Enter a valid date.").nullable()).default(null),
    permanentAddress: optionalText(1000),
    localAddress: optionalText(1000),
    nationality: optionalText(100),
    maritalStatus: optionalEnum(MaritalStatus),
    qualification: optionalEnum(Qualification),
    // Territory: shape only here. Which apply to which level, and against what, is modules/staff/territory.ts.
    region: optionalEnum(SalesRegion),
    territoryStates: names,
    territoryCities: names,
    warehouse: optionalEnum(Warehouse),
    linkedRsmIds: z.array(z.string().min(1)).max(50, "Link at most 50 RSMs.").default([]),
  })
  .superRefine((u, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (u.dateOfBirth && u.dateOfBirth > adultCutoff()) issue("dateOfBirth", "They must be at least 18 years old.");
    if (u.dateOfBirth && u.dateOfBirth < "1900-01-01") issue("dateOfBirth", "Check the year.");
    if (u.state && !CITIES_BY_STATE.has(u.state)) issue("state", "Choose a state from the list.");
    else if (u.city && !CITIES_BY_STATE.get(u.state ?? "")?.includes(u.city)) issue("city", "Choose a city in the chosen state.");
    // Login matches "username OR email", so an email-shaped username must be this user's own email;
    // otherwise it could equal another user's email and make sign-in ambiguous.
    if (u.username.includes("@") && u.username !== u.email) issue("username", "An email username must match this user's email.");
    if (u.role === "STAFF") {
      if (!u.staffLevel) issue("staffLevel", "Choose a staff level.");
    } else if (u.staffLevel) {
      issue("staffLevel", "Only staff users have a staff level.");
    }
    if (u.reportsToId && (u.role === "ADMIN" || u.role === "CUSTOMER")) issue("reportsToId", "Admins and customer users don't report to anyone.");
    if (u.id && u.reportsToId === u.id) issue("reportsToId", "A user can't report to themselves.");
    if (u.role === "CUSTOMER" && !u.customerId) issue("customerId", "Choose the customer company for this user.");
    if (u.role !== "CUSTOMER" && u.customerId) issue("customerId", "Only customer users are linked to a customer company.");
  });

export type UserInput = z.output<typeof userInputSchema>;

/** Loads the proposed manager: the DB in the app (staff/queries.ts), a map in tests. */
export type ManagerLookup = (id: string) => Promise<{ role: Role; staffLevel: StaffLevel | null } | null>;

/**
 * Full validation for every user create/update: adds "a manager given in the input is the right one"
 * (permissions.ts managerFor). In the app, resolveTerritory (territory.ts) then makes the manager required.
 */
export function userSchema(lookupManager: ManagerLookup) {
  return userInputSchema.superRefine(async (u, ctx) => {
    const expected = u.reportsToId ? managerFor(u.role, u.staffLevel) : null;
    if (!u.reportsToId || !expected) return; // no manager, or one that's already rejected above
    const manager = await lookupManager(u.reportsToId);
    if (!manager || manager.role !== expected.role || manager.staffLevel !== expected.staffLevel) {
      const who = u.role === "QC_HEAD" ? "The QC Head" : `An ${u.staffLevel}`;
      const boss = expected.role === "ADMIN" ? "an admin" : `an ${expected.staffLevel}`;
      ctx.addIssue({ code: "custom", path: ["reportsToId"], message: `${who} reports to ${boss}.` });
    }
  });
}

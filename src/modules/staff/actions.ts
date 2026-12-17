"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma, SalesRegion } from "@/src/generated/prisma/client";
import { log, requestContext } from "@/src/lib/audit";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { sendInviteEmail } from "@/src/lib/mailer";
import { CITIES_BY_STATE, REGION_LABELS, STATE_NAMES } from "@/src/lib/territory";
import { createToken } from "@/src/lib/tokens";
import { attachSkippedReports, findManager, territoryLookup } from "./queries";
import { userSchema } from "./schema";
import { resolveTerritory } from "./territory";

/** Only failures come back from saveStaff: success redirects to the staff list. */
export type StaffActionResult = { ok: false; error: string; fieldErrors?: Record<string, string> };
export type RegionsResult = { ok: true; message: string } | StaffActionResult;

const FIELDS = [
  "name",
  "username",
  "email",
  "role",
  "staffLevel",
  "reportsToId",
  "region",
  "territoryStates",
  "territoryCities",
  "phone",
  "alternatePhone",
  "emergencyPhone1",
  "emergencyPhone2",
  "dateOfBirth",
  "permanentAddress",
  "localAddress",
  "nationality",
  "maritalStatus",
  "qualification",
  "city",
  "state",
  "gender",
  "warehouse",
  "linkedRsmIds",
] as const;

/** Required by the staff form only; the schema keeps them optional for other callers (seed, customer logins). */
const REQUIRED: Record<string, string> = {
  phone: "Enter a mobile number.",
  gender: "Choose a gender.",
  dateOfBirth: "Enter the date of birth.",
  permanentAddress: "Enter the permanent address.",
};

const fail = (error: string, field?: string): StaffActionResult => ({ ok: false, error, ...(field && { fieldErrors: { [field]: error } }) });

function zodErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) fieldErrors[issue.path.join(".")] ??= issue.message;
  return fieldErrors;
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Adds or edits an internal user (staff or QC head; an existing admin can be edited too). Admin only.
 * It never makes a new admin: admins come from the seed (ADMIN_* in .env). Territory and manager come
 * from resolveTerritory (territory.ts). A user who hasn't set a password yet gets a fresh invite link on every save.
 */
export async function saveStaff(raw: unknown): Promise<StaffActionResult> {
  const user = await getCurrentUser();
  if (user?.role !== "ADMIN") return fail("Only an admin can add or edit staff.");

  const given = (raw ?? {}) as Record<string, unknown>;
  const missing = Object.fromEntries(Object.entries(REQUIRED).filter(([k]) => !String(given[k] ?? "").trim()));
  const parsed = await userSchema(findManager).safeParseAsync(raw);
  if (!parsed.success || Object.keys(missing).length) {
    return { ok: false, error: "Check the highlighted fields and try again.", fieldErrors: { ...missing, ...(parsed.error && zodErrors(parsed.error)) } };
  }
  const u = parsed.data;
  if (u.role === "CUSTOMER") return fail("Customer logins are given from the customer's contacts.", "role");
  const resolved = await resolveTerritory(u, territoryLookup, user.id); // with no NSM or RSM yet, the saving admin
  if (!resolved.ok) return fail(resolved.error, resolved.field);
  const { linkedRsmIds, ...t } = resolved.territory;

  const before = u.id
    ? await db.user.findUnique({
        where: { id: u.id },
        include: { linkedRsms: { select: { id: true } }, _count: { select: { directReports: true, assignedCustomers: true } } },
      })
    : null;
  if (u.id && (!before || before.role === "CUSTOMER")) return fail("This staff member doesn't exist. Go back to the staff list and try again.");
  if (u.role === "ADMIN" && before?.role !== "ADMIN") return fail("Admins can't be added here. Choose Staff or QC Head.", "role");
  if (before) {
    if (before.id === user.id && u.role !== before.role) return fail("You can't change your own role. Ask another admin to do it.", "role");
    // Keep the tree valid: reports stay under the right level and region, and customers stay with staff.
    // Giving a first region to someone who predates regions isn't a move.
    const { directReports, assignedCustomers } = before._count;
    const moved = before.region !== null && t.region !== before.region;
    if (directReports && (u.role !== before.role || u.staffLevel !== before.staffLevel || moved)) {
      const field = u.role !== before.role ? "role" : u.staffLevel !== before.staffLevel ? "staffLevel" : "region";
      return fail(`Move their ${count(directReports, "direct report")} to another manager first.`, field);
    }
    if (assignedCustomers && (u.role !== "STAFF" || u.staffLevel === "WAREHOUSE")) {
      return fail(`Reassign their ${count(assignedCustomers, "customer")} to another staff member first.`, u.role !== "STAFF" ? "role" : "staffLevel");
    }
    // An ASM can't drop a state their SMs have cities in.
    const dropped = before.staffLevel === "ASM" ? before.territoryStates.filter((s) => !t.territoryStates.includes(s)) : [];
    const stranded = dropped.length
      ? await db.user.findFirst({ where: { reportsToId: before.id, territoryStates: { hasSome: dropped } }, select: { name: true, territoryStates: true } })
      : null;
    if (stranded) {
      const state = dropped.find((s) => stranded.territoryStates.includes(s));
      return fail(`${stranded.name} has cities in ${state}. Change their cities first.`, "territoryStates");
    }
  }

  // Sign-in matches username OR email, so neither may equal another user's username or email.
  const clash = await db.user.findMany({
    where: { id: { not: u.id ?? "" }, OR: [{ username: { in: [u.username, u.email] } }, { email: { in: [u.username, u.email] } }] },
    select: { username: true, email: true },
  });
  if (clash.some((c) => c.username === u.username || c.email === u.username)) return fail("Another user already signs in with this username.", "username");
  if (clash.some((c) => c.email === u.email || c.username === u.email)) return fail("Another user already has this email.", "email");

  const data = {
    name: u.name,
    username: u.username,
    email: u.email,
    role: u.role,
    staffLevel: u.staffLevel,
    ...t,
    phone: u.phone,
    alternatePhone: u.alternatePhone,
    emergencyPhone1: u.emergencyPhone1,
    emergencyPhone2: u.emergencyPhone2,
    dateOfBirth: u.dateOfBirth ? new Date(u.dateOfBirth) : null,
    permanentAddress: u.permanentAddress,
    localAddress: u.localAddress,
    nationality: u.nationality,
    maritalStatus: u.maritalStatus,
    qualification: u.qualification,
    city: u.city,
    state: u.state,
    gender: u.gender,
  };
  const links = linkedRsmIds.map((id) => ({ id }));
  let saved;
  try {
    saved = before
      ? await db.user.update({
          where: { id: before.id },
          // Someone who stops being an RSM drops off every warehouse staff member's list.
          data: { ...data, linkedRsms: { set: links }, ...(u.staffLevel !== "RSM" && { warehouseStaff: { set: [] } }) },
        })
      : await db.user.create({ data: { ...data, linkedRsms: { connect: links } } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return fail("Someone else just saved a conflicting user (same username or email, the NSM, or this region's RSM). Reload and try again.");
    }
    throw e;
  }

  // A newly filled level takes over the people who were reporting past it.
  const movedReports = await attachSkippedReports(saved);

  const after = { ...data, linkedRsmIds: [...linkedRsmIds].sort() };
  const was = before && { ...before, linkedRsmIds: before.linkedRsms.map((r) => r.id).sort() };
  const changes = was
    ? Object.fromEntries(FIELDS.filter((f) => !same(was[f], after[f])).map((f) => [f, { from: was[f], to: after[f] }]))
    : after;
  if (Object.keys(changes).length || movedReports) {
    await log({
      userId: user.id,
      action: before ? "STAFF_UPDATED" : "STAFF_CREATED",
      entity: "User",
      entityId: saved.id,
      meta: JSON.parse(JSON.stringify({ ...changes, ...(movedReports && { movedReports }) })), // Dates → strings
      ...requestContext(await headers()),
    });
  }
  if (saved.status === "INVITED") await sendInviteEmail({ email: saved.email, name: saved.name }, await createToken(saved.id, "INVITE"));

  revalidatePath("/staff");
  redirect("/staff");
}

const regionMapSchema = z.record(z.string(), z.union([z.enum(SalesRegion), z.literal("")]));

/** Admin maps each state to one region (or none). Regions never overlap: a state has at most one. */
export async function saveRegionStates(raw: unknown): Promise<RegionsResult> {
  const user = await getCurrentUser();
  if (user?.role !== "ADMIN") return fail("Only an admin can change regions.");
  const parsed = regionMapSchema.safeParse(raw);
  if (!parsed.success || Object.keys(parsed.data).some((s) => !CITIES_BY_STATE.has(s))) {
    return fail("Something in the form isn't a known state. Reload the page and try again.");
  }
  const next = parsed.data;
  const current = new Map((await db.regionState.findMany()).map((r) => [r.state, r.region]));
  const changed = STATE_NAMES.filter((s) => (current.get(s) ?? "") !== (next[s] ?? ""));
  if (!changed.length) return { ok: true, message: "Nothing changed." };

  // A state can't leave a region while an ASM or SM there covers it.
  const leaving = changed.filter((s) => current.has(s));
  const blocker = leaving.length
    ? await db.user.findFirst({
        where: { OR: leaving.map((s) => ({ region: current.get(s), territoryStates: { has: s } })) },
        select: { name: true, staffLevel: true, region: true, territoryStates: true },
      })
    : null;
  if (blocker) {
    const state = leaving.find((s) => blocker.territoryStates.includes(s) && current.get(s) === blocker.region);
    const region = blocker.region ? REGION_LABELS[blocker.region] : "";
    return fail(`${blocker.name} (${blocker.staffLevel}) covers ${state} in ${region}. Change their ${blocker.staffLevel === "SM" ? "cities" : "states"} first.`);
  }

  await db.$transaction([
    db.regionState.deleteMany({ where: { state: { in: changed } } }),
    db.regionState.createMany({ data: changed.flatMap((s) => (next[s] ? [{ state: s, region: next[s] }] : [])) }),
  ]);
  await log({
    userId: user.id,
    action: "REGIONS_UPDATED",
    entity: "RegionState",
    meta: Object.fromEntries(changed.map((s) => [s, { from: current.get(s) ?? null, to: next[s] || null }])),
    ...requestContext(await headers()),
  });
  revalidatePath("/staff/regions");
  return { ok: true, message: `Saved ${count(changed.length, "change")}.` };
}

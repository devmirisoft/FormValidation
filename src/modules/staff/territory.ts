import type { Role, SalesRegion, StaffLevel, UserStatus } from "../../generated/prisma/enums";
import { REGION_LABELS, cityName, stateOfCity } from "../../lib/territory";
import type { UserInput } from "./schema";

type Person = { id: string; name: string; status: UserStatus };
export type TerritoryPerson = Person & { role: Role; staffLevel: StaffLevel | null; region: SalesRegion | null; territoryStates: string[] };

/** The reads the rules need: the DB in the app (staff/queries.ts), maps in tests. `exceptId` = the user being edited. */
export type TerritoryLookup = {
  nsm(exceptId?: string): Promise<Person | null>;
  regionRsm(region: SalesRegion, exceptId?: string): Promise<Person | null>;
  regionStates(region: SalesRegion): Promise<string[]>;
  person(id: string): Promise<TerritoryPerson | null>;
};

export type Territory = { reportsToId: string | null; region: SalesRegion | null; territoryStates: string[]; territoryCities: string[] };
export type TerritoryResult = { ok: true; territory: Territory } | { ok: false; field: string; error: string };

const NONE: Territory = { reportsToId: null, region: null, territoryStates: [], territoryCities: [] };
/** "Active" in the staff rules means "not deactivated": new users start INVITED (invite link), not ACTIVE. */
const live = <P extends Person>(p: P | null) => (p && p.status !== "DEACTIVATED" ? p : null);
const unique = (xs: string[]) => [...new Set(xs)];
const list = (xs: string[]) => (xs.length > 3 ? `${xs.slice(0, 3).join(", ")} and ${xs.length - 3} more` : xs.join(", "));

/**
 * Manager, region and territory of an internal user. Validated input in, what to store out.
 * Everyone but an admin reports to the role directly above, who must not be deactivated:
 * Admin → (QC Head, NSM → RSM → ASM → SM).
 * - QC Head: an admin.
 * - NSM: only one, deactivated included. An admin. No region or territory; anything sent is dropped.
 * - RSM: a region no other RSM holds (a deactivated RSM still holds it). The NSM. Covers the whole
 *   region, so it has no state list of its own.
 * - ASM: a region with an RSM, and at least one of the region's states. That RSM.
 * - SM: an ASM, whose region comes with it, and at least one city in the ASM's states. Its states are
 *   derived from its cities.
 */
export async function resolveTerritory(u: UserInput, look: TerritoryLookup): Promise<TerritoryResult> {
  const ok = (t: Partial<Territory>): TerritoryResult => ({ ok: true, territory: { ...NONE, ...t } });
  const fail = (field: string, error: string): TerritoryResult => ({ ok: false, field, error });
  const underAdmin = async () => {
    if (!u.reportsToId) return fail("reportsToId", "Choose the admin they report to.");
    const admin = live(await look.person(u.reportsToId));
    return admin?.role === "ADMIN" ? ok({ reportsToId: admin.id }) : fail("reportsToId", "Choose an admin who isn't deactivated.");
  };

  if (u.role === "QC_HEAD") return underAdmin();
  if (u.role !== "STAFF") return ok({});

  switch (u.staffLevel) {
    case "NSM": {
      const other = await look.nsm(u.id);
      return other ? fail("staffLevel", `${other.name} is already the NSM. There can be only one.`) : underAdmin();
    }

    case "RSM": {
      if (!u.region) return fail("region", "Choose a region.");
      const holder = await look.regionRsm(u.region, u.id);
      if (holder) {
        const note = holder.status === "DEACTIVATED" ? " (deactivated)" : "";
        return fail("region", `${REGION_LABELS[u.region]} already has an RSM: ${holder.name}${note}.`);
      }
      const nsm = await look.nsm(u.id);
      if (!nsm) return fail("staffLevel", "Add the NSM first. Every RSM reports to the NSM.");
      if (!live(nsm)) return fail("staffLevel", `The NSM, ${nsm.name}, is deactivated. Reactivate them first.`);
      return ok({ region: u.region, reportsToId: nsm.id });
    }

    case "ASM": {
      if (!u.region) return fail("region", "Choose a region.");
      const region = REGION_LABELS[u.region];
      const rsm = await look.regionRsm(u.region, u.id);
      if (!rsm) return fail("region", `${region} has no RSM yet. Add the RSM first: every ASM reports to one.`);
      if (!live(rsm)) return fail("region", `${region}'s RSM, ${rsm.name}, is deactivated. Reactivate them first.`);
      const states = unique(u.territoryStates);
      if (!states.length) return fail("territoryStates", "Choose at least one state.");
      const allowed = await look.regionStates(u.region);
      const outside = states.filter((s) => !allowed.includes(s));
      if (outside.length) return fail("territoryStates", `${list(outside)} ${outside.length === 1 ? "isn't" : "aren't"} in ${region}.`);
      return ok({ region: u.region, reportsToId: rsm.id, territoryStates: states });
    }

    case "SM": {
      if (!u.reportsToId) return fail("reportsToId", "Choose the ASM they report to.");
      const asm = live(await look.person(u.reportsToId));
      if (!asm || asm.staffLevel !== "ASM") return fail("reportsToId", "Choose an ASM who isn't deactivated.");
      if (!asm.region) return fail("reportsToId", `${asm.name} has no region yet. Edit them first.`);
      const cities = unique(u.territoryCities);
      if (!cities.length) return fail("territoryCities", "Choose at least one city.");
      const states = cities.map(stateOfCity);
      const outside = cities.filter((_, i) => !states[i] || !asm.territoryStates.includes(states[i]));
      if (outside.length) {
        return fail("territoryCities", `${list(outside.map(cityName))} ${outside.length === 1 ? "is" : "are"} outside ${asm.name}'s states.`);
      }
      return ok({ region: asm.region, reportsToId: asm.id, territoryStates: unique(states as string[]), territoryCities: cities });
    }
  }
  return fail("staffLevel", "Choose a staff level (NSM, RSM, ASM or SM).");
}

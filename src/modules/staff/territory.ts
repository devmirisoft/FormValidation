import type { Role, SalesRegion, StaffLevel, UserStatus, Warehouse } from "../../generated/prisma/enums";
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

export type Territory = {
  reportsToId: string | null;
  region: SalesRegion | null;
  territoryStates: string[];
  territoryCities: string[];
  warehouse: Warehouse | null;
  linkedRsmIds: string[];
};
export type TerritoryResult = { ok: true; territory: Territory } | { ok: false; field: string; error: string };

const NONE: Territory = { reportsToId: null, region: null, territoryStates: [], territoryCities: [], warehouse: null, linkedRsmIds: [] };
/** "Active" in the staff rules means "not deactivated": new users start INVITED (invite link), not ACTIVE. */
const live = <P extends Person>(p: P | null) => (p && p.status !== "DEACTIVATED" ? p : null);
const unique = (xs: string[]) => [...new Set(xs)];
const list = (xs: string[]) => (xs.length > 3 ? `${xs.slice(0, 3).join(", ")} and ${xs.length - 3} more` : xs.join(", "));

/**
 * Manager, region and territory of an internal user. Validated input in, what to store out.
 * Admin → (QC Head, NSM → RSM → ASM → SM). Sales staff report to the nearest level above that exists
 * and isn't deactivated; when a missing level is filled later, attachSkippedReports (queries.ts) moves them.
 * - QC Head: an admin, chosen.
 * - NSM: only one, deactivated included. An admin, chosen. No region or territory; anything sent is dropped.
 * - RSM: a region no other RSM holds (a deactivated RSM still holds it). Reports to the NSM, else
 *   `adminId`. Covers the whole region, so it has no state list of its own.
 * - ASM: a region and at least one of its states. The region's RSM, else the NSM, else `adminId`.
 * - SM: a region, and at least one city in its states or, with an ASM chosen, the ASM's states (the
 *   region comes with the ASM). The ASM, else the region's RSM, else the NSM, else `adminId`.
 *   Its states are derived from its cities.
 * - Warehouse: outside the chain. A warehouse, and any RSMs from any region. Reports to no one.
 * `adminId`: the admin saving the user ("the admin himself").
 */
export async function resolveTerritory(u: UserInput, look: TerritoryLookup, adminId: string): Promise<TerritoryResult> {
  const ok = (t: Partial<Territory>): TerritoryResult => ({ ok: true, territory: { ...NONE, ...t } });
  const fail = (field: string, error: string): TerritoryResult => ({ ok: false, field, error });
  const underAdmin = async () => {
    if (!u.reportsToId) return fail("reportsToId", "Choose the admin they report to.");
    const admin = live(await look.person(u.reportsToId));
    return admin?.role === "ADMIN" ? ok({ reportsToId: admin.id }) : fail("reportsToId", "Choose an admin who isn't deactivated.");
  };
  // The nearest manager above who exists and isn't deactivated.
  const nsmOrAdmin = async () => live(await look.nsm(u.id))?.id ?? adminId;
  const rsmOrAbove = async (region: SalesRegion) => live(await look.regionRsm(region, u.id))?.id ?? (await nsmOrAdmin());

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
      return ok({ region: u.region, reportsToId: await nsmOrAdmin() });
    }

    case "ASM": {
      if (!u.region) return fail("region", "Choose a region.");
      const states = unique(u.territoryStates);
      if (!states.length) return fail("territoryStates", "Choose at least one state.");
      const allowed = await look.regionStates(u.region);
      const outside = states.filter((s) => !allowed.includes(s));
      if (outside.length) {
        return fail("territoryStates", `${list(outside)} ${outside.length === 1 ? "isn't" : "aren't"} in ${REGION_LABELS[u.region]}.`);
      }
      return ok({ region: u.region, reportsToId: await rsmOrAbove(u.region), territoryStates: states });
    }

    case "SM": {
      let region: SalesRegion;
      let allowed: string[];
      let reportsToId: string;
      let scope: string;
      if (u.reportsToId) {
        const asm = live(await look.person(u.reportsToId));
        if (!asm || asm.staffLevel !== "ASM") return fail("reportsToId", "Choose an ASM who isn't deactivated, or none.");
        if (!asm.region) return fail("reportsToId", `${asm.name} has no region yet. Edit them first.`);
        region = asm.region;
        allowed = asm.territoryStates;
        reportsToId = asm.id;
        scope = `${asm.name}'s states`;
      } else {
        if (!u.region) return fail("region", "Choose a region.");
        region = u.region;
        allowed = await look.regionStates(region);
        reportsToId = await rsmOrAbove(region);
        scope = REGION_LABELS[region];
      }
      const cities = unique(u.territoryCities);
      if (!cities.length) return fail("territoryCities", "Choose at least one city.");
      const states = cities.map(stateOfCity);
      const outside = cities.filter((_, i) => !states[i] || !allowed.includes(states[i]));
      if (outside.length) {
        return fail("territoryCities", `${list(outside.map(cityName))} ${outside.length === 1 ? "is" : "are"} outside ${scope}.`);
      }
      return ok({ region, reportsToId, territoryStates: unique(states as string[]), territoryCities: cities });
    }

    case "WAREHOUSE": {
      if (!u.warehouse) return fail("warehouse", "Choose a warehouse.");
      const ids = unique(u.linkedRsmIds);
      const people = await Promise.all(ids.map((id) => look.person(id)));
      if (people.some((p) => p?.staffLevel !== "RSM")) return fail("linkedRsmIds", "Someone you chose isn't an RSM any more. Reload the page and choose again.");
      return ok({ warehouse: u.warehouse, linkedRsmIds: ids });
    }
  }
  return fail("staffLevel", "Choose a staff level.");
}

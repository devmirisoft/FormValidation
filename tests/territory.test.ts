// Run: npx tsx --test tests/territory.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { adultCutoff, userInputSchema } from "../src/modules/staff/schema";
import { resolveTerritory, type TerritoryLookup, type TerritoryPerson } from "../src/modules/staff/territory";
import { cityKey, cityName, stateOfCity, type SalesRegion } from "../src/lib/territory";

test("city keys keep same-named cities in different states apart", () => {
  assert.equal(stateOfCity(cityKey("Chhattisgarh", "Bilaspur")), "Chhattisgarh");
  assert.equal(stateOfCity(cityKey("Himachal Pradesh", "Bilaspur")), "Himachal Pradesh");
  assert.equal(stateOfCity(cityKey("Punjab", "Bilaspur")), null); // not a Punjab city
  assert.equal(stateOfCity("Ludhiana"), null);
  assert.equal(cityName(cityKey("Rajasthan", "Udaipur")), "Udaipur");
});

test("phone and date of birth", () => {
  const base = { name: "Asha", username: "asha", email: "asha@example.test", role: "ADMIN" };
  const parse = (extra: object) => userInputSchema.safeParse({ ...base, ...extra });
  assert.equal(parse({ phone: "+91 98765 43210" }).data?.phone, "+919876543210");
  assert.equal(parse({ phone: "" }).data?.phone, null);
  assert.equal(parse({ phone: "98765" }).success, false);
  assert.equal(adultCutoff(new Date(2026, 11, 15)), "2008-12-15");
  assert.equal(parse({ dateOfBirth: adultCutoff() }).success, true); // 18 today
  const tooYoung = new Date();
  tooYoung.setFullYear(tooYoung.getFullYear() - 17);
  assert.equal(parse({ dateOfBirth: tooYoung.toISOString().slice(0, 10) }).success, false);
  assert.equal(parse({ dateOfBirth: "15/12/1990" }).success, false);
});

// Admin → (QC Head, NSM → RSM → ASM → SM). North 1: rsm1 (invited counts as live) and asm1 (Punjab, Haryana);
// North 2: only a deactivated RSM; East: no RSM.
const people: Record<string, TerritoryPerson> = {
  admin: { id: "admin", name: "Admin", status: "ACTIVE", role: "ADMIN", staffLevel: null, region: null, territoryStates: [] },
  adminOff: { id: "adminOff", name: "Ex admin", status: "DEACTIVATED", role: "ADMIN", staffLevel: null, region: null, territoryStates: [] },
  nsm: { id: "nsm", name: "Rakesh", status: "ACTIVE", role: "STAFF", staffLevel: "NSM", region: null, territoryStates: [] },
  rsm1: { id: "rsm1", name: "Priya", status: "INVITED", role: "STAFF", staffLevel: "RSM", region: "NORTH_1", territoryStates: [] },
  rsm2: { id: "rsm2", name: "Old", status: "DEACTIVATED", role: "STAFF", staffLevel: "RSM", region: "NORTH_2", territoryStates: [] },
  asm1: { id: "asm1", name: "Vikram", status: "ACTIVE", role: "STAFF", staffLevel: "ASM", region: "NORTH_1", territoryStates: ["Punjab", "Haryana"] },
  asmOff: { id: "asmOff", name: "Gone", status: "DEACTIVATED", role: "STAFF", staffLevel: "ASM", region: "NORTH_1", territoryStates: ["Punjab"] },
};
const regionStates: Partial<Record<SalesRegion, string[]>> = {
  NORTH_1: ["Punjab", "Haryana", "Delhi"],
  NORTH_2: ["Uttar Pradesh"],
  EAST: ["West Bengal", "Odisha"],
};
const lookup = (nsm: TerritoryPerson | null = people.nsm): TerritoryLookup => ({
  nsm: async (except) => (nsm && nsm.id !== except ? nsm : null),
  regionRsm: async (region, except) => Object.values(people).find((p) => p.staffLevel === "RSM" && p.region === region && p.id !== except) ?? null,
  regionStates: async (region) => regionStates[region] ?? [],
  person: async (id) => people[id] ?? null,
});

const input = (extra: Record<string, unknown>) => userInputSchema.parse({ name: "New", username: "new.user", email: "new@example.test", role: "STAFF", ...extra });
const run = (extra: Record<string, unknown>, look = lookup()) => resolveTerritory(input(extra), look);
async function rejects(extra: Record<string, unknown>, field: string, msg: RegExp, look = lookup()) {
  const r = await run(extra, look);
  assert.equal(r.ok, false, `expected rejection for ${JSON.stringify(extra)}`);
  if (!r.ok) {
    assert.equal(r.field, field);
    assert.match(r.error, msg);
  }
}
async function territory(extra: Record<string, unknown>, look = lookup()) {
  const r = await run(extra, look);
  assert.ok(r.ok, JSON.stringify(r));
  return r.territory;
}
const none = { reportsToId: null, region: null, territoryStates: [], territoryCities: [] };

test("admin: reports to no one, no territory", async () => {
  assert.deepEqual(await territory({ role: "ADMIN", region: "EAST" }), none);
});

test("QC Head: reports to an admin who isn't deactivated", async () => {
  await rejects({ role: "QC_HEAD" }, "reportsToId", /Choose the admin/);
  await rejects({ role: "QC_HEAD", reportsToId: "adminOff" }, "reportsToId", /admin who isn't deactivated/);
  await rejects({ role: "QC_HEAD", reportsToId: "ghost" }, "reportsToId", /admin who isn't deactivated/);
  assert.deepEqual(await territory({ role: "QC_HEAD", reportsToId: "admin" }), { ...none, reportsToId: "admin" });
});

test("NSM: only one; reports to an admin; territory dropped", async () => {
  await rejects({ staffLevel: "NSM", reportsToId: "admin" }, "staffLevel", /Rakesh is already the NSM/);
  await rejects({ id: "nsm", staffLevel: "NSM" }, "reportsToId", /Choose the admin/);
  assert.deepEqual(await territory({ id: "nsm", staffLevel: "NSM", reportsToId: "admin", region: "EAST", territoryStates: ["Odisha"] }), {
    ...none,
    reportsToId: "admin",
  });
});

test("RSM: free region, reports to the NSM", async () => {
  await rejects({ staffLevel: "RSM" }, "region", /Choose a region/);
  await rejects({ staffLevel: "RSM", region: "NORTH_1" }, "region", /North 1 already has an RSM: Priya/);
  await rejects({ staffLevel: "RSM", region: "NORTH_2" }, "region", /Old \(deactivated\)/); // still holds it
  await rejects({ staffLevel: "RSM", region: "EAST" }, "staffLevel", /Add the NSM first/, lookup(null));
  await rejects({ staffLevel: "RSM", region: "EAST" }, "staffLevel", /deactivated/, lookup({ ...people.nsm, status: "DEACTIVATED" }));
  assert.deepEqual(await territory({ staffLevel: "RSM", region: "EAST", territoryStates: ["Odisha"] }), {
    ...none,
    reportsToId: "nsm",
    region: "EAST", // no states of its own: an RSM covers the whole region
  });
  assert.equal((await territory({ id: "rsm1", staffLevel: "RSM", region: "NORTH_1" })).reportsToId, "nsm"); // editing itself
});

test("ASM: reports to the region's RSM; states within the region", async () => {
  await rejects({ staffLevel: "ASM", territoryStates: ["Punjab"] }, "region", /Choose a region/);
  await rejects({ staffLevel: "ASM", region: "EAST", territoryStates: ["Odisha"] }, "region", /East has no RSM yet/);
  await rejects({ staffLevel: "ASM", region: "NORTH_2", territoryStates: ["Uttar Pradesh"] }, "region", /Old, is deactivated/);
  await rejects({ staffLevel: "ASM", region: "NORTH_1" }, "territoryStates", /at least one state/);
  await rejects({ staffLevel: "ASM", region: "NORTH_1", territoryStates: ["Punjab", "Odisha"] }, "territoryStates", /Odisha isn't in North 1/);
  assert.deepEqual(await territory({ staffLevel: "ASM", region: "NORTH_1", territoryStates: ["Punjab", "Punjab"] }), {
    ...none,
    reportsToId: "rsm1",
    region: "NORTH_1",
    territoryStates: ["Punjab"],
  });
});

test("SM: reports to an ASM; cities in the ASM's states; region and states derived", async () => {
  const ludhiana = cityKey("Punjab", "Ludhiana");
  const delhi = cityKey("Delhi", "New Delhi");
  await rejects({ staffLevel: "SM", region: "NORTH_1", territoryCities: [ludhiana] }, "reportsToId", /Choose the ASM/); // no skipping to the RSM
  await rejects({ staffLevel: "SM", reportsToId: "asmOff", territoryCities: [ludhiana] }, "reportsToId", /isn't deactivated/);
  await rejects({ staffLevel: "SM", reportsToId: "rsm1", territoryCities: [ludhiana] }, "reportsToId", /isn't deactivated/); // not an ASM
  await rejects({ staffLevel: "SM", reportsToId: "asm1" }, "territoryCities", /at least one city/);
  // Delhi is in North 1 but not one of Vikram's states.
  await rejects({ staffLevel: "SM", reportsToId: "asm1", territoryCities: [ludhiana, delhi] }, "territoryCities", /New Delhi is outside Vikram's states/);
  await rejects({ staffLevel: "SM", reportsToId: "asm1", territoryCities: ["Ludhiana"] }, "territoryCities", /Ludhiana is outside/); // no state
  assert.deepEqual(await territory({ staffLevel: "SM", reportsToId: "asm1", region: "EAST", territoryCities: [ludhiana] }), {
    reportsToId: "asm1",
    region: "NORTH_1", // comes with the ASM
    territoryStates: ["Punjab"],
    territoryCities: [ludhiana],
  });
});

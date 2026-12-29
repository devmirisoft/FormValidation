// Run: npx tsx --test tests/permissions.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { PERMISSIONS, ROLES, approvalStep, canAccess, canSeeMoney, directReportLevelFor, isAtLeast, managerFor, managerLevelFor, staffRank, type ChainLevel, type StaffLevel } from "../src/lib/permissions";
import { userSchema, type ManagerLookup } from "../src/modules/staff/schema";

test("QC Head access matches CLAUDE.md QC Head rules", () => {
  const qc = (m: keyof typeof PERMISSIONS) => PERMISSIONS[m].QC_HEAD;
  for (const m of ["dashboard", "protocol", "drugReceipt", "validationProcess", "finalClosure", "reports"] as const)
    assert.deepEqual(qc(m), ["view", "create", "edit"], m);
  assert.deepEqual(qc("customerMaster"), ["view", "approve"]);
  assert.deepEqual(qc("requestForm"), ["view", "approve"]);
  for (const m of ["staffMaster", "agreement", "accounts"] as const) assert.deepEqual(qc(m), [], m);
  // Only the QC Head writes drug receipts and validation steps.
  for (const r of ROLES.filter((r) => r !== "QC_HEAD")) {
    assert.deepEqual(PERMISSIONS.drugReceipt[r], ["view"], r);
    assert.deepEqual(PERMISSIONS.validationProcess[r], ["view"], r);
  }
  assert.equal(canSeeMoney("QC_HEAD"), false);
  assert.equal(canSeeMoney("STAFF"), true);
});

test("approvals: QC Head first, then admin, nobody else", () => {
  assert.equal(approvalStep({ qcApprovedAt: null }), "QC_HEAD");
  assert.equal(approvalStep({ qcApprovedAt: new Date() }), "ADMIN");
  for (const m of ["customerMaster", "requestForm"] as const)
    assert.deepEqual(ROLES.filter((r) => (PERMISSIONS[m][r] as readonly string[]).includes("approve")), ["ADMIN", "QC_HEAD"], m);
  assert.deepEqual(ROLES.filter((r) => canAccess(r, "approvals")), ["ADMIN", "QC_HEAD"]);
});

test("hierarchy order: NSM > RSM > ASM > SM", () => {
  assert.deepEqual((["SM", "NSM", "ASM", "RSM"] as ChainLevel[]).map(staffRank), [3, 0, 2, 1]);
  assert.equal(managerFor("STAFF", "WAREHOUSE"), null); // outside the chain
  assert.equal(isAtLeast("NSM", "SM"), true);
  assert.equal(isAtLeast("RSM", "ASM"), true);
  assert.equal(isAtLeast("ASM", "ASM"), true);
  assert.equal(isAtLeast("SM", "ASM"), false);
  assert.equal(managerLevelFor("NSM"), null);
  assert.equal(managerLevelFor("SM"), "ASM");
  assert.equal(directReportLevelFor("NSM"), "RSM");
  assert.equal(directReportLevelFor("SM"), null);
});

test("user schema enforces staff level, reporting line and customer link", async () => {
  const people: Record<string, { role: "STAFF" | "ADMIN"; staffLevel: StaffLevel | null }> = {
    nsm: { role: "STAFF", staffLevel: "NSM" },
    rsm: { role: "STAFF", staffLevel: "RSM" },
    asm: { role: "STAFF", staffLevel: "ASM" },
    sm: { role: "STAFF", staffLevel: "SM" },
    admin: { role: "ADMIN", staffLevel: null },
  };
  const lookup: ManagerLookup = async (id) => people[id] ?? null;
  const schema = userSchema(lookup);
  const base = { name: "Asha Rao", username: " Asha.Rao ", email: " Asha@Example.COM " };
  const ok = async (input: Record<string, unknown>) => {
    const r = await schema.safeParseAsync({ ...base, ...input });
    assert.ok(r.success, JSON.stringify(!r.success && r.error.issues));
    return r.data;
  };
  const bad = async (input: Record<string, unknown>, path: string, msg: RegExp) => {
    const r = await schema.safeParseAsync({ ...base, ...input });
    assert.equal(r.success, false, `expected rejection for ${JSON.stringify(input)}`);
    const issue = r.error?.issues.find((i) => i.path[0] === path);
    assert.ok(issue, `no issue on ${path}: ${JSON.stringify(r.error?.issues)}`);
    assert.match(issue.message, msg);
  };

  const admin = await ok({ role: "ADMIN" });
  assert.equal(admin.username, "asha.rao"); // trimmed + lowercased
  assert.equal(admin.email, "asha@example.com");
  await ok({ role: "QC_HEAD", staffLevel: "", reportsToId: "", customerId: "" }); // empty form selects
  await ok({ role: "CUSTOMER", customerId: "cust_1" });
  await ok({ role: "STAFF", staffLevel: "NSM" });
  await ok({ role: "STAFF", staffLevel: "NSM", reportsToId: "admin" }); // Admin → NSM
  await ok({ role: "QC_HEAD", reportsToId: "admin" }); // Admin → QC Head
  await ok({ role: "STAFF", staffLevel: "RSM", reportsToId: "nsm" });
  await ok({ role: "STAFF", staffLevel: "ASM", reportsToId: "rsm" });
  await ok({ role: "STAFF", staffLevel: "SM", reportsToId: "asm" });
  await ok({ role: "STAFF", staffLevel: "SM" }); // shape only: territory.ts makes the manager required

  // Staff form profile fields: trimmed, blank → null, gender limited to the enum.
  const profile = await ok({ role: "ADMIN", city: "  Ambala ", state: "  Haryana ", gender: "FEMALE" });
  assert.deepEqual([profile.city, profile.state, profile.gender], ["Ambala", "Haryana", "FEMALE"]);
  assert.deepEqual([admin.city, admin.state, admin.gender], [null, null, null]); // omitted
  const blankLocation = await ok({ role: "ADMIN", city: " ", state: " " });
  assert.deepEqual([blankLocation.city, blankLocation.state], [null, null]);
  await bad({ role: "ADMIN", city: "Ambala", state: " " }, "city", /city in the chosen state/);
  await bad({ role: "ADMIN", city: "Ambala", state: "Gujarat" }, "city", /city in the chosen state/);
  await bad({ role: "ADMIN", gender: "X" }, "gender", /./);

  // The three "Done when" rejections:
  await bad({ role: "STAFF" }, "staffLevel", /Choose a staff level/);
  await bad({ role: "STAFF", staffLevel: "SM", reportsToId: "rsm" }, "reportsToId", /SM reports to an ASM/);
  await bad({ role: "STAFF", staffLevel: "NSM", reportsToId: "rsm" }, "reportsToId", /An NSM reports to an admin/);
  await bad({ role: "QC_HEAD", reportsToId: "nsm" }, "reportsToId", /The QC Head reports to an admin/);

  await bad({ role: "STAFF", staffLevel: "ASM", reportsToId: "sm" }, "reportsToId", /ASM reports to an RSM/);
  await bad({ role: "STAFF", staffLevel: "SM", reportsToId: "admin" }, "reportsToId", /SM reports to an ASM/);
  await bad({ role: "STAFF", staffLevel: "SM", reportsToId: "ghost" }, "reportsToId", /SM reports to an ASM/);
  await bad({ id: "rsm", role: "STAFF", staffLevel: "RSM", reportsToId: "rsm" }, "reportsToId", /report to themselves/);
  await bad({ role: "QC_HEAD", staffLevel: "SM" }, "staffLevel", /Only staff users have a staff level/);
  await bad({ role: "ADMIN", reportsToId: "admin" }, "reportsToId", /Admins and customer users don.t report/);
  await bad({ role: "CUSTOMER" }, "customerId", /Choose the customer company/);
  await bad({ role: "STAFF", staffLevel: "SM", customerId: "cust_1" }, "customerId", /Only customer users/);
  await bad({ role: "ADMIN", username: "a b" }, "username", /Use 3–32/);

  // Portal users: username = their own contact email (any length up to 254).
  const longEmail = `${"q".repeat(40)}@pharma-customer.example.in`;
  const portal = await ok({ role: "CUSTOMER", customerId: "cust_1", username: ` ${longEmail.toUpperCase()} `, email: longEmail });
  assert.equal(portal.username, longEmail);
  await bad({ role: "CUSTOMER", customerId: "cust_1", username: "other@example.com" }, "username", /must match this user's email/);
});

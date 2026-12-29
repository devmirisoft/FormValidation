// Run: npx tsx --test tests/customers.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { PERMISSIONS, ROLES, can } from "../src/lib/permissions";
import { contactsSchema, customerCreateSchema, customerSchema, isSimilarName } from "../src/modules/customers/schema";

const domestic = {
  customerCode: null,
  name: "Sabarmati Lifesciences Pvt. Ltd.",
  type: "DOMESTIC",
  gstin: "24AAKCS4821M1Z3",
  pan: "AAKCS4821M",
  addressLine1: "Plot 14",
  city: "Ahmedabad",
  state: "Gujarat",
  postalCode: "382445",
  paymentTerms: "CREDIT",
  creditLimit: "500000",
  creditDays: 30,
  assignedStaffId: "staff1",
};
const errorsFor = (input: Record<string, unknown>) => {
  const r = customerSchema.safeParse(input);
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path.join("."), i.message]));
};

test("valid domestic customer is normalised", () => {
  const c = customerSchema.parse({ ...domestic, gstin: "24aakcs4821m1z3", pan: "aakcs4821m", country: "Peru" });
  assert.equal(c.country, "India");
  assert.equal(c.gstin, "24AAKCS4821M1Z3");
  assert.equal(c.pan, "AAKCS4821M");
});

test("GSTIN, state code and PAN rules are enforced", () => {
  assert.match(errorsFor({ ...domestic, gstin: "24AAKCS4821M1X3" }).gstin, /valid 15-character GSTIN/);
  assert.match(errorsFor({ ...domestic, gstin: undefined }).gstin, /Enter the GSTIN/);
  assert.match(errorsFor({ ...domestic, state: "Maharashtra" }).gstin, /state code 24, but Maharashtra is 27/);
  assert.match(errorsFor({ ...domestic, pan: "AAKCS4821N" }).pan, /must match characters 3–12/);
  assert.match(errorsFor({ ...domestic, postalCode: "38244" }).postalCode, /6-digit PIN/);
  assert.match(errorsFor({ ...domestic, state: "Gujrat" }).state, /Choose a state/);
});

test("credit terms need limit and days; advance stores neither", () => {
  assert.match(errorsFor({ ...domestic, creditLimit: "" }).creditLimit, /Enter the credit limit/);
  assert.match(errorsFor({ ...domestic, creditLimit: "0" }).creditLimit, /greater than 0/);
  assert.match(errorsFor({ ...domestic, creditDays: "" }).creditDays, /credit period/);
  assert.match(errorsFor({ ...domestic, creditDays: 366 }).creditDays, /1 to 365/);
  const adv = customerSchema.parse({ ...domestic, paymentTerms: "ADVANCE", creditLimit: "1", creditDays: 5 });
  assert.equal(adv.creditLimit, null);
  assert.equal(adv.creditDays, null);
  assert.equal(customerSchema.parse({ ...domestic, creditLimit: "500000.50" }).creditLimit, "500000.5");
});

test("international customers drop tax ids and need a listed country", () => {
  const intl = { ...domestic, type: "INTERNATIONAL", state: "Cairo", postalCode: "11511", country: "Egypt" };
  const c = customerSchema.parse({ ...intl, gstin: "junk", pan: "junk" });
  assert.equal(c.gstin, null);
  assert.equal(c.pan, null);
  assert.match(errorsFor({ ...intl, country: "India" }).country, /Choose a country/);
});

test("contacts: at least one, unique email, E.164 phone, OTHER needs text", () => {
  const ct = { name: "Kiran Patel", designation: "QC", phone: "+91 98240 12345", email: "K@Example.test", isDecisionMaker: true };
  const [parsed] = contactsSchema.parse([ct]);
  assert.equal(parsed.phone, "+919824012345");
  assert.equal(parsed.email, "k@example.test");
  assert.equal(contactsSchema.safeParse([]).success, false);
  assert.equal(contactsSchema.safeParse([ct, { ...ct, email: "k@example.test" }]).success, false);
  assert.equal(contactsSchema.safeParse([{ ...ct, phone: "9824012345" }]).success, false);
  assert.equal(contactsSchema.safeParse([{ ...ct, designation: "OTHER" }]).success, false);
  assert.equal(contactsSchema.safeParse([{ ...ct, designation: "OTHER", designationOther: "Validation lead" }]).success, true);
});

test("domestic customers' contacts need +91 and a 10-digit number; international ones any E.164", () => {
  const ct = { name: "Kiran Patel", designation: "QC", phone: "+91 98240 12345", email: "k@example.test", isDecisionMaker: true };
  const intl = { ...domestic, type: "INTERNATIONAL", state: "Cairo", postalCode: "11511", country: "Egypt" };
  const phoneError = (c: Record<string, unknown>, phone: string) => {
    const r = customerCreateSchema.safeParse({ ...c, contacts: [{ ...ct, phone }] });
    return r.success ? undefined : r.error.issues.find((i) => i.path.join(".") === "contacts.0.phone")?.message;
  };
  assert.equal(phoneError(domestic, "+91 98240 12345"), undefined);
  assert.match(phoneError(domestic, "+91 98240 123456") ?? "", /10-digit mobile number after \+91/);
  assert.match(phoneError(domestic, "+91 98240 1234") ?? "", /10-digit/);
  assert.match(phoneError(domestic, "+44 20 7946 0958") ?? "", /10-digit/);
  assert.equal(phoneError(intl, "+86 138 0013 8000"), undefined);
});

test("similar names ignore case, punctuation and legal suffixes", () => {
  assert.equal(isSimilarName("Acme Pharma Pvt. Ltd.", "ACME PHARMA PRIVATE LIMITED"), true);
  assert.equal(isSimilarName("Acme Pharma", "Acme Pharmaceuticals Ltd"), true);
  assert.equal(isSimilarName("Acme Pharma", "Zenith Biotech"), false);
  assert.equal(isSimilarName("Ltd", "Pvt Ltd"), false);
});

test("permission matrix matches the sheet and has no delete", () => {
  assert.equal(can({ role: "STAFF" }, "customerMaster", "edit"), true);
  assert.equal(can({ role: "CUSTOMER" }, "customerMaster", "view"), true);
  assert.equal(can({ role: "CUSTOMER" }, "customerMaster", "edit"), false);
  assert.equal(can({ role: "QC_HEAD" }, "customerMaster", "create"), false);
  assert.equal(can({ role: "QC_HEAD" }, "customerMaster", "approve"), true);
  assert.equal(can({ role: "STAFF" }, "customerMaster", "approve"), false);
  assert.equal(can({ role: "STAFF" }, "agreement", "edit"), false);
  assert.equal(can({ role: "QC_HEAD" }, "agreement", "view"), false);
  assert.equal(can({ role: "ADMIN" }, "protocol", "edit"), false);
  for (const perms of Object.values(PERMISSIONS)) {
    for (const role of ROLES) assert.ok(!(perms[role] as readonly string[]).includes("delete"));
  }
});

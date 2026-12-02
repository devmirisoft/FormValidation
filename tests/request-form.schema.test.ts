// Run: npx tsx --test tests/request-form.schema.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { draftSchema, issuesToErrors, readDraft, sectionOf, submitSchema } from "../src/modules/request-form/schema";

const valid = {
  dealer: { id: "c1", code: "OMC-0001", name: "Sabarmati", address: "Plot 14", salesRep: { name: "Neha", level: "SM" } },
  studies: { selected: ["ADSORPTION", "INTEGRITY"], integrityTests: ["BUBBLE_POINT"], remarks: null },
  filter: {
    membraneType: "PES – Hydrophilic",
    filterType: "CAPSULE",
    sizes: ['10"'],
    catNo: "OM-123",
    sterilization: "AUTOCLAVE",
    autoclaveTempC: 121,
    autoclaveTimeMin: 30,
    gammaDoseKGy: 25,
    cycles: ["1", "OTHER"],
    otherCycles: 40,
  },
  product: {
    name: "Ceftriaxone injection",
    components: [{ name: "Ceftriaxone", value: 250, unit: "mg/mL" }],
    ph: 6.5,
    storageTempC: 25,
    unprepared: false,
    manufacturingText: "stale",
  },
  filtration: {
    time: { min: 30, max: 120 },
    temperatureC: { min: 20, max: 25 },
    pressurePsi: { min: 5, max: 30 },
    flowRateMlMin: { min: 100, max: 500 },
    gasType: "NITROGEN",
  },
  disposition: { text: "Incinerate." },
  signatories: [{ name: "Kiran Patel", designation: "QC", email: "Kiran@Example.test" }],
};

const errorsFor = (input: unknown) => {
  const r = submitSchema.safeParse(input);
  return r.success ? {} : issuesToErrors(r.error.issues);
};
const patch = (section: keyof typeof valid, change: object) => ({
  ...valid,
  [section]: { ...(valid[section] as object), ...change },
});

test("older request snapshots retain the original dealer facts", () => {
  const { dealer, ...fields } = valid;
  const legacy = { ...fields, customer: dealer };
  assert.deepEqual(readDraft(legacy).dealer, dealer);
  assert.equal(readDraft({ ...legacy, dealer: null }).dealer, null);
  assert.equal("dealer" in legacy, false);
});

test("a draft saves with every field empty", () => {
  const d = draftSchema.parse({});
  assert.deepEqual(d.studies.selected, []);
  assert.equal(d.product.ph, null);
  assert.equal(d.filtration.time.min, null);
  assert.equal(draftSchema.safeParse({ product: { ph: "seven" } }).success, false, "types are still checked");
});

test("submitting an empty form lists errors in every section", () => {
  const sections = new Set(Object.keys(errorsFor({})).map(sectionOf));
  assert.deepEqual([...sections].sort(), ["dealer", "disposition", "filter", "filtration", "product", "signatories", "studies"]);
});

test("split filtration time keeps incomplete draft inputs and normalizes valid submissions", () => {
  const time = { min: 999, max: 0, minParts: { hours: 1, minutes: 59 }, maxParts: { hours: 2, minutes: 0 } };
  assert.deepEqual(submitSchema.parse(patch("filtration", { time })).filtration.time, { min: 119, max: 120 });
  const invalidTime = { ...time, minParts: { hours: 1, minutes: 60 } };
  assert.equal(draftSchema.parse(patch("filtration", { time: invalidTime })).filtration.time.minParts?.minutes, 60);
  assert.match(errorsFor(patch("filtration", { time: invalidTime }))["filtration.time.min"], /0 to 59/);
  assert.match(errorsFor(patch("filtration", { time: { ...time, maxParts: { hours: 1, minutes: 58 } } }))["filtration.time.max"], /below the minimum/);
});

test("a completed component needs a numeric value", () => {
  const components = [{ ...valid.product.components[0], value: null }];
  assert.ok(errorsFor(patch("product", { components }))["product.components.0.value"]);
  assert.equal(submitSchema.safeParse(patch("product", { components: [{ ...components[0], value: 0 }] })).success, true);
});

test("a complete form passes and hidden fields are cleared", () => {
  const r = submitSchema.parse(valid);
  assert.equal(r.filter.gammaDoseKGy, null, "gamma dose cleared for autoclave");
  assert.equal(r.product.manufacturingText, null, "manufacturing cleared when prepared");
  assert.equal(r.signatories[0].email, "kiran@example.test");
});

test("filter rules: sizes follow type, autoclave and gamma fields, other cycles", () => {
  assert.match(errorsFor(patch("filter", { filterType: "MEMBRANE" }))["filter.sizes"], /membrane/);
  const autoclave = errorsFor(patch("filter", { autoclaveTempC: null, autoclaveTimeMin: null }));
  assert.ok(autoclave["filter.autoclaveTempC"] && autoclave["filter.autoclaveTimeMin"]);
  assert.match(errorsFor(patch("filter", { sterilization: "GAMMA", gammaDoseKGy: null }))["filter.gammaDoseKGy"], /25 kGy/);
  assert.equal(errorsFor(patch("filter", { sterilization: "EO" }))["filter.autoclaveTempC"], undefined);
  assert.match(errorsFor(patch("filter", { otherCycles: null }))["filter.otherCycles"], /number of cycles/);
  assert.match(errorsFor(patch("filter", { otherCycles: 1000 }))["filter.otherCycles"], /1 to 999/);
});

test("integrity study needs a sub-option, and sub-options need integrity", () => {
  assert.ok(errorsFor(patch("studies", { integrityTests: [] }))["studies.integrityTests"]);
  assert.ok(errorsFor(patch("studies", { selected: ["ADSORPTION"] }))["studies.integrityTests"]);
});

test("product rules: units, pH, storage temperature, manufacturing procedure", () => {
  assert.match(errorsFor(patch("product", { components: [{ name: "X", value: 1 }] }))["product.components.0.unit"], /units/);
  assert.ok(errorsFor(patch("product", { ph: 6.555 }))["product.ph"]);
  assert.ok(errorsFor(patch("product", { ph: 14.5 }))["product.ph"]);
  assert.ok(errorsFor(patch("product", { storageTempC: -81 }))["product.storageTempC"]);
  assert.ok(errorsFor(patch("product", { unprepared: true, manufacturingText: null }))["product.manufacturingText"]);
  assert.equal(
    errorsFor(patch("product", { unprepared: true, manufacturingText: null, manufacturingFile: { id: "f", name: "a.pdf", size: 1 } }))[
      "product.manufacturingText"
    ],
    undefined,
  );
});

test("filtration max can't be below min; disposition and signatories are required", () => {
  assert.match(errorsFor(patch("filtration", { pressurePsi: { min: 30, max: 5 } }))["filtration.pressurePsi.max"], /below/);
  assert.ok(errorsFor({ ...valid, disposition: {} })["disposition.text"]);
  assert.ok(errorsFor({ ...valid, signatories: [] }).signatories);
  const dup = { name: "A", designation: "B", email: "kiran@example.test" };
  assert.match(errorsFor({ ...valid, signatories: [...valid.signatories, dup] })["signatories.1.email"], /already/);
  assert.equal(draftSchema.safeParse({ signatories: [dup, dup, dup, dup] }).success, false, "at most 3");
});

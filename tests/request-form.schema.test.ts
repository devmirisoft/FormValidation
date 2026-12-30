// Run: npx tsx --test tests/request-form.schema.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { searchOptions } from "../src/components/ui/TypeableSelect";
import { PORE_SIZES, UNITS, UNIT_OPTIONS, isPastCancelling, isRecommendedPoreSize, revisionState, type Study } from "../src/modules/request-form/options";
import { draftSchema, issuesToErrors, readDraft, sectionOf, submitSchema } from "../src/modules/request-form/schema";

const valid = {
  customer: { id: "c1", code: "OMC-0001", name: "Sabarmati", address: "Plot 14", salesRep: { name: "Neha", level: "SM" } },
  studies: { selected: ["ADSORPTION", "INTEGRITY"], integrityTests: ["BUBBLE_POINT"], remarks: null },
  filter: {
    membraneType: "PES – Hydrophilic",
    poreSizes: ["0.2 µm"],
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

test("older request snapshots retain the original customer facts", () => {
  const { customer, ...fields } = valid;
  assert.deepEqual(readDraft({ ...fields, customer }).customer, customer);
  assert.equal(readDraft({ ...fields, customer: null }).customer, null);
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
  assert.deepEqual([...sections].sort(), ["customer", "disposition", "filter", "filtration", "product", "signatories", "studies"]);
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

test("q.s. units need no value, and any value sent with one is cleared", () => {
  for (const unit of ["q.s. to 1 liter", "q.s. to 1 mL"]) {
    for (const value of [null, 5]) {
      const r = submitSchema.parse(patch("product", { components: [{ name: "Water for injection", value, unit }] }));
      assert.equal(r.product.components[0].value, null);
    }
  }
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
  assert.match(errorsFor(patch("filter", { cycles: [] }))["filter.cycles"], /at least one/);
  const eo = submitSchema.parse(patch("filter", { sterilization: "EO", cycles: ["OTHER"], otherCycles: null }));
  assert.deepEqual([eo.filter.cycles, eo.filter.otherCycles], [[], null], "cycles are autoclave only");
});

test("pore size is required to submit, and older snapshots without it still open", () => {
  assert.match(errorsFor(patch("filter", { poreSizes: [] }))["filter.poreSizes"], /pore size/);
  assert.equal(draftSchema.safeParse(patch("filter", { poreSizes: ["5 µm"] })).success, false);
  const old = readDraft(patch("filter", { poreSizes: undefined }));
  assert.deepEqual(old.filter.poreSizes, []);
  assert.equal(old.filter.membraneType, valid.filter.membraneType);
});

test("recommended pore sizes follow the selected studies", () => {
  const recommended = (...studies: Study[]) => PORE_SIZES.filter((x) => isRecommendedPoreSize(x, studies));
  assert.deepEqual(recommended("ADSORPTION"), ["0.2 µm", "0.45 µm"]);
  assert.deepEqual(recommended("BACTERIAL_RETENTION"), ["0.2 µm"]);
  assert.deepEqual(recommended("EXTRACTABLE"), ["0.2 µm", "0.45 µm"]);
  assert.deepEqual(recommended("BACTERIAL_RETENTION", "ADSORPTION"), ["0.2 µm", "0.45 µm"]);
  assert.deepEqual(recommended("PHYSICOCHEMICAL", "THROUGHPUT", "INTEGRITY"), []);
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

test("a signature image is optional and kept in the submitted snapshot", () => {
  assert.equal(submitSchema.parse(valid).signatories[0].signature, null, "requests from before uploads still read");
  const signature = { id: "f1", name: "kiran.png", size: 1200 };
  const signatories = [{ ...valid.signatories[0], signature }];
  assert.deepEqual(submitSchema.parse({ ...valid, signatories }).signatories[0].signature, signature);
});

test("every unit submits, including the ones older requests use", () => {
  assert.equal(new Set(UNITS).size, UNITS.length, "no duplicates");
  for (const unit of UNITS) {
    const components = [{ ...valid.product.components[0], unit }];
    assert.equal(submitSchema.parse(patch("product", { components })).product.components[0].unit, unit);
  }
  const before = ["mg/mL", "µg/mL", "g/L", "mg/L", "% w/v", "% v/v", "% w/w", "mM", "M", "IU/mL", "ppm", "mOsm/kg", "cP", "q.s. to 1 liter", "q.s. to 1 mL"];
  for (const unit of before) assert.ok((UNITS as string[]).includes(unit), unit);
});

test("units are found by name or plain typing, exact ones first", () => {
  const find = (q: string) => searchOptions(UNIT_OPTIONS, q).map((o) => o.value);
  assert.equal(find("").length, UNITS.length);
  assert.equal(find("mcg")[0], "mcg/hr");
  assert.ok(find("mcg").includes("µg"));
  assert.deepEqual(find("mcg/ml"), ["µg/mL"]);
  assert.deepEqual(find("cm-1"), ["cm⁻¹"]);
  assert.deepEqual(find("mPas"), ["mPa·s"]);
  assert.equal(find("n")[0], "N");
  assert.deepEqual(find("g").slice(0, 1), ["g"]);
  assert.deepEqual(find("hardness"), ["N (newton)", "kp", "kgf"]);
});

test("a request can be cancelled only until the QC Head approves it", () => {
  const at = new Date();
  const none = { currentRevisionId: null };
  assert.equal(isPastCancelling(none, { qcApprovedAt: null, rejectedAt: null }), false); // draft, or with the QC Head
  assert.equal(isPastCancelling(none, { qcApprovedAt: at, rejectedAt: null }), true); // with the admin
  assert.equal(isPastCancelling(none, { qcApprovedAt: at, rejectedAt: at }), false); // the admin rejected it
  assert.equal(isPastCancelling({ currentRevisionId: "r0" }, { qcApprovedAt: null, rejectedAt: null }), true); // R1 being revised
});

test("the revision a request was cancelled on reads as cancelled", () => {
  const at = new Date();
  const form = { currentRevisionId: null, status: "CANCELLED" } as const;
  assert.equal(revisionState({ id: "r0", submittedAt: at, rejectedAt: null }, form, true), "CANCELLED"); // was pending
  assert.equal(revisionState({ id: "r0", submittedAt: null, rejectedAt: null }, form, true), "CANCELLED"); // was a draft
  assert.equal(revisionState({ id: "r0", submittedAt: at, rejectedAt: at }, form, false), "REJECTED"); // earlier history stays
  assert.equal(revisionState({ id: "r0", submittedAt: at, rejectedAt: null }, { ...form, currentRevisionId: "r0" }, true), "CURRENT");
});

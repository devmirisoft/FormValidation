// Run: npx tsx --test tests/agreement.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { PERMISSIONS } from "../src/lib/permissions";
import { contentIntact, currentTurn, parseSignatureImage, sha256 } from "../src/lib/signatures";
import { MERGE_FIELDS, renderAgreementHtml, sanitizeAgreementHtml, unknownFields, type MergeValues } from "../src/modules/agreement/html";
import { agreementStanding, createSchema } from "../src/modules/agreement/schema";

const values = Object.fromEntries(MERGE_FIELDS.map((f) => [f.key, `v:${f.key}`])) as MergeValues;

test("sanitiser strips scripts, handlers, javascript: links and foreign styles, and says what it removed", () => {
  const { html, removed } = sanitizeAgreementHtml(
    `<p onclick="x()" style="color:red; text-align: center">Hi</p><script>alert(1)</script><img src=x onerror=alert(1)>` +
      `<a href="javascript:alert(1)">bad</a><a href="https://omsons.com">ok</a><iframe src="//evil"></iframe>` +
      `<div class="page-break"></div><div class="evil">x</div><style>p{}</style>`,
  );
  assert.ok(!/script|onerror|onclick|javascript|iframe|<img|<style|color/i.test(html), html);
  assert.match(html, /<p style="text-align: center">Hi<\/p>/);
  assert.match(html, /<a href="https:\/\/omsons.com">ok<\/a>/);
  assert.match(html, /<div class="page-break"><\/div>/);
  for (const r of ["<script>", "<img>", "onclick attribute", "javascript: link", "<iframe>", "<style>", "styles other than text-align"]) {
    assert.ok(removed.includes(r), `expected "${r}" in ${JSON.stringify(removed)}`);
  }
});

test("merge fields resolve, escape values, and can't smuggle markup or links", () => {
  const out = renderAgreementHtml(`<p>{{customer.name}} {{ customer.city }}</p><a href="{{customer.name}}">x</a>`, {
    ...values,
    "customer.name": `javascript:alert(1)<script>`,
  }, "final");
  assert.ok(!/<script|href="javascript/i.test(out.html), out.html);
  assert.match(out.html, /v:customer\.city/);
});

test("unknown fields block sending; empty ones only warn", () => {
  assert.deepEqual(unknownFields("{{customer.name}} {{customer.nmae}} {{nope}}"), ["customer.nmae", "nope"]);
  const preview = renderAgreementHtml("{{customer.gstin}} {{nope}}", { ...values, "customer.gstin": "" }, "preview");
  assert.deepEqual(preview.unknown, ["nope"]);
  assert.deepEqual(preview.empty, ["customer.gstin"]);
  assert.match(preview.html, /class="merge-missing"/);
  assert.doesNotMatch(renderAgreementHtml("{{customer.gstin}}", { ...values, "customer.gstin": "" }, "final").html, /merge-missing/);
});

test("signing order: every customer signatory (by order) before Omsons", () => {
  const rows = [
    { id: "o1", party: "OMSONS" as const, order: 1, signedAt: null },
    { id: "c2", party: "CUSTOMER" as const, order: 3, signedAt: null },
    { id: "c1", party: "CUSTOMER" as const, order: 2, signedAt: null },
  ];
  assert.equal(currentTurn(rows)?.id, "c1");
  assert.equal(currentTurn(rows.map((r) => (r.id === "c1" ? { ...r, signedAt: new Date() } : r)))?.id, "c2");
  assert.equal(currentTurn(rows.map((r) => (r.party === "CUSTOMER" ? { ...r, signedAt: new Date() } : r)))?.id, "o1");
  assert.equal(currentTurn(rows.map((r) => ({ ...r, signedAt: new Date() }))), null);
});

test("content hash: any edit after send is detected", () => {
  const html = "<p>Agreed terms</p>";
  assert.equal(contentIntact(html, sha256(html)), true);
  assert.equal(contentIntact("<p>Agreed terms.</p>", sha256(html)), false);
  assert.equal(contentIntact(null, null), false);
});

test("signature images: PNG only, and not trivially small", () => {
  const png = (w: number, h: number) => {
    const b = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
    b.writeUInt32BE(13, 8);
    b.write("IHDR", 12, "ascii");
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return `data:image/png;base64,${b.toString("base64")}`;
  };
  assert.equal(parseSignatureImage(png(120, 40)).ok, true);
  assert.equal(parseSignatureImage(png(10, 10)).ok, false);
  assert.equal(parseSignatureImage(`data:image/png;base64,${Buffer.from("%PDF-1.4 not a png").toString("base64")}`).ok, false);
  assert.equal(parseSignatureImage("data:image/svg+xml;base64,PHN2Zz4=").ok, false);
});

test("agreement permissions: admin approves, staff view only, QC Head nothing", () => {
  assert.deepEqual(PERMISSIONS.agreement.ADMIN, ["view", "create", "edit", "approve"]);
  assert.deepEqual(PERMISSIONS.agreement.STAFF, ["view"]);
  assert.deepEqual(PERMISSIONS.agreement.QC_HEAD, []);
});

test("dashboard standing follows the newest version the customer can act on", () => {
  const v = (version: number, status: "DRAFT" | "AWAITING_SIGNATURES" | "SIGNED" | "VOID", more: Partial<{ sent: boolean; pendingChanges: number; fromChangeRequest: boolean }> = {}) =>
    ({ version, status, sent: status !== "DRAFT", pendingChanges: 0, fromChangeRequest: false, ...more });
  assert.equal(agreementStanding([v(1, "DRAFT")]), null); // never sent
  assert.equal(agreementStanding([v(1, "AWAITING_SIGNATURES")]), "inProcess");
  assert.equal(agreementStanding([v(1, "AWAITING_SIGNATURES", { pendingChanges: 1 })]), "changesRequested");
  // Change approved: v1 superseded, v2 drafted from the request and not sent yet.
  assert.equal(agreementStanding([v(1, "VOID"), v(2, "DRAFT", { fromChangeRequest: true })]), "changesRequested");
  assert.equal(agreementStanding([v(1, "VOID"), v(2, "AWAITING_SIGNATURES")]), "inProcess");
  // A new draft an admin made after signing stays hidden: still approved.
  assert.equal(agreementStanding([v(2, "DRAFT"), v(1, "SIGNED")]), "approved");
  assert.equal(agreementStanding([v(1, "VOID")]), "inProcess"); // replaced; the next version is on its way
});

test("a new agreement is universal (no title) or personalised (title required)", () => {
  assert.ok(createSchema.safeParse({ type: "UNIVERSAL", customerId: "c1", title: "" }).success);
  assert.ok(createSchema.safeParse({ type: "PERSONALISED", customerId: "c1", title: "NDA" }).success);
  assert.ok(!createSchema.safeParse({ type: "PERSONALISED", customerId: "c1", title: " " }).success);
  assert.ok(!createSchema.safeParse({ customerId: "c1", title: "NDA" }).success);
});

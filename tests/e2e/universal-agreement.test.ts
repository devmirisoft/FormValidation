import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { baseUrl, launchBrowser, signIn, testDb } from "./support";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

test("publishing a new universal version retires the old one and never touches a signed agreement", { timeout: 240_000 }, async (t) => {
  const db = await testDb();
  t.after(() => db.$disconnect());
  const admin = await db.user.findUniqueOrThrow({ where: { username: "e2e-admin" } });
  const customer = await db.user.findUniqueOrThrow({ where: { username: "customer.dev" } });
  assert.ok(customer.customerId);

  // v1, published, with one agreement made from it and signed by everyone, and one still waiting for signatures.
  const v1 = await db.universalAgreementVersion.create({
    data: {
      version: 1, status: "PUBLISHED", title: "Service agreement", bodyHtml: "<h1>Service agreement</h1>\n<p>Terms for {{customer.name}}.</p>\n",
      createdById: admin.id, publishedById: admin.id, publishedAt: new Date(),
    },
  });
  const signedHtml = "<h1>Service agreement</h1><p>Terms for Sabarmati.</p>";
  const signed = await db.agreement.create({
    data: {
      number: "AGR-9101", title: v1.title, bodyHtml: v1.bodyHtml, renderedHtml: signedHtml, contentHash: sha(signedHtml),
      status: "SIGNED", sentAt: new Date(), completedAt: new Date(), customerId: customer.customerId, createdById: admin.id,
      universalAgreementVersionId: v1.id,
      signatories: {
        create: [
          { userId: customer.id, name: customer.name, designation: "QA", party: "CUSTOMER", order: 1, method: "TYPED", signedAt: new Date(), signedIp: "127.0.0.1" },
          { userId: admin.id, name: admin.name, designation: "Authorised signatory", party: "OMSONS", order: 2, method: "DRAWN", signedAt: new Date(), signedIp: "127.0.0.1" },
        ],
      },
    },
  });
  const unsignedHtml = "<h1>Service agreement</h1><p>Unsigned.</p>";
  const unsigned = await db.agreement.create({
    data: {
      number: "AGR-9102", title: v1.title, bodyHtml: v1.bodyHtml, renderedHtml: unsignedHtml, contentHash: sha(unsignedHtml),
      status: "AWAITING_SIGNATURES", sentAt: new Date(), customerId: customer.customerId, createdById: admin.id, universalAgreementVersionId: v1.id,
      signatories: { create: { userId: customer.id, name: customer.name, designation: "QA", party: "CUSTOMER", order: 1 } },
    },
  });
  const snapshot = async () => JSON.stringify(await db.agreement.findUniqueOrThrow({ where: { id: signed.id }, include: { signatories: { orderBy: { order: "asc" } } } }));
  const before = await snapshot();

  const origin = baseUrl();
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);

  // Entry point → the published v1 (read-only) → Edit makes draft v2 and opens it in the editor.
  await page.goto(`${origin}/customers`);
  await page.getByRole("link", { name: "Agreement", exact: true }).click();
  await page.waitForURL("**/customers/agreement");
  await page.getByText("Version 1", { exact: false }).first().waitFor();
  await page.getByRole("button", { name: "Edit" }).click();
  const source = page.getByRole("textbox", { name: "Agreement HTML source" });
  await source.waitFor();
  assert.ok(page.url().endsWith("/customers/agreement"));
  const doc = () => page.locator(".cm-content").evaluate((el) => (el as HTMLElement).innerText);

  // Drag a field to the very start of line 2, then Enter on another chip inserts at the cursor (right after it).
  const line2 = page.locator(".cm-line").nth(1);
  await page.getByRole("button", { name: "Insert Company name" }).dragTo(line2, { targetPosition: { x: 1, y: 8 } });
  await page.getByRole("button", { name: "Insert Customer code" }).focus();
  await page.keyboard.press("Enter");
  assert.match((await doc()).split("\n")[1], /^\{\{customer\.name\}\}\{\{customer\.code\}\}<p>Terms/);

  // The preview shows labels; an unknown token blocks publishing until removed.
  const preview = page.getByRole("region", { name: "Preview" });
  await preview.getByText("«Company name»").first().waitFor();
  await source.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("{{customer.address}}");
  await preview.getByText(/Unknown field \{\{customer\.address\}\}/).waitFor();
  assert.ok(await page.getByRole("button", { name: "Publish" }).isDisabled());
  for (let i = 0; i < "{{customer.address}}".length; i++) await page.keyboard.press("Backspace");
  await page.waitForFunction(() => !document.body.innerText.includes("Unknown field"));

  await page.getByRole("button", { name: "Publish" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Signed agreements and drafts will not change.").waitFor();
  await dialog.getByRole("button", { name: "Publish" }).click();
  await page.waitForURL(/\/customers\/agreement\/(?!history)[^/]+$/, { timeout: 120_000 });

  const versions = await db.universalAgreementVersion.findMany({ orderBy: { version: "asc" } });
  assert.deepEqual(versions.map((v) => [v.version, v.status]), [[1, "RETIRED"], [2, "PUBLISHED"]]);
  assert.ok(versions[0].retiredAt);
  assert.match(versions[1].bodyHtml, /\{\{customer\.name\}\}\{\{customer\.code\}\}<p>Terms/);

  // The signed agreement is byte-for-byte as it was.
  assert.equal(await snapshot(), before);

  // The unsigned one was replaced and re-sent on v2, signed for Omsons by the publishing admin.
  const old = await db.agreement.findUniqueOrThrow({ where: { id: unsigned.id }, include: { nextVersion: { include: { signatories: true } } } });
  assert.equal(old.status, "VOID");
  assert.equal(old.renderedHtml, unsignedHtml);
  assert.equal(old.nextVersion?.status, "AWAITING_SIGNATURES");
  assert.equal(old.nextVersion?.universalAgreementVersionId, versions[1].id);
  assert.deepEqual(old.nextVersion?.signatories.map((s) => [s.party, s.userId]).sort(), [["CUSTOMER", customer.id], ["OMSONS", admin.id]]);

  // v1 stays viewable.
  await page.goto(`${origin}/customers/agreement/${v1.id}`);
  await page.getByText("Retired", { exact: true }).first().waitFor();

  // Non-admins: no button, and the routes are a 404.
  const other = await browser.newPage();
  await signIn(other, "nsm.dev", process.env.DEV_USER_PASSWORD!);
  await other.goto(`${origin}/customers`);
  assert.equal(await other.getByRole("link", { name: "Agreement", exact: true }).count(), 0);
  for (const path of ["/customers/agreement", "/customers/agreement/history", `/customers/agreement/${v1.id}`]) {
    assert.equal((await other.goto(origin + path))?.status(), 404, path);
  }
});

test("a customer has one agreement: universal or personalised, and a second is refused", { timeout: 240_000 }, async (t) => {
  const db = await testDb();
  t.after(() => db.$disconnect());
  const admin = await db.user.findUniqueOrThrow({ where: { username: "e2e-admin" } });
  const base = await db.customer.findFirstOrThrow({ where: { status: "ACTIVE" } });
  const universal = await db.universalAgreementVersion.findFirstOrThrow({ where: { status: "PUBLISHED" } }); // from the test above
  const newCustomer = (n: number) => db.customer.create({
    data: {
      customerCode: `E2E-ONE-${n}`, name: `One Agreement ${n}`, type: "INTERNATIONAL", addressLine1: "1 Test Street", city: "London", state: "London",
      country: "United Kingdom", postalCode: "TEST 1", paymentTerms: "ADVANCE", assignedStaffId: base.assignedStaffId, createdById: admin.id,
    },
  });
  const [a, b] = [await newCustomer(1), await newCustomer(2)];

  const browser = await launchBrowser();
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);
  const open = async (id: string) => {
    await page.goto(`${baseUrl()}/customers/${id}`);
    await page.getByRole("link", { name: "Agreement", exact: true }).click();
  };

  // A second tab left open on the form, to submit after the agreement exists.
  const stale = await context.newPage();
  await stale.goto(`${baseUrl()}/customers/${a.id}/agreements/new`);
  await stale.getByRole("radio", { name: /Personalised/ }).check();
  await stale.getByLabel("Title").fill("Second agreement");

  await open(a.id);
  await page.getByRole("button", { name: "Create draft" }).click(); // universal is preselected
  await page.waitForURL("**/edit");
  const first = await db.agreement.findFirstOrThrow({ where: { customerId: a.id } });
  assert.equal(first.universalAgreementVersionId, universal.id);
  assert.equal(first.bodyHtml, universal.bodyHtml);

  await stale.getByRole("button", { name: "Create draft" }).click();
  await stale.getByText("already has an agreement").waitFor();
  assert.equal(await db.agreement.count({ where: { customerId: a.id } }), 1);

  await open(a.id);
  await page.waitForURL(`**/agreements/${first.id}/edit`);

  await open(b.id);
  await page.getByRole("radio", { name: /Personalised/ }).check();
  await page.getByLabel("Title").fill("Special terms");
  await page.getByRole("button", { name: "Create draft" }).click();
  await page.waitForURL("**/edit");
  const personal = await db.agreement.findFirstOrThrow({ where: { customerId: b.id } });
  assert.equal(personal.title, "Special terms");
  assert.equal(personal.universalAgreementVersionId, null);
});

test("a sent agreement can't be voided, only replaced by a new version", { timeout: 120_000 }, async (t) => {
  const db = await testDb();
  t.after(() => db.$disconnect());
  const admin = await db.user.findUniqueOrThrow({ where: { username: "e2e-admin" } });
  const signer = await db.user.findUniqueOrThrow({ where: { username: "customer.dev" } });
  const html = "<p>Mandatory terms.</p>";
  const sent = await db.agreement.create({
    data: {
      number: "AGR-9201", title: "Mandatory agreement", bodyHtml: html, renderedHtml: html, contentHash: sha(html), status: "AWAITING_SIGNATURES",
      sentAt: new Date(), customerId: signer.customerId!, createdById: admin.id,
      signatories: { create: { userId: signer.id, name: signer.name, designation: "QA", party: "CUSTOMER", order: 1 } },
    },
  });
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);
  await page.goto(`${baseUrl()}/customers/${sent.customerId}/agreements/${sent.id}`);
  await page.getByRole("button", { name: "New version" }).click();
  assert.equal(await page.getByRole("button", { name: /void/i }).count(), 0);
  await page.getByRole("button", { name: "Create new version" }).click();
  await page.waitForURL("**/edit");
  const old = await db.agreement.findUniqueOrThrow({ where: { id: sent.id }, include: { nextVersion: true } });
  assert.equal(old.status, "VOID");
  assert.equal(old.voidReason, "Replaced by version 2");
  assert.equal(old.nextVersion?.status, "DRAFT");
  assert.ok(await db.notification.findFirst({ where: { userId: signer.id, title: { startsWith: "Agreement being replaced: AGR-9201" } } }));
});

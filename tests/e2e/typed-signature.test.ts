import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { baseUrl, launchBrowser, signIn, testDb } from "./support";

async function signWithTypedName(page: Page, name: string) {
  await page.getByRole("button", { name: "Sign here" }).click();
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByRole("textbox", { name: "Type your full name" }).fill(name);
  const preview = page.getByRole("img", { name: "Typed signature preview" });
  await preview.waitFor();
  assert.match(await preview.getAttribute("src") ?? "", /^data:image\/png;base64,/);
  await page.getByLabel("I have read and agree to this agreement").check();
  await page.getByRole("button", { name: "Confirm signature" }).click();
  await page.getByRole("img", { name: `Signature of ${name}` }).waitFor();
}

test("typed signatures load the local font and persist as PNG images", { timeout: 90_000 }, async (t) => {
  const db = await testDb();
  t.after(() => db.$disconnect());
  const [customer, admin] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { username: "customer.dev" } }),
    db.user.findUniqueOrThrow({ where: { username: "e2e-admin" } }),
  ]);
  assert.ok(customer.customerId);
  const document = "<h1>Typed signature fixture</h1><p>The parties agree to the scope of the validation study.</p>";
  const agreement = await db.agreement.create({
    data: {
      number: "AGR-9002",
      type: "NDA",
      title: "Typed signature fixture",
      bodyHtml: document,
      renderedHtml: document,
      contentHash: createHash("sha256").update(document).digest("hex"),
      status: "AWAITING_SIGNATURES",
      sentAt: new Date(),
      customerId: customer.customerId,
      createdById: admin.id,
      signatories: { create: [
        { userId: customer.id, name: customer.name, designation: "Head of QC", party: "CUSTOMER", order: 1 },
        { userId: admin.id, name: admin.name, designation: "Administrator", party: "OMSONS", order: 2 },
      ] },
    },
  });

  const browser = await launchBrowser();
  t.after(() => browser.close());
  const origin = baseUrl();
  const url = `${origin}/customers/${customer.customerId}/agreements/${agreement.id}`;
  const customerPage = await browser.newPage();
  await signIn(customerPage, customer.username, process.env.DEV_USER_PASSWORD!);
  await customerPage.goto(url);
  const font = customerPage.waitForResponse((response) => /\.ttf$/.test(new URL(response.url()).pathname));
  await signWithTypedName(customerPage, customer.name);
  const fontResponse = await font;
  assert.ok(fontResponse.ok());
  assert.equal(new URL(fontResponse.url()).origin, origin);

  const adminPage = await browser.newPage();
  await signIn(adminPage, admin.username, process.env.ADMIN_INITIAL_PASSWORD!);
  await adminPage.goto(url);
  await signWithTypedName(adminPage, admin.name);

  const completed = await db.agreement.findUniqueOrThrow({
    where: { id: agreement.id },
    include: { signatories: { include: { signatureFile: true } } },
  });
  assert.equal(completed.status, "SIGNED");
  for (const signer of completed.signatories) {
    assert.equal(signer.method, "TYPED");
    assert.equal(signer.signatureFile?.mimeType, "image/png");
    assert.ok(signer.signedAt);
  }
});

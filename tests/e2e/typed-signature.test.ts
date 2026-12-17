import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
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
  const document = `<h1>Validation services agreement</h1>
<p>Omsons and Sabarmati Lifesciences agree on the scope, responsibilities and confidentiality of the filter validation study.</p>
<h2>Scope and deliverables</h2>
<p>Omsons will document test conditions, findings and deviations in the final validation report.</p>
<table>
  <thead><tr><th>Study</th><th>Deliverable</th></tr></thead>
  <tbody><tr><td>Compatibility</td><td>Test observations and summary</td></tr>
  <tr><td>Integrity</td><td>Bubble point and diffusion flow results</td></tr></tbody>
</table>
<h2>Confidentiality</h2>
<p>Both parties will use the test results and product information only for the agreed study.</p>`;
  const agreement = await db.agreement.create({
    data: {
      number: "AGR-9002",
      type: "NDA",
      title: "Filter validation agreement",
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

  await t.test("agreement list, editor, signed view and print fit the target widths", async () => {
    const draft = await db.agreement.findUniqueOrThrow({
      where: { number_version: { number: "AGR-0001", version: 1 } },
      include: { customer: true },
    });
    await db.companySettings.create({ data: {
      id: 1, legalName: "Omsons Glassware Pvt. Ltd.", address: "Industrial Area, Ambala Cantt\nHaryana 133001, India",
      state: "Haryana", stateCode: "06", gstin: "06AAACO1234A1Z5", pan: "AAACO1234A",
      email: "accounts@omsons.example.test", phone: "+91 00000 00000",
      bankName: "Fixture bank", accountName: "Omsons Glassware Pvt. Ltd.", accountNumber: "0000000000",
      ifsc: "TEST0000000", branch: "Ambala", defaultTerms: "As agreed between the parties.",
    } });
    const draftUrl = `${origin}/customers/${draft.customerId}/agreements/${draft.id}/edit`;
    await checkAgreementLayouts(adminPage, draftUrl, url, draft.customer.name);
  });
});

async function checkAgreementLayouts(page: Page, draftUrl: string, signedUrl: string, customerName: string) {
  const directory = process.env.E2E_SCREENSHOT_DIR;
  if (directory) await mkdir(directory, { recursive: true });
  const listUrl = signedUrl.slice(0, signedUrl.lastIndexOf("/agreements/")) + "?tab=agreements";
  const issues: string[] = [];
  page.on("pageerror", (error) => issues.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat|didn.t match/i.test(message.text())) issues.push(message.text());
  });

  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    const pages = [
      { name: "list", url: listUrl, ready: () => page.getByRole("row").filter({ hasText: "Filter validation agreement" }) },
      { name: "editor", url: draftUrl, ready: () => page.getByRole("heading", { name: "Edit draft", exact: true }) },
      { name: "signed", url: signedUrl, ready: () => page.getByRole("region", { name: "Signatures" }) },
      { name: "print", url: signedUrl + "/print", ready: () => page.getByRole("region", { name: "Signatures" }) },
    ];
    for (const screen of pages) {
      const response = await page.goto(screen.url);
      assert.equal(response?.status(), 200, screen.name);
      await screen.ready().waitFor();
      await page.getByRole("navigation", { name: "Breadcrumb" }).getByText(customerName, { exact: true }).waitFor({ state: "attached" });
      if (screen.name === "signed") {
        const current = page.getByRole("navigation", { name: "Breadcrumb" }).locator('[aria-current="page"]', { hasText: "AGR-9002 v1" });
        await current.waitFor();
        assert.ok(await current.evaluate((label) => label.scrollWidth <= label.clientWidth + 1), `The agreement number is clipped at ${width}px.`);
      }
      const layout = await page.evaluate(async () => {
        await document.fonts.ready;
        const broken = await Promise.all([...document.querySelectorAll<HTMLImageElement>("main img")].map(async (image) => {
          try { await image.decode(); return null; } catch { return image.alt; }
        }));
        const root = document.documentElement;
        const offenders = [...document.querySelectorAll<HTMLElement>("main *")].filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width && rect.right > root.clientWidth + 1 && !element.closest(".overflow-auto, .overflow-x-auto");
        }).slice(0, 4).map((element) => element.tagName + " " + element.className);
        return { overflow: root.scrollWidth - root.clientWidth, broken: broken.filter(Boolean), offenders };
      });
      if (layout.overflow > 1 || layout.broken.length) issues.push(`${screen.name} at ${width}: ${JSON.stringify(layout)}`);
      if (directory) {
        await page.screenshot({
          path: join(directory, `${screen.name}-${width}.png`),
          fullPage: true,
          animations: "disabled",
          style: "nextjs-portal { display: none !important; }",
        });
      }
    }
  }
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.getByRole("navigation", { name: "Main" }).isVisible(), false);
  assert.equal(await page.getByRole("button", { name: "Print or save as PDF", exact: true }).isVisible(), false);
  assert.equal(await page.getByRole("region", { name: "Signatures" }).getByRole("img").count(), 2);
  await page.emulateMedia({ media: "screen" });
  assert.deepEqual(issues, []);
}

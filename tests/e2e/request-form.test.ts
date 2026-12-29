import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, launchBrowser, signIn, testDb } from "./support";

test("the customer dropdown searches inside its menu", { timeout: 120_000 }, async (t) => {
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 800 } });
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);
  await page.goto(baseUrl() + "/fillForm");

  const trigger = page.locator("#customer:enabled");
  const search = page.getByPlaceholder("Search by name or customer code");
  const options = page.locator("#customer-list").getByRole("option");
  const shot = async (name: string) => {
    if (process.env.PICKER_SHOT) await page.waitForTimeout(400).then(() => page.screenshot({ path: `${process.env.PICKER_SHOT}/${name}.png` }));
  };
  await trigger.waitFor();
  assert.equal(await search.count(), 0);

  // Opens with the search box focused; the control itself, Escape and an outside click close it.
  await trigger.click();
  await search.waitFor();
  assert.ok(await search.evaluate((e) => e === document.activeElement));
  const all = await options.allTextContents();
  assert.ok(all.length > 1);
  await shot("desktop");
  await trigger.click();
  await search.waitFor({ state: "detached" });
  await trigger.click();
  await page.keyboard.press("Escape");
  await search.waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => document.activeElement?.id), "customer");
  await page.keyboard.press("ArrowDown");
  await search.waitFor();
  await page.getByRole("heading", { level: 2 }).first().click();
  await search.waitFor({ state: "detached" });

  // No match: says so, and Enter neither picks nor submits.
  await trigger.click();
  await search.fill("no such customer");
  await page.getByText("No matching customers.").waitFor();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#error-summary").count(), 0);

  // Search by code, pick with the keyboard.
  const target = all.at(-1)!;
  await search.fill(target.split(" · ").at(-1)!.toLowerCase());
  assert.deepEqual(await options.allTextContents(), [target]);
  await page.keyboard.press("Enter");
  await search.waitFor({ state: "detached" });
  assert.equal(await trigger.textContent(), target);

  // Phone width: reopens on the full list with the choice marked; picks with the mouse.
  await page.setViewportSize({ width: 375, height: 667 });
  await trigger.click();
  assert.equal(await options.count(), all.length);
  assert.equal(await page.locator("#customer-list [aria-selected=true]").textContent(), target);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await shot("phone");
  await options.first().click();
  await search.waitFor({ state: "detached" });
  assert.equal(await trigger.textContent(), all[0]);
});

test("all studies ticks everything and picks diffusion flow with a heads-up", { timeout: 120_000 }, async (t) => {
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 800 } });
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);
  await page.goto(baseUrl() + "/fillForm");

  const box = (name: string) => page.getByRole("checkbox", { name, exact: true });
  const all = box("All studies");
  const notice = page.getByRole("status").filter({ hasText: "Diffusion flow test is selected" });
  const partial = () => all.evaluate((e) => (e as HTMLInputElement).indeterminate);
  const studies = ["Adsorption study", "Physicochemical compatibility study", "Throughput study", "Bacterial retention study", "Extractable study", "Integrity study"];
  await page.locator("#studies-selected:enabled").waitFor();

  await box("Adsorption study").check();
  assert.equal(await partial(), true);
  await all.check();
  for (const s of studies) assert.equal(await box(s).isChecked(), true, s);
  assert.equal(await partial(), false);
  assert.equal(await box("Diffusion flow test").isChecked(), true);
  assert.equal(await box("Bubble point test").isChecked(), false);
  await notice.waitFor();
  if (process.env.PICKER_SHOT) await page.waitForTimeout(400).then(() => page.screenshot({ path: `${process.env.PICKER_SHOT}/studies.png` }));

  // The pick can be changed, and "all" keeps an integrity test chosen by hand, with no notice.
  await box("Bubble point test").check();
  await box("Diffusion flow test").uncheck();
  await notice.getByRole("button", { name: "Dismiss" }).click();
  await box("Throughput study").uncheck();
  assert.equal(await all.isChecked(), false);
  await all.check();
  assert.equal(await box("Bubble point test").isChecked(), true);
  assert.equal(await box("Diffusion flow test").isChecked(), false);
  assert.equal(await notice.count(), 0);

  await all.uncheck();
  for (const s of studies) assert.equal(await box(s).isChecked(), false, s);
  assert.equal(await box("Diffusion flow test").count(), 0);
});

test("pore sizes are marked recommended from the selected studies", { timeout: 120_000 }, async (t) => {
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 800 } });
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);
  await page.goto(baseUrl() + "/fillForm");
  await page.locator("#studies-selected:enabled").waitFor();

  const study = (name: string) => page.getByRole("checkbox", { name, exact: true });
  const group = page.getByRole("group", { name: "Pore size" });
  const pore = (name: string) => group.getByRole("checkbox", { name, exact: true });
  assert.equal(await group.getByText("Recommended", { exact: true }).count(), 0);

  await study("Bacterial retention study").check();
  await pore("0.2 µm Recommended").waitFor();
  await pore("0.45 µm").check();
  await study("Extractable study").check();
  assert.equal(await pore("0.45 µm Recommended").isChecked(), true, "the pick survives a study change");
  assert.equal(await pore("0.8 µm").count(), 1, "0.8 is never recommended");

  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    // The sidebar animates after a resize, so wait for the layout to settle.
    await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth, null, { timeout: 5_000 });
    await group.scrollIntoViewIfNeeded();
    if (process.env.PICKER_SHOT) await page.waitForTimeout(400).then(() => page.screenshot({ path: `${process.env.PICKER_SHOT}/pore-${width}.png` }));
  }
});

test("a customer added from the dropdown can be chosen without losing the form", { timeout: 120_000 }, async (t) => {
  const db = await testDb();
  const browser = await launchBrowser();
  const customerCode = "OMC-E2E-NEW";
  t.after(async () => {
    await browser.close();
    await db.customer.deleteMany({ where: { customerCode } });
    await db.$disconnect();
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 800 } });
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);
  await page.goto(baseUrl() + "/fillForm");
  const trigger = page.locator("#customer:enabled");
  await trigger.waitFor();
  await page.getByRole("checkbox", { name: "Adsorption study", exact: true }).check();

  // Offered above the list, also when nothing matches; from the keyboard, Enter follows it instead of picking.
  await trigger.click();
  const search = page.getByPlaceholder("Search by name or customer code");
  const add = page.getByRole("link", { name: "New customer" });
  await add.waitFor();
  if (process.env.PICKER_SHOT) await page.waitForTimeout(400).then(() => page.screenshot({ path: `${process.env.PICKER_SHOT}/new-customer.png` }));
  await search.fill("brand new");
  await page.getByText("No matching customers.").waitFor();
  await page.keyboard.press("Tab");
  const [byKey] = await Promise.all([page.waitForEvent("popup"), page.keyboard.press("Enter")]);
  await byKey.close();
  if (!(await search.isVisible())) await trigger.click();
  const [tab] = await Promise.all([page.waitForEvent("popup"), add.click()]);
  await tab.getByRole("heading", { name: "New customer" }).waitFor();
  assert.equal(new URL(tab.url()).pathname, "/customers/new");

  const admin = await db.user.findFirstOrThrow({ where: { role: "ADMIN" } });
  await db.customer.create({
    data: {
      customerCode, name: "Brand New Pharma", type: "DOMESTIC", gstin: "06ZZZPZ9999Z1Z5", pan: "ZZZPZ9999Z", addressLine1: "1 Test Road", city: "Ambala", state: "Haryana",
      country: "India", postalCode: "133001", paymentTerms: "ADVANCE", assignedStaffId: admin.id, createdById: admin.id,
    },
  });
  await tab.close();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event("focus"))); // headless tabs don't always send it
  if (!(await search.isVisible())) await trigger.click();
  await search.fill("brand new");
  await page.locator("#customer-list").getByRole("option", { name: /Brand New Pharma/ }).click();
  assert.equal(await trigger.textContent(), `Brand New Pharma · ${customerCode}`);
  assert.equal(await page.getByRole("checkbox", { name: "Adsorption study", exact: true }).isChecked(), true);
});

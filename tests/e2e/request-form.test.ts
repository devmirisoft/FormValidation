import assert from "node:assert/strict";
import { test } from "node:test";
import type { Locator } from "playwright-core";
import { baseUrl, launchBrowser, signIn } from "./support";

/** Picks from a searchable dropdown by typing into its search box. */
async function choose(trigger: Locator, search: string, option: string) {
  await trigger.click();
  const menu = trigger.page().getByRole("dialog", { name: "Search units" });
  await menu.getByRole("combobox").fill(search);
  await menu.getByRole("option").filter({ hasText: option }).first().click();
  await menu.waitFor({ state: "detached" });
}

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

test("a q.s. unit clears and disables the component's value, singly and in bulk", { timeout: 120_000 }, async (t) => {
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 800 } });
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);
  await page.goto(baseUrl() + "/fillForm");
  await page.locator("#studies-selected:enabled").waitFor();

  const value = (n: number) => page.getByLabel(`Component ${n} value`, { exact: true });
  const units = (n: number) => page.getByLabel(`Component ${n} units`, { exact: true });
  await value(1).fill("5");
  for (const unit of ["q.s. to 1 mL", "q.s. to 1 liter"]) {
    await choose(units(1), unit, unit);
    assert.equal(await value(1).isDisabled(), true, unit);
    assert.equal(await value(1).inputValue(), "", unit);
    await choose(units(1), "mg/mL", "mg/mL");
    assert.equal(await value(1).isEnabled(), true);
    await value(1).fill("5");
  }

  await page.getByRole("button", { name: "Add component" }).click();
  await value(2).fill("7");
  await page.getByLabel("Select component 2", { exact: true }).check();
  await choose(page.locator("#bulk-unit"), "q.s. to 1 mL", "q.s. to 1 mL");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  assert.equal(await value(1).inputValue(), "5", "rows that aren't ticked keep their value");
  assert.equal(await value(2).isDisabled(), true);
  assert.equal(await value(2).inputValue(), "");

  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth, null, { timeout: 5_000 });
    await units(2).scrollIntoViewIfNeeded();
    if (process.env.PICKER_SHOT) await page.waitForTimeout(400).then(() => page.screenshot({ path: `${process.env.PICKER_SHOT}/qs-${width}.png` }));
  }
});

test("units are searched in a menu the components table doesn't clip", { timeout: 120_000 }, async (t) => {
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 800 } });
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);
  await page.goto(baseUrl() + "/fillForm");
  await page.locator("#studies-selected:enabled").waitFor();

  const units = page.getByLabel("Component 1 units", { exact: true });
  const menu = page.getByRole("dialog", { name: "Search units" });
  const search = menu.getByRole("combobox");
  const options = menu.getByRole("option");
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await units.evaluate((e) => e.scrollIntoView({ block: "center", inline: "center" }));
    await units.click();
    assert.ok(await options.count() > 100);
    assert.ok(await search.evaluate((e) => e === document.activeElement));
    // Whole menu inside the window, and really on top: nothing clips or covers its corners.
    assert.ok(await menu.evaluate((m) => {
      const r = m.getBoundingClientRect();
      const inside = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      return inside && [[r.left + 12, r.top + 12], [r.right - 12, r.bottom - 12]].every(([x, y]) => m.contains(document.elementFromPoint(x, y)));
    }), `menu fits at ${width}px`);
    if (process.env.PICKER_SHOT) await page.waitForTimeout(400).then(() => page.screenshot({ path: `${process.env.PICKER_SHOT}/units-${width}.png` }));
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "detached" });
  }

  // Typed without the special characters, by name, and with the keyboard; Enter never submits the form.
  await units.click();
  await search.fill("ug/cm2");
  assert.deepEqual(await options.allTextContents(), ["µg/cm²"]);
  await search.fill("normality");
  assert.equal(await options.count(), 1);
  await search.fill("no such unit");
  await page.getByText("No matching units.").waitFor();
  await search.fill("ppm");
  await page.keyboard.press("Enter");
  await menu.waitFor({ state: "detached" });
  assert.equal(await units.textContent(), "ppm");
  assert.equal(await page.locator("#error-summary").count(), 0);
});

test("a new customer is added in a pop-up and chosen without losing the form", { timeout: 120_000 }, async (t) => {
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 800 } });
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);
  await page.goto(baseUrl() + "/fillForm");
  const trigger = page.locator("#customer:enabled");
  const search = page.getByPlaceholder("Search by name or customer code");
  const dialog = page.getByRole("dialog", { name: "New customer" });
  const field = (label: string) => dialog.getByLabel(label);
  const shot = async (name: string) => {
    if (process.env.PICKER_SHOT) await page.waitForTimeout(400).then(() => page.screenshot({ path: `${process.env.PICKER_SHOT}/${name}.png` }));
  };
  const add = async () => {
    await trigger.click();
    await page.getByRole("button", { name: "New customer" }).click();
    await dialog.waitFor();
  };
  await trigger.waitFor();
  await page.getByRole("checkbox", { name: "Adsorption study", exact: true }).check();

  // Offered when nothing matches too; from the keyboard, Enter opens it instead of picking.
  await trigger.click();
  await search.fill("brand new");
  await page.getByText("No matching customers.").waitFor();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await dialog.waitFor();
  assert.equal(await search.count(), 0);
  await shot("popup");

  // Escape keeps what was typed, Cancel discards it.
  await field("Company name").fill("Half typed");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => document.activeElement?.id), "customer");
  await add();
  assert.equal(await field("Company name").inputValue(), "Half typed");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await dialog.waitFor({ state: "hidden" });
  await add();
  assert.equal(await field("Company name").inputValue(), "");

  // Errors stay in the pop-up and don't submit the request behind it.
  await dialog.getByRole("button", { name: "Create customer" }).click();
  await dialog.getByText("Check the highlighted fields and try again.").waitFor();
  assert.equal(await page.locator("#error-summary").count(), 0);
  await page.setViewportSize({ width: 375, height: 667 });
  assert.ok(await dialog.evaluate((d) => [d, ...d.querySelectorAll("div")].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).overflowX === "visible")));
  await shot("popup-phone");
  await page.setViewportSize({ width: 1440, height: 800 });

  await field("Company name").fill("Zenith Quartz Labs");
  await field("Address line 1").fill("1 Test Road");
  await field("City").fill("Ambala");
  await field("State or union territory").selectOption("Haryana");
  await field("PIN code").fill("133001");
  await field("GSTIN").fill("06ZZZPZ9999Z1Z5");
  await dialog.getByText("Advance", { exact: true }).click();
  await field("Assigned to").selectOption({ index: 1 });
  await dialog.locator("[id$=-name][id^=contact]").fill("Test Contact");
  await field("Designation").selectOption("DIRECTOR");
  await field("Phone").fill("9876543210");
  await field("Email").fill("contact@zenith.example.test");
  await shot("popup-filled");
  await dialog.getByRole("button", { name: "Create customer" }).click();
  await dialog.waitFor({ state: "hidden" });

  // Back on the same form: the new customer is chosen and earlier answers are still there.
  assert.match((await trigger.textContent())!, /^Zenith Quartz Labs · OMC-\d+$/);
  assert.equal(new URL(page.url()).pathname, "/fillForm");
  assert.equal(await page.getByRole("checkbox", { name: "Adsorption study", exact: true }).isChecked(), true);
  await shot("popup-done");
});

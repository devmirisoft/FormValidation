import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, launchBrowser, signIn } from "./support";

test("row actions menu pops up, dismisses, and stays in the window while scrolling", { timeout: 120_000 }, async (t) => {
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 700 } });
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);
  await page.goto(baseUrl() + "/projects?filtered=1");

  const trigger = page.getByRole("button", { name: "Actions for OFV-0001" });
  const menu = page.locator("[popover]:popover-open");
  const isOpen = async (open: boolean) => menu.waitFor({ state: open ? "visible" : "detached" });
  const settle = () => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const inWindow = async (width: number, height: number) => {
    await settle();
    const b = (await menu.boundingBox())!;
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, JSON.stringify(b));
  };

  // Opening doesn't stretch the row; outside click, Escape and the button itself close it.
  await trigger.waitFor();
  const rowHeight = () => page.getByRole("row").filter({ has: trigger }).evaluate((e) => e.getBoundingClientRect().height);
  const closedHeight = await rowHeight();
  await trigger.click();
  await isOpen(true);
  assert.equal(await rowHeight(), closedHeight);
  await inWindow(1440, 700);
  if (process.env.ROW_MENU_SHOT) await page.waitForTimeout(400).then(() => page.screenshot({ path: `${process.env.ROW_MENU_SHOT}/desktop.png` }));
  await page.mouse.click(700, 650);
  await isOpen(false);
  assert.equal(new URL(page.url()).pathname, "/projects");
  await trigger.click();
  await isOpen(true);
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "View request");
  await page.keyboard.press("Escape");
  await isOpen(false);
  await trigger.click();
  await isOpen(true);
  await trigger.click();
  await isOpen(false);

  // Scrolling: pinned inside the window until the row is a whole menu length out of view, then it closes.
  await page.evaluate(() => { document.body.style.padding = "900px 0 2000px"; });
  await trigger.evaluate((e) => window.scrollBy(0, e.getBoundingClientRect().top - 300));
  await trigger.click();
  await isOpen(true);
  await settle();
  const height = (await menu.boundingBox())!.height;
  const rowBottomTo = (y: number) => trigger.evaluate((e, to) => window.scrollBy(0, e.getBoundingClientRect().bottom - to), y);
  for (const y of [650, 100, 0, -(height - 10)]) {
    await rowBottomTo(y);
    await inWindow(1440, 700);
  }
  await rowBottomTo(-(height + 10));
  await isOpen(false);

  // Phone width, and the dialog opened from the menu survives clicks inside it.
  await page.setViewportSize({ width: 375, height: 667 });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  await isOpen(true);
  await inWindow(375, 667);
  if (process.env.ROW_MENU_SHOT) await page.waitForTimeout(400).then(() => page.screenshot({ path: `${process.env.ROW_MENU_SHOT}/phone.png` }));
  await menu.getByRole("button", { name: "Cancel request" }).click();
  const dialog = page.getByRole("dialog", { name: "Cancel OFV-0001?" });
  await dialog.getByLabel("Reason").fill("Typed in the dialog");
  await dialog.getByRole("button", { name: "Back" }).click();
  await dialog.waitFor({ state: "hidden" });
});

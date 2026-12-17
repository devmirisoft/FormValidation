import assert from "node:assert/strict";
import { test } from "node:test";
import nextConfig from "../../next.config";
import { baseUrl, launchBrowser, signIn } from "./support";

test("customers use the renamed route and legacy links redirect", { timeout: 60_000 }, async (t) => {
  const origin = baseUrl();
  const redirects = await nextConfig.redirects!();
  const legacy = redirects.find(({ destination }) => destination === "/customers/:path*");
  assert.ok(legacy, "the permanent customer redirect must be configured");
  const url = legacy.source.replace(":path*", "old-id");
  const redirect = await fetch(origin + url + "?tab=agreements", { redirect: "manual" });
  assert.equal(redirect.status, 308);
  assert.equal(new URL(redirect.headers.get("location") ?? "", origin).href, origin + "/customers/old-id?tab=agreements");

  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);
  const response = await page.goto(origin + "/customers");
  assert.equal(response?.status(), 200);
  await page.getByRole("heading", { name: "Customers" }).waitFor();
  await page.getByText("Sabarmati Lifesciences Pvt. Ltd.", { exact: true }).waitFor();
});

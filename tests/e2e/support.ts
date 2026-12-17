import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";

export function baseUrl() {
  const origin = process.env.E2E_BASE_URL;
  assert.ok(origin, "Run the browser suite through npm run test:e2e.");
  return origin;
}

export const launchBrowser = () => chromium.launch({
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
});

export async function signIn(page: Page, username: string, password: string) {
  await page.goto(`${baseUrl()}/login`);
  await page.getByLabel("Username or email").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
}

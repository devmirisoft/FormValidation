import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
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

export function testAppDirectory() {
  const directory = process.env.E2E_APP_DIR;
  assert.ok(directory, "Run the browser suite through npm run test:e2e.");
  return directory;
}

export async function testDb() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.match(url.pathname, /_test$/);
  assert.match(url.searchParams.get("schema") ?? "", /^e2e_[a-f0-9]{16}$/);
  const { db } = await import(pathToFileURL(join(testAppDirectory(), "src/lib/db.ts")).href) as typeof import("../../src/lib/db");
  return db;
}

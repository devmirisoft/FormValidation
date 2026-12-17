import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, launchBrowser, signIn, testDb } from "./support";

test("breadcrumbs resolve records on direct loads and client navigation", { timeout: 90_000 }, async (t) => {
  const db = await testDb();
  t.after(() => db.$disconnect());
  const [agreement, project, staff] = await Promise.all([
    db.agreement.findUniqueOrThrow({ where: { number_version: { number: "AGR-0001", version: 1 } }, include: { customer: true } }),
    db.project.findUniqueOrThrow({ where: { number: "OFV-0001" } }),
    db.user.findUniqueOrThrow({ where: { username: "rsm.dev" } }),
  ]);
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const origin = baseUrl();
  await signIn(page, "e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!);

  const customerPath = `/customers/${agreement.customerId}`;
  const agreementPath = `${customerPath}/agreements/${agreement.id}`;
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  await page.goto(origin + agreementPath + "/edit");
  await breadcrumb.getByRole("link", { name: agreement.customer.name }).waitFor();
  await breadcrumb.getByRole("link", { name: "AGR-0001 v1" }).click();
  await page.waitForURL(origin + agreementPath);
  await breadcrumb.locator('[aria-current="page"]', { hasText: "AGR-0001 v1" }).waitFor();
  assert.doesNotMatch(await breadcrumb.innerText(), new RegExp(`${agreement.id}|${agreement.customerId}`));

  const paths = [
    [`/projects/${project.id}/request`, "OFV-0001"],
    [`/fillForm/${project.id}`, "OFV-0001"],
    [`/staff/${staff.id}/edit`, staff.name],
    [`/accounts/ledger/${agreement.customerId}`, agreement.customer.name],
  ];
  for (const [route, expected] of paths) {
    await page.goto(origin + route);
    await breadcrumb.getByText(expected, { exact: true }).waitFor();
  }
});

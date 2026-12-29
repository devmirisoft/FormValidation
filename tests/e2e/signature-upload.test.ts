import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { baseUrl, launchBrowser, signIn, testDb } from "./support";

test("a signature image uploaded on the form shows to reviewers, on paper and to the signatory", { timeout: 240_000 }, async (t) => {
  const db = await testDb();
  const browser = await launchBrowser();
  t.after(async () => {
    await browser.close();
    await db.$disconnect();
  });
  const origin = baseUrl();
  const as = async (username: string, password: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    page.setDefaultTimeout(45_000);
    await signIn(page, username, password);
    return page;
  };
  const shot = async (page: Page, name: string) => {
    if (process.env.PICKER_SHOT) await page.getByRole("img", { name: "Signature of Kiran Patel" }).evaluate((e) => e.scrollIntoView({ block: "center" })).then(() => page.waitForTimeout(400)).then(() => page.screenshot({ path: `${process.env.PICKER_SHOT}/${name}.png` }));
  };
  const [admin, qc] = await Promise.all([as("e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!), as("qchead.dev", process.env.DEV_USER_PASSWORD!)]);
  const png = await admin.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 300;
    c.height = 90;
    const g = c.getContext("2d")!;
    g.lineWidth = 4;
    g.moveTo(10, 70);
    g.bezierCurveTo(90, -40, 120, 140, 290, 20);
    g.stroke();
    return c.toDataURL("image/png").split(",")[1];
  });
  const loaded = async (page: Page, alt: string) => {
    const img = page.getByRole("img", { name: alt, exact: true });
    await img.waitFor();
    await img.scrollIntoViewIfNeeded();
    await page.waitForFunction((a) => [...document.images].some((i) => i.alt === a && i.naturalWidth === 300), alt);
    return img;
  };

  // New request: the image is previewed before the draft exists, and typing during the upload isn't lost.
  await admin.goto(`${origin}/fillForm`);
  await admin.locator("#customer:enabled").click();
  await admin.locator("#customer-list").getByRole("option").first().click();
  const input = admin.locator("#signatories-0-signature");
  await input.setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("%PDF-1.7 not an image") });
  await admin.getByText("Upload a PNG or JPG file.").waitFor();
  await input.setInputFiles({ name: "kiran.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await admin.getByLabel("Signatory 1 name").fill("Kiran Patel");
  await loaded(admin, "Signature of Kiran Patel");
  assert.equal(await admin.getByLabel("Signatory 1 name").inputValue(), "Kiran Patel");
  await shot(admin, "signature-form");
  await admin.getByRole("button", { name: "Save draft" }).click();
  await admin.waitForURL(/\/fillForm\/[0-9a-f-]{36}$/);
  await loaded(admin, "Signature of Kiran Patel");
  await admin.setViewportSize({ width: 375, height: 700 });
  await admin.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth, null, { timeout: 5_000 });
  await shot(admin, "signature-form-phone");
  await admin.setViewportSize({ width: 1440, height: 900 });

  // Complete the draft from a seeded request, keeping the uploaded image, then submit it.
  const projectId = admin.url().split("/").at(-1)!;
  const rev = await db.requestRevision.findFirstOrThrow({ where: { requestForm: { projectId } } });
  const { signature } = (rev.data as { signatories: { signature: { id: string } }[] }).signatories[0];
  const source = await db.project.findFirstOrThrow({ where: { requestForm: { status: "SIGNED" } }, include: { requestForm: { include: { currentRevision: true } } } });
  const signatory = { name: "Kiran Patel", designation: "QC", email: "kiran@example.test", contactId: null };
  await db.requestRevision.update({
    where: { id: rev.id },
    data: { data: { ...(source.requestForm!.currentRevision!.data as object), customer: null, signatories: [{ ...signatory, signature }] } },
  });
  await admin.goto(`${origin}/fillForm/${projectId}`);
  await admin.getByRole("button", { name: "Submit for approval" }).click();
  await admin.waitForURL(`**/projects/${projectId}/request`);

  // The QC Head sees it while approving, and on the printed form; the URL alone opens nothing.
  await qc.goto(`${origin}/projects/${projectId}/request`);
  const src = await (await loaded(qc, "Signature of Kiran Patel")).getAttribute("src");
  await shot(qc, "signature-review");
  assert.equal((await fetch(origin + src)).status, 401, "needs a session with access to the request");
  await qc.goto(`${origin}/projects/${projectId}/request/print`);
  await loaded(qc, "Signature of Kiran Patel");
  await shot(qc, "signature-print");

  // The signatory sees it on the public page, still unsigned until the emailed code.
  const token = randomBytes(32).toString("base64url");
  await db.requestForm.update({ where: { projectId }, data: { status: "AWAITING_SIGNATURES", currentRevisionId: rev.id } });
  await db.requestRevision.update({ where: { id: rev.id }, data: { signatories: { create: {
    order: 1, name: signatory.name, designation: signatory.designation, email: signatory.email,
    tokens: { create: { tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 3600_000) } },
  } } } });
  const guest = await (await browser.newContext()).newPage();
  guest.setDefaultTimeout(45_000);
  await guest.goto(`${origin}/sign/${token}`, { timeout: 90_000 }); // first compile of the page
  const image = await loaded(guest, "Signature of Kiran Patel");
  assert.match((await image.getAttribute("src"))!, /^data:image\/png;base64,/);
  await guest.getByText("Awaiting signature").waitFor();
  await shot(guest, "signature-sign");
});

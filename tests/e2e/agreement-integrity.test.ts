import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { baseUrl, launchBrowser, signIn, testAppDirectory, testDb } from "./support";

test("the agreement sign action refuses changed text and alerts the admin", { timeout: 60_000 }, async (t) => {
  const db = await testDb();
  t.after(() => db.$disconnect());
  const signer = await db.user.findUniqueOrThrow({ where: { username: "customer.dev" } });
  const admin = await db.user.findUniqueOrThrow({ where: { username: "e2e-admin" } });
  assert.ok(signer.customerId);
  const original = "<h1>Integrity test agreement</h1><p>Keep the submitted information confidential.</p>";
  const contentHash = createHash("sha256").update(original).digest("hex");
  const agreement = await db.agreement.create({
    data: {
      number: "AGR-9001",
      type: "SERVICE_AGREEMENT",
      title: "Integrity test agreement",
      bodyHtml: original,
      renderedHtml: original,
      contentHash,
      status: "AWAITING_SIGNATURES",
      sentAt: new Date(),
      customerId: signer.customerId,
      createdById: admin.id,
      signatories: { create: { userId: signer.id, name: signer.name, designation: "QA", party: "CUSTOMER", order: 1 } },
    },
    include: { signatories: true },
  });
  const [signatory] = agreement.signatories;
  const href = `/customers/${signer.customerId}/agreements/${agreement.id}`;
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await signIn(page, signer.username, process.env.DEV_USER_PASSWORD!);
  const origin = baseUrl();
  await page.goto(origin + href);
  await page.getByRole("button", { name: "Sign here" }).waitFor();

  // Resolve the registered action from this run's compiled route before changing the stored text.
  const manifestPath = ".next/dev/server/app/(app)/customers/[id]/agreements/[agreementId]/page/server-reference-manifest.json";
  const { node } = JSON.parse(await readFile(join(testAppDirectory(), manifestPath), "utf8")) as {
    node: Record<string, { exportedName: string; filename: string }>;
  };
  const action = Object.keys(node).find((id) =>
    node[id].filename.endsWith("src/modules/agreement/actions.ts") && node[id].exportedName === "signAgreement");
  assert.ok(action, "the agreement route must register the sign server action");

  const image = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 40;
    const ctx = canvas.getContext("2d")!;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, 32);
    ctx.lineTo(36, 8);
    ctx.lineTo(51, 29);
    ctx.bezierCurveTo(69, 13, 100, 35, 147, 15);
    ctx.stroke();
    return canvas.toDataURL("image/png");
  });
  const alert = { userId: admin.id, href, title: { startsWith: "Signing blocked:" } };
  assert.equal(await db.notification.count({ where: alert }), 0);
  const changed = original.replace("confidential", "public");
  await db.agreement.update({ where: { id: agreement.id }, data: { renderedHtml: changed } });

  const result = await page.request.post(origin + href, {
    headers: { "Next-Action": action, Accept: "text/x-component", Origin: origin, "Content-Type": "text/plain;charset=UTF-8" },
    data: JSON.stringify([{ agreementId: agreement.id, signatoryId: signatory.id, agreed: true, method: "DRAWN", image }]),
  });
  assert.equal(result.status(), 200);
  assert.match(
    await result.text(),
    /"ok":false,"error":"This agreement can't be signed because its text changed after it was sent\. Omsons has been alerted\."/,
  );

  const stored = await db.agreementSignatory.findUniqueOrThrow({ where: { id: signatory.id } });
  assert.equal(stored.signedAt, null);
  assert.equal(stored.signatureFileId, null);
  assert.equal(await db.notification.count({ where: alert }), 1);
  assert.equal(await db.auditLog.count({ where: {
    action: "AGREEMENT_INTEGRITY_FAILED", entityId: agreement.id, userId: signer.id,
  } }), 1);
});

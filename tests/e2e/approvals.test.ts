import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, launchBrowser, signIn, testDb } from "./support";

test("requests and customer changes need the QC Head, then an admin", { timeout: 240_000 }, async (t) => {
  const db = await testDb();
  const browser = await launchBrowser();
  t.after(async () => {
    await browser.close();
    await db.$disconnect();
  });
  const origin = baseUrl();
  const as = async (username: string, password: string) => {
    const page = await (await browser.newContext()).newPage();
    page.setDefaultTimeout(45_000);
    await signIn(page, username, password);
    return page;
  };
  const dev = process.env.DEV_USER_PASSWORD!;
  const [admin, qc, staff] = await Promise.all([as("e2e-admin", process.env.ADMIN_INITIAL_PASSWORD!), as("qchead.dev", dev), as("nsm.dev", dev)]);

  // Two complete drafts, copied from a seeded signed request.
  const source = await db.project.findFirstOrThrow({
    where: { requestForm: { status: "SIGNED" } },
    include: { requestForm: { include: { currentRevision: true } } },
  });
  const { currentRevision } = source.requestForm!;
  const adminId = (await db.user.findFirstOrThrow({ where: { username: "e2e-admin" } })).id;
  const draft = (number: string) => db.project.create({
    data: {
      number, customerId: source.customerId, createdById: adminId,
      requestForm: { create: { revisions: { create: {
        revisionNo: 0, schemaVersion: currentRevision!.schemaVersion, createdById: adminId,
        data: { ...(currentRevision!.data as object), customer: null },
      } } } },
    },
  });
  const [approved, rejected] = [await draft("OFV-9001"), await draft("OFV-9002")];
  const form = (projectId: string) => db.requestForm.findUniqueOrThrow({
    where: { projectId },
    include: { revisions: { orderBy: { revisionNo: "asc" }, include: { signatories: true } } },
  });
  const change = await db.pendingChange.create({
    data: {
      entity: "Customer", entityId: source.customerId, customerId: source.customerId, requestedById: adminId,
      changes: { addressLine2: { from: (await db.customer.findUniqueOrThrow({ where: { id: source.customerId } })).addressLine2, to: "Two-step wing" } },
    },
  });

  for (const p of [approved, rejected]) {
    await admin.goto(`${origin}/fillForm/${p.id}`);
    await admin.getByRole("button", { name: "Submit for approval" }).click();
    await admin.waitForURL(`**/projects/${p.id}/request`);
    const f = await form(p.id);
    assert.equal(f.status, "REVISION_PENDING_APPROVAL");
    assert.ok(f.submittedAt);
    assert.equal(f.currentRevisionId, null);
    assert.equal(f.revisions[0].signatories.length, 0, "nobody is asked to sign before approval");
  }
  const reviewHref = `/projects/${approved.id}/request?rev=0`;
  assert.equal(await db.notification.count({ where: { href: reviewHref, user: { role: "QC_HEAD" } } }), 1);

  // Admin sees it blurred and can't act; staff have no approvals at all.
  const row = (page: typeof admin, text: string) => page.getByRole("listitem").filter({ hasText: text });
  await admin.goto(`${origin}/approvals`);
  const blurred = row(admin, "OFV-9001");
  await blurred.getByText("Waiting for QC Head").waitFor();
  assert.equal(await blurred.locator("[inert]").evaluate((el) => getComputedStyle(el).filter), "blur(2px)");
  assert.equal(await blurred.getByRole("link").count(), 0);
  assert.equal(await row(admin, "Two-step wing").getByRole("button").count(), 0);
  await admin.goto(origin + reviewHref);
  await admin.getByText("waiting for approval by the QC Head").waitFor();
  assert.equal(await admin.getByRole("button", { name: "Approve R0" }).count(), 0);
  const cancel = admin.getByRole("button", { name: "Cancel request" });
  await cancel.click(); // allowed until the QC Head approves; left open to submit too late below
  const cancelDialog = admin.getByRole("dialog", { name: "Cancel OFV-9001?" });
  await cancelDialog.getByLabel("Reason").fill("Changed our mind");
  assert.equal(await staff.getByRole("link", { name: "Approvals" }).count(), 0);
  await staff.goto(origin + reviewHref);
  await staff.getByText("waiting for approval by the QC Head").waitFor();
  assert.equal(await staff.getByRole("button", { name: "Approve R0" }).count(), 0);
  await staff.goto(`${origin}/approvals`);
  assert.equal(await staff.getByRole("heading", { name: "Validation requests" }).count(), 0);

  // QC Head: approve one, reject the other, approve the customer change.
  await qc.goto(`${origin}/approvals`);
  await row(qc, "OFV-9001").getByRole("link", { name: "Review R0" }).click();
  await qc.getByRole("button", { name: "Approve R0" }).click();
  await qc.getByText("waiting for approval by an admin").waitFor();
  let f = await form(approved.id);
  assert.equal(f.status, "REVISION_PENDING_APPROVAL");
  assert.ok(f.revisions[0].qcApprovedAt && !f.revisions[0].approvedAt);
  assert.equal(f.revisions[0].signatories.length, 0);
  assert.ok(await db.notification.count({ where: { href: reviewHref, user: { role: "ADMIN" } } }) >= 1);

  // Once the QC Head has approved, not even the admin who filled the form can cancel: refused on the server, then hidden.
  await cancelDialog.getByRole("button", { name: "Cancel request" }).click();
  await cancelDialog.getByText("This request has been approved, so it can't be cancelled.").waitFor();
  assert.equal((await form(approved.id)).status, "REVISION_PENDING_APPROVAL");
  await admin.goto(origin + reviewHref);
  await admin.getByText("needs your approval").waitFor();
  assert.equal(await cancel.count(), 0);

  await qc.goto(`${origin}/projects/${rejected.id}/request?rev=0`);
  await qc.getByRole("button", { name: "Reject", exact: true }).click();
  await qc.getByLabel("Note to the requester").fill("Filter size is missing");
  await qc.getByRole("button", { name: "Reject revision" }).click();
  await qc.getByText("R1 is open to correct and submit again.").waitFor();
  f = await form(rejected.id);
  assert.equal(f.status, "DRAFT");
  assert.equal(f.submittedAt, null);
  assert.deepEqual(f.revisions.map((r) => [r.revisionNo, !!r.submittedAt, r.reason]), [[0, true, null], [1, false, "R0 was rejected: Filter size is missing"]]);

  await qc.goto(`${origin}/approvals`);
  await row(qc, "Two-step wing").getByRole("button", { name: "Approve change" }).click();
  await row(qc, "Two-step wing").waitFor({ state: "detached" });
  const address = async () => (await db.customer.findUniqueOrThrow({ where: { id: source.customerId } })).addressLine2;
  assert.notEqual(await address(), "Two-step wing", "not applied until the admin approves");

  // Admin: both are sharp now and can be decided.
  await admin.goto(`${origin}/approvals`);
  await row(admin, "Two-step wing").getByRole("button", { name: "Approve change" }).click();
  await row(admin, "Two-step wing").waitFor({ state: "detached" });
  assert.equal(await address(), "Two-step wing");
  assert.equal((await db.pendingChange.findUniqueOrThrow({ where: { id: change.id } })).status, "APPROVED");
  await row(admin, "OFV-9001").getByRole("link", { name: "Review R0" }).click();
  await admin.getByRole("button", { name: "Approve R0" }).click();
  await admin.getByRole("button", { name: "Approve R0" }).waitFor({ state: "detached" });
  f = await form(approved.id);
  assert.equal(f.status, "AWAITING_SIGNATURES");
  assert.equal(f.currentRevisionId, f.revisions[0].id);
  assert.ok(f.revisions[0].signatories.length > 0, "signing starts after both approvals");
  assert.equal(await cancel.count(), 0);

  // The rejected request can be corrected and sent round again.
  await admin.goto(`${origin}/fillForm/${rejected.id}`);
  await admin.getByText("R0 was rejected: Filter size is missing").waitFor();
  await admin.getByRole("button", { name: "Submit for approval" }).click();
  await admin.waitForURL(`**/projects/${rejected.id}/request`);
  f = await form(rejected.id);
  assert.equal(f.status, "REVISION_PENDING_APPROVAL");
  assert.equal(f.revisions[1].qcApprovedAt, null, "starts again with the QC Head");

  // Cancelled before the QC Head approves: everyone can still find and open it, and nobody can change it.
  await cancel.click();
  const lateDialog = admin.getByRole("dialog", { name: "Cancel OFV-9002?" });
  await lateDialog.getByLabel("Reason").fill("Study dropped");
  await lateDialog.getByRole("button", { name: "Cancel request" }).click();
  await admin.getByText("This request was cancelled: Study dropped").waitFor();
  for (const page of [admin, qc, staff]) {
    await page.goto(`${origin}/projects`);
    await page.getByRole("link", { name: "View cancelled" }).click();
    await page.getByRole("link", { name: "OFV-9002" }).first().click();
    await page.getByText("This request was cancelled: Study dropped").waitFor();
    assert.equal(await page.getByText("Superseded").count(), 0);
    await page.getByText("Name of the organization").first().waitFor();
    assert.equal(await page.getByRole("button", { name: /Cancel request|Approve|Revise/ }).count(), 0);
  }
});

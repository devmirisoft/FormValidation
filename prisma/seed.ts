import "dotenv/config";
import { db } from "../src/lib/db";
import { hash, validatePasswordStrength } from "../src/lib/password";
import { findManager } from "../src/modules/staff/queries";
import { userSchema } from "../src/modules/staff/schema";
import { nextCustomerCode } from "../src/modules/customers/code";
import { contactsSchema, customerSchema } from "../src/modules/customers/schema";
import type { Prisma, RequestStatus } from "../src/generated/prisma/client";
import { nextProjectNumber } from "../src/modules/request-form/numbering";
import { SCHEMA_VERSION } from "../src/modules/request-form/options";
import { draftSchema, submitSchema, type RequestDraft } from "../src/modules/request-form/schema";
import { createSignatories, inTx } from "../src/modules/request-form/signing";
import { sanitizeAgreementHtml } from "../src/modules/agreement/html";
import { defaultSignatories, nextAgreementNumber } from "../src/modules/agreement/queries";

const validateUser = userSchema(findManager);

/** Validates through the same schema as the app, then creates the user unless the username/email exists. */
async function upsertUser(input: Record<string, unknown>, password: string): Promise<string> {
  const user = await validateUser.parseAsync(input);
  const existing = await db.user.findFirst({ where: { OR: [{ username: user.username }, { email: user.email }] } });
  if (existing) {
    console.log(`  ${user.username}: already exists, left unchanged`);
    return existing.id;
  }
  const weak = validatePasswordStrength(password, user);
  if (weak.length) throw new Error(`Password for ${user.username} is too weak: ${weak.join("; ")}`);
  const { id } = await db.user.create({
    data: {
      name: user.name,
      username: user.username,
      email: user.email,
      role: user.role,
      staffLevel: user.staffLevel,
      reportsToId: user.reportsToId,
      customerId: user.customerId,
      status: "ACTIVE",
      passwordHash: await hash(password),
    },
  });
  console.log(`  ${user.username}: created (${user.role}${user.staffLevel ? ` · ${user.staffLevel}` : ""})`);
  return id;
}

async function seedAdmin(): Promise<string> {
  const { ADMIN_NAME, ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_INITIAL_PASSWORD } = process.env;
  if (!ADMIN_USERNAME || !ADMIN_EMAIL || !ADMIN_INITIAL_PASSWORD) {
    throw new Error("Set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_INITIAL_PASSWORD (and optionally ADMIN_NAME) in .env.");
  }
  console.log("Admin:");
  return upsertUser(
    { name: ADMIN_NAME || "Administrator", username: ADMIN_USERNAME, email: ADMIN_EMAIL, role: "ADMIN" },
    ADMIN_INITIAL_PASSWORD,
  );
}

/** Development only: one NSM → RSM → ASM → SM chain, a QC Head and a customer user. */
async function seedDevUsers(adminId: string) {
  const password = process.env.DEV_USER_PASSWORD;
  if (!password) {
    console.log("Dev users: skipped (set DEV_USER_PASSWORD in .env to create them).");
    return;
  }
  console.log("Dev users:");
  const staff = (name: string, username: string, staffLevel: string, reportsToId: string | null) =>
    upsertUser({ name, username, email: `${username}@example.test`, role: "STAFF", staffLevel, reportsToId }, password);

  const nsm = await staff("Rakesh Mehta", "nsm.dev", "NSM", null);
  const rsm = await staff("Priya Nair", "rsm.dev", "RSM", nsm);
  const asm = await staff("Vikram Rao", "asm.dev", "ASM", rsm);
  const sm = await staff("Neha Kulkarni", "sm.dev", "SM", asm);
  await upsertUser({ name: "Anil Sharma", username: "qchead.dev", email: "qchead.dev@example.test", role: "QC_HEAD" }, password);

  // A second region, so scope can be checked: rsm2's customers are invisible to the rsm.dev branch.
  const rsm2 = await staff("Arjun Desai", "rsm2.dev", "RSM", nsm);

  console.log("Dev customers:");
  const domestic = (name: string, gstin: string, state: string, city: string, postalCode: string, addressLine1: string) => ({
    name, type: "DOMESTIC", gstin, pan: gstin.slice(2, 12), state, city, postalCode, addressLine1,
  });
  const credit = (creditLimit: string, creditDays: number) => ({ paymentTerms: "CREDIT", creditLimit, creditDays });
  const advance = { paymentTerms: "ADVANCE" };
  const contact = (name: string, designation: string, phone: string, email: string, isDecisionMaker = false) => ({
    name, designation, phone, email, isDecisionMaker,
  });

  const sabarmati = await seedCustomer(adminId, {
    ...domestic("Sabarmati Lifesciences Pvt. Ltd.", "24AAKCS4821M1Z3", "Gujarat", "Ahmedabad", "382445", "Plot 14, GIDC Phase II"),
    ...credit("500000", 30),
    assignedStaffId: sm,
  }, [
    contact("Kiran Patel", "QC", "+919824012345", "customer.dev@example.test", true),
    contact("Meera Shah", "PURCHASE", "+919824054321", "purchase@sabarmati.example.test"),
  ]);
  await seedCustomer(adminId, {
    ...domestic("Aarav Biologics Pvt. Ltd.", "06AABCA1234F1Z5", "Haryana", "Gurugram", "122002", "Sector 18, Udyog Vihar"),
    ...advance,
    assignedStaffId: asm,
  }, [contact("Rohit Malhotra", "PLANT_HEAD", "+919810011223", "rohit@aarav.example.test", true)]);
  await seedCustomer(adminId, {
    ...domestic("Medinova Pharma Ltd.", "03AAECM4321L1ZQ", "Punjab", "Mohali", "160055", "Phase 8, Industrial Area"),
    ...credit("1200000", 60),
    assignedStaffId: rsm,
  }, [contact("Harpreet Gill", "DIRECTOR", "+919876500011", "harpreet@medinova.example.test", true)]);
  await seedCustomer(adminId, {
    ...domestic("Sahyadri Injectables Pvt. Ltd.", "27AAFCS9876P1Z8", "Maharashtra", "Pune", "411019", "MIDC Bhosari, J Block"),
    ...credit("800000", 45),
    assignedStaffId: rsm2,
  }, [contact("Sneha Joshi", "PRODUCTION_HEAD", "+919822033445", "sneha@sahyadri.example.test", true)]);
  await seedCustomer(adminId, {
    name: "Nile Pharmaceuticals LLC", type: "INTERNATIONAL", country: "Egypt", state: "Cairo Governorate",
    city: "Cairo", postalCode: "11511", addressLine1: "12 El Tahrir Street", ...advance, assignedStaffId: sm,
  }, [contact("Omar Hassan", "FINANCE", "+20225551234", "omar@nilepharma.example.test", true)]);
  await seedCustomer(adminId, {
    name: "Kensington Biotech Ltd", type: "INTERNATIONAL", country: "United Kingdom", state: "Cambridgeshire",
    city: "Cambridge", postalCode: "CB4 0WS", addressLine1: "Cambridge Science Park, Milton Road",
    ...credit("2500000", 90), assignedStaffId: nsm,
  }, [
    contact("Emily Clarke", "OTHER", "+441223555010", "emily@kensington.example.test", true),
  ].map((c) => ({ ...c, designationOther: "Validation lead" })));

  // Keep the pre-existing demo login address stable across the terminology change.
  const portalUserId = await upsertUser(
    { name: "Kiran Patel", username: "customer.dev", email: "customer.dev@example.test", role: "CUSTOMER", customerId: sabarmati },
    password,
  );
  await db.customerContact.updateMany({
    where: { customerId: sabarmati, email: "customer.dev@example.test", portalUserId: null },
    data: { portalUserId },
  });
}

/** Validates with the app's own customer + contact schemas, then creates unless a customer with that name exists. */
async function seedCustomer(adminId: string, input: Record<string, unknown>, contacts: Record<string, unknown>[]): Promise<string> {
  const c = customerSchema.parse({ customerCode: null, ...input });
  const list = contactsSchema.parse(contacts);
  const existing = await db.customer.findFirst({ where: { name: c.name }, select: { id: true, customerCode: true } });
  if (existing) {
    console.log(`  ${existing.customerCode} ${c.name}: already exists, left unchanged`);
    return existing.id;
  }
  const data = { ...c, customerCode: undefined };
  const created = await db.$transaction(async (tx) => {
    const customerCode = await nextCustomerCode(tx);
    const row = await tx.customer.create({ data: { ...data, country: data.country ?? "", customerCode, createdById: adminId } });
    await tx.customerContact.createMany({
      data: list.map((ct, i) => ({ ...ct, id: undefined, customerId: row.id, priority: i + 1 })),
    });
    await tx.auditLog.create({
      data: { userId: adminId, action: "CUSTOMER_CREATED", entity: "Customer", entityId: row.id, meta: { customerCode, name: row.name, source: "seed" } },
    });
    return row;
  });
  console.log(`  ${created.customerCode} ${created.name}: created`);
  return created.id;
}

// ─── Validation requests (development only) ──────────────────────────────────

type SeedCustomer = Awaited<ReturnType<typeof seedCustomerRecord>>;
const seedCustomerRecord = (name: string) =>
  db.customer.findFirstOrThrow({
    where: { name },
    include: { assignedStaff: true, contacts: { where: { isActive: true }, orderBy: { priority: "asc" } } },
  });

/** A complete request for `c` (validated with the app's submitSchema). `change` tweaks sections. */
function sampleRequest(c: SeedCustomer, signers: { name: string; designation: string; email: string }[], change: Record<string, object> = {}): RequestDraft {
  const base = {
    customer: {
      id: c.id,
      code: c.customerCode,
      name: c.name,
      address: [c.addressLine1, c.addressLine2, c.city, `${c.state} ${c.postalCode}`, c.country].filter(Boolean).join(", "),
      salesRep: { name: c.assignedStaff.name, level: c.assignedStaff.staffLevel },
    },
    studies: { selected: ["BACTERIAL_RETENTION", "INTEGRITY", "EXTRACTABLE"], integrityTests: ["BUBBLE_POINT", "DIFFUSION_FLOW"], remarks: "Please share the protocol draft before sample dispatch." },
    filter: { membraneType: "PES – Hydrophilic", poreSizes: ["0.2 µm"], filterType: "CAPSULE", sizes: ['10"', '20"'], catNo: "OM-CAP-PES-022", sterilization: "AUTOCLAVE", autoclaveTempC: 121, autoclaveTimeMin: 30, cycles: ["1", "5"] },
    product: {
      name: "Ceftriaxone sodium injection",
      components: [
        { name: "Ceftriaxone sodium", value: 250, unit: "mg/mL" },
        { name: "Sodium chloride", value: 0.9, unit: "% w/v" },
      ],
      ph: 6.5,
      storageTempC: 25,
      specificInfo: "Light sensitive. Use amber containers.",
    },
    filtration: { time: { min: 30, max: 150 }, temperatureC: { min: 20, max: 25 }, pressurePsi: { min: 5, max: 30 }, flowRateMlMin: { min: 200, max: 800 }, gasType: "NITROGEN" },
    disposition: { text: "Collect the remaining drug in labelled containers and send it for incineration through the approved vendor." },
    signatories: signers.map((s) => ({ ...s, contactId: null })),
  };
  const merged = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, k in change ? { ...v, ...change[k] } : v]));
  return submitSchema.parse(merged);
}

async function seedProjects() {
  if (await db.project.count()) {
    console.log("Validation requests: already seeded, left unchanged");
    return;
  }
  console.log("Validation requests:");
  const userId = async (username: string) => (await db.user.findUniqueOrThrow({ where: { username } })).id;
  const [sabarmati, aarav, medinova, kensington] = await Promise.all(
    ["Sabarmati Lifesciences Pvt. Ltd.", "Aarav Biologics Pvt. Ltd.", "Medinova Pharma Ltd.", "Kensington Biotech Ltd"].map(seedCustomerRecord),
  );
  const signer = (c: SeedCustomer, i = 0) => ({ name: c.contacts[i].name, designation: "Head of QC", email: c.contacts[i].email });
  const links: string[] = [];

  const create = async (spec: {
    label: string;
    customer: SeedCustomer;
    createdBy: string;
    r0: RequestDraft;
    submitted: boolean;
    signed?: number;
    pendingRevision?: { data: RequestDraft; by: string; reason: string };
    cancelledReason?: string;
  }) => {
    await inTx(async (tx) => {
      const number = await nextProjectNumber(tx);
      const d = spec.r0;
      const at = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
      const project = await tx.project.create({
        data: {
          number,
          customerId: spec.customer.id,
          createdById: spec.createdBy,
          testProductName: d.product.name,
          filterType: d.filter.filterType,
          membraneType: d.filter.membraneType,
          studies: d.studies.selected,
          createdAt: at,
          stage: spec.cancelledReason ? "CANCELLED" : "REQUEST",
          cancelledReason: spec.cancelledReason,
          requestForm: { create: {} },
        },
        include: { requestForm: true },
      });
      const form = project.requestForm!;
      const r0 = await tx.requestRevision.create({
        data: {
          requestFormId: form.id,
          revisionNo: 0,
          schemaVersion: SCHEMA_VERSION,
          data: (spec.submitted ? d : { ...d, customer: null }) as Prisma.InputJsonObject,
          createdById: spec.createdBy,
          submittedAt: spec.submitted ? at : null,
          createdAt: at,
        },
      });
      let status: RequestStatus = "DRAFT";
      if (spec.submitted) {
        const pending = await createSignatories(tx, r0.id, d.signatories);
        const sigs = await tx.signatory.findMany({ where: { requestRevisionId: r0.id }, orderBy: { order: "asc" } });
        for (const s of sigs.slice(0, spec.signed ?? 0)) {
          await tx.signatory.update({ where: { id: s.id }, data: { otpVerifiedAt: new Date(at.getTime() + 3600_000), signedIp: "127.0.0.1", signedUserAgent: "seed" } });
        }
        pending.slice(spec.signed ?? 0).forEach((l) => links.push(`  ${number} · ${l.to.name}: ${process.env.APP_URL ?? "http://localhost:3000"}/sign/${l.token}`));
        status = (spec.signed ?? 0) >= sigs.length ? "SIGNED" : "AWAITING_SIGNATURES";
      }
      if (spec.pendingRevision) {
        const revision = await tx.requestRevision.create({
          data: {
            requestFormId: form.id,
            revisionNo: 1,
            schemaVersion: SCHEMA_VERSION,
            data: spec.pendingRevision.data as Prisma.InputJsonObject,
            reason: spec.pendingRevision.reason,
            createdById: spec.pendingRevision.by,
            submittedAt: new Date(),
          },
        });
        await tx.pendingChange.create({
          data: {
            entity: "RequestRevision",
            entityId: revision.id,
            customerId: spec.customer.id,
            requestedById: spec.pendingRevision.by,
            changes: { revision: { from: r0.id, to: revision.id } },
          },
        });
        status = "REVISION_PENDING_APPROVAL";
      }
      if (spec.cancelledReason) status = "CANCELLED";
      await tx.requestForm.update({
        where: { id: form.id },
        data: {
          status,
          currentRevisionId: spec.submitted ? r0.id : null,
          submittedAt: spec.submitted ? at : null,
          signedAt: spec.submitted && (spec.signed ?? 0) >= d.signatories.length ? new Date(at.getTime() + 3600_000) : null,
        },
      });
      await tx.auditLog.create({ data: { userId: spec.createdBy, action: "REQUEST_CREATED", entity: "Project", entityId: project.id, meta: { number, source: "seed" } } });
      console.log(`  ${number} ${spec.customer.name}: ${spec.label}`);
    });
  };

  const draft = draftSchema.parse({
    studies: { selected: ["ADSORPTION", "THROUGHPUT"] },
    filter: { membraneType: "PVDF – Hydrophilic", filterType: "CARTRIDGE", sizes: ['10"'] },
    product: { name: "Insulin glargine", components: [{ name: "Insulin glargine", value: 100, unit: "IU/mL" }, { name: "Metacresol" }] },
    signatories: [{ ...signer(sabarmati), contactId: sabarmati.contacts[0].id }],
  });
  await create({ label: "draft", customer: sabarmati, createdBy: await userId("customer.dev"), r0: draft, submitted: false });
  await create({
    label: "awaiting signatures (1 of 2 signed)",
    customer: aarav,
    createdBy: await userId("asm.dev"),
    r0: sampleRequest(aarav, [signer(aarav), { name: "Anita Verma", designation: "QA manager", email: "anita@aarav.example.test" }], {
      filter: { sterilization: "GAMMA", gammaDoseKGy: 25, autoclaveTempC: null, autoclaveTimeMin: null, filterType: "MEMBRANE", sizes: ["293 mm"] },
    }),
    submitted: true,
    signed: 1,
  });
  await create({ label: "signed", customer: medinova, createdBy: await userId("rsm.dev"), r0: sampleRequest(medinova, [signer(medinova)]), submitted: true, signed: 1 });
  const r0 = sampleRequest(sabarmati, [signer(sabarmati)], { product: { name: "Paclitaxel injection concentrate" } });
  await create({
    label: "R0 signed, R1 from the customer pending approval",
    customer: sabarmati,
    createdBy: await userId("sm.dev"),
    r0,
    submitted: true,
    signed: 1,
    pendingRevision: {
      data: sampleRequest(sabarmati, [signer(sabarmati)], { product: { name: "Paclitaxel injection concentrate", storageTempC: 5 } }),
      by: await userId("customer.dev"),
      reason: "Storage temperature changed to 2–8 °C after stability results.",
    },
  });
  await create({
    label: "cancelled",
    customer: kensington,
    createdBy: await userId("nsm.dev"),
    r0: sampleRequest(kensington, [signer(kensington)], { filter: { sterilization: "EO", autoclaveTempC: null, autoclaveTimeMin: null } }),
    submitted: true,
    cancelledReason: "Customer moved the study to next quarter.",
  });
  if (links.length) console.log(`Signing links (dev only, valid 72 h):\n${links.join("\n")}`);
}

/** Create test logins and their own profiles in one transaction. */
async function seedTestCustomers(adminId: string) {
  const fixtures = [
    { name: "Test Customer 1", email: "test@test.com", organization: "Test Organization 1", code: "DLR-TEST-001", phone: "+440000000001" },
    { name: "Test Customer 2", email: "test2@test.com", organization: "Test Organization 2", code: "DLR-TEST-002", phone: "+440000000002" },
  ];
  const assignee = await db.user.findFirst({
    where: { role: "STAFF", status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  // A fresh test database without the optional staff fixtures still needs a valid assigned user.
  const assignedStaffId = assignee?.id ?? adminId;
  const added = await db.$transaction(async (tx) => {
    const usernames: string[] = [];
    for (const fixture of fixtures) {
      const existing = await tx.user.findMany({
        where: { OR: [{ username: fixture.email }, { email: fixture.email }] },
        select: { email: true, username: true, role: true, customer: { select: { customerCode: true } } },
      });
      if (existing.length === 1 && existing[0].email === fixture.email && existing[0].username === fixture.email &&
          existing[0].role === "CUSTOMER" && existing[0].customer?.customerCode === fixture.code) continue;
      if (existing.length) throw new Error(`The test login ${fixture.email} is already in use. Existing users were left unchanged.`);

      const profile = customerSchema.parse({
        customerCode: fixture.code,
        name: fixture.organization,
        type: "INTERNATIONAL",
        addressLine1: `Test address for ${fixture.organization}`,
        city: "Test City",
        state: "Test Region",
        country: "United Kingdom",
        postalCode: "TEST 000",
        paymentTerms: "ADVANCE",
        remarks: "Development and testing fixture.",
        assignedStaffId,
      });
      const customer = await tx.customer.create({
        data: { ...profile, customerCode: fixture.code, country: profile.country ?? "", createdById: adminId },
      });
      const user = await validateUser.parseAsync({
        name: fixture.name, email: fixture.email, username: fixture.email, role: "CUSTOMER", customerId: customer.id,
      });
      // Only these test fixtures use the supplied short password. The login still uses the normal Argon2 verifier.
      const portalUser = await tx.user.create({
        data: {
          name: user.name,
          username: user.username,
          email: user.email,
          role: user.role,
          customerId: user.customerId,
          status: "ACTIVE",
          passwordHash: await hash("dummytest"),
        },
        select: { id: true },
      });
      const [contact] = contactsSchema.parse([{
        name: fixture.name, designation: "QC", email: fixture.email, phone: fixture.phone, isDecisionMaker: true,
      }]);
      await tx.customerContact.create({
        data: { ...contact, customerId: customer.id, portalUserId: portalUser.id, priority: 1 },
      });
      await tx.auditLog.create({
        data: {
          userId: adminId, action: "CUSTOMER_CREATED", entity: "Customer", entityId: customer.id,
          meta: { customerCode: fixture.code, name: fixture.organization, source: "seed" },
        },
      });
      usernames.push(fixture.email);
    }
    return usernames;
  });
  for (const email of added) console.log(`  ${email}: test customer created`);
}

/** Development only: one DRAFT NDA for Sabarmati, using every kind of merge field, unless it already has an agreement. */
async function seedAgreement(adminId: string) {
  const customer = await db.customer.findFirst({ where: { name: "Sabarmati Lifesciences Pvt. Ltd." }, select: { id: true, _count: { select: { agreements: true } } } });
  if (!customer || customer._count.agreements) return;
  const signatories = await defaultSignatories(customer.id, adminId);
  const body = `<h1>Mutual non-disclosure agreement</h1>
<p>This agreement is made on {{agreement.date}} between {{company.legalName}}, {{company.address}} (GSTIN {{company.gstin}}) ("Omsons"),
and {{customer.name}} ({{customer.code}}), {{customer.address}}, {{customer.city}}, {{customer.state}} {{customer.postalCode}}, {{customer.country}} ("the Customer").</p>
<h2>1. Confidential information</h2>
<p>Each party will keep the other's confidential information, including validation protocols, test data and drug product details, <strong>strictly confidential</strong> and use it only for filter validation services.</p>
<h2>2. Term</h2>
<p>This agreement stays in force for three (3) years from the date above.</p>
<div class="page-break"></div>
<h2>3. Contacts</h2>
<table>
  <thead><tr><th>Party</th><th>Contact</th><th>Designation</th></tr></thead>
  <tbody>
    <tr><td>Customer</td><td>{{customer.contact.name}}</td><td>{{customer.contact.designation}}</td></tr>
    <tr><td>Omsons</td><td>{{customer.assignedStaff.name}}</td><td>Account manager</td></tr>
  </tbody>
</table>
<p style="text-align: right">{{agreement.number}} · version {{agreement.version}}</p>
`;
  const number = await db.$transaction(async (tx) => {
    const number = await nextAgreementNumber(tx);
    const a = await tx.agreement.create({
      data: { number, customerId: customer.id, title: "Mutual NDA", bodyHtml: sanitizeAgreementHtml(body).html, draftSignatories: signatories, createdById: adminId },
    });
    await tx.auditLog.create({ data: { userId: adminId, action: "AGREEMENT_CREATED", entity: "Agreement", entityId: a.id, meta: { number, source: "seed" } } });
    return number;
  });
  console.log(`  ${number} Mutual NDA (draft) for Sabarmati: created`);
}

async function main() {
  const adminId = await seedAdmin();
  if (process.env.NODE_ENV === "production") return;
  await seedDevUsers(adminId);
  if (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") await seedTestCustomers(adminId);
  if (process.env.DEV_USER_PASSWORD) await seedProjects();
  await seedAgreement(adminId);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

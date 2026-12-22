import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { customerScopeWhere } from "@/src/lib/scope";
import { projectScopeWhere } from "@/src/modules/request-form/queries";
import { db } from "@/src/lib/db";
import { storage, verifySignedUrl } from "@/src/lib/storage";

// Signed URLs expire. Customer documents, request attachments and accounts files also require current record access.
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const id = q.get("id") ?? "";
  if (!verifySignedUrl(id, q.get("exp") ?? "", q.get("sig") ?? "")) {
    return Response.json({ error: "This link has expired. Reload the page and try again." }, { status: 403 });
  }
  const file = await db.uploadedFile.findUnique({
    where: { id },
    include: {
      customerDocs: { take: 1, select: { id: true } },
      purchaseOrders: { take: 1, select: { customerId: true } },
      paymentProofs: { take: 1, select: { customerId: true } },
      agreementSignature: { select: { agreement: { select: { customerId: true, sentAt: true } } } },
    },
  });
  const missing = () => Response.json({ error: "Not found" }, { status: 404 });
  if (!file) return missing();
  const accountsCustomerId = file.purchaseOrders[0]?.customerId ?? file.paymentProofs[0]?.customerId;
  const signed = file.agreementSignature?.agreement;
  if (file.requestFormId || file.requestAttachmentKind || file.customerDocs.length || accountsCustomerId || signed) {
    const user = await getCurrentUser();
    if (!user) return missing();

    // Agreement signatures: agreement access (never the QC Head) and the customer in scope.
    if (signed) {
      if (!can(user, "agreement", "view")) return missing();
      const customer = await db.customer.findFirst({ where: { AND: [await customerScopeWhere(user), { id: signed.customerId }] }, select: { id: true } });
      if (!customer) return missing();
    }

    // Purchase orders and payment proof: accounts access (never the QC Head) and the customer in scope.
    if (accountsCustomerId) {
      if (!can(user, "accounts", "view")) return missing();
      const customer = await db.customer.findFirst({ where: { AND: [await customerScopeWhere(user), { id: accountsCustomerId }] }, select: { id: true } });
      if (!customer) return missing();
    }

    if (file.requestFormId || file.requestAttachmentKind) {
      if (!can(user, "requestForm", "view") || !file.requestFormId) return missing();
      const project = await db.project.findFirst({
        where: { AND: [await projectScopeWhere(user), { requestForm: { id: file.requestFormId } }] },
        select: { id: true },
      });
      if (!project) return missing();
    }

    if (file.customerDocs.length) {
      if (!can(user, "customerMaster", "view")) return missing();
      const document = await db.customerDocument.findFirst({
        where: { fileId: id, customer: await customerScopeWhere(user) },
        select: { id: true },
      });
      if (!document) return missing();
    }
  }

  const bytes = await storage.get(file.storageKey);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

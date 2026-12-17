import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { dealerScopeWhere } from "@/src/lib/scope";
import { projectScopeWhere } from "@/src/modules/request-form/queries";
import { db } from "@/src/lib/db";
import { storage, verifySignedUrl } from "@/src/lib/storage";

// Signed URLs expire. Dealer documents, request attachments and accounts files also require current record access.
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const id = q.get("id") ?? "";
  if (!verifySignedUrl(id, q.get("exp") ?? "", q.get("sig") ?? "")) {
    return Response.json({ error: "This link has expired. Reload the page and try again." }, { status: 403 });
  }
  const file = await db.uploadedFile.findUnique({
    where: { id },
    include: {
      dealerDocs: { take: 1, select: { id: true } },
      purchaseOrders: { take: 1, select: { dealerId: true } },
      paymentProofs: { take: 1, select: { dealerId: true } },
      agreementSignature: { select: { agreement: { select: { dealerId: true, sentAt: true } } } },
    },
  });
  const missing = () => Response.json({ error: "Not found" }, { status: 404 });
  if (!file) return missing();
  const accountsDealerId = file.purchaseOrders[0]?.dealerId ?? file.paymentProofs[0]?.dealerId;
  const signed = file.agreementSignature?.agreement;
  if (file.requestFormId || file.requestAttachmentKind || file.dealerDocs.length || accountsDealerId || signed) {
    const user = await getCurrentUser();
    if (!user) return missing();

    // Agreement signatures: agreement access (never the QC Head) and the customer in scope.
    if (signed) {
      if (!can(user, "agreement", "view")) return missing();
      const dealer = await db.dealer.findFirst({ where: { AND: [await dealerScopeWhere(user), { id: signed.dealerId }] }, select: { id: true } });
      if (!dealer) return missing();
    }

    // Purchase orders and payment proof: accounts access (never the QC Head) and the dealer in scope.
    if (accountsDealerId) {
      if (!can(user, "accounts", "view")) return missing();
      const dealer = await db.dealer.findFirst({ where: { AND: [await dealerScopeWhere(user), { id: accountsDealerId }] }, select: { id: true } });
      if (!dealer) return missing();
    }

    if (file.requestFormId || file.requestAttachmentKind) {
      if (!can(user, "requestForm", "view") || !file.requestFormId) return missing();
      const project = await db.project.findFirst({
        where: { AND: [await projectScopeWhere(user), { requestForm: { id: file.requestFormId } }] },
        select: { id: true },
      });
      if (!project) return missing();
    }

    if (file.dealerDocs.length) {
      if (!can(user, "dealerMaster", "view")) return missing();
      const document = await db.dealerDocument.findFirst({
        where: { fileId: id, dealer: await dealerScopeWhere(user) },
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

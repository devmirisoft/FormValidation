import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { can } from "@/src/lib/permissions";
import { pdfResponse, renderPdf } from "@/src/lib/pdf";
import { isYmd } from "@/src/modules/reports/dates";
import { getLedger, getProforma, getQuotation } from "@/src/modules/accounts/queries";

const notFound = () => Response.json({ error: "Not found" }, { status: 404 });
const fileSafe = (s: string) => s.replace(/[^A-Za-z0-9.-]+/g, "-");

/** Quotation, proforma invoice or ledger statement as an A4 PDF of its print page. Scope-checked first; QC Head: 404. */
export async function GET(request: Request, ctx: RouteContext<"/api/accounts/documents/[type]/[id]/pdf">) {
  const user = await getCurrentUser();
  if (!user || !can(user, "accounts", "view")) return notFound();
  const { type, id } = await ctx.params;
  if (id.length > 64) return notFound();

  let path: string;
  let filename: string;
  if (type === "quotation" || type === "proforma") {
    const ref = type === "quotation"
      ? await db.quotation.findUnique({ where: { id }, select: { projectId: true } })
      : await db.proformaInvoice.findUnique({ where: { id }, select: { projectId: true } });
    const doc = ref && (type === "quotation" ? await getQuotation(user, ref.projectId, id) : await getProforma(user, ref.projectId, id));
    if (!ref || !doc) return notFound();
    path = `/projects/${ref.projectId}/accounts/${type}/${id}`;
    filename = "version" in doc ? `${fileSafe(doc.number)}-v${doc.version}.pdf` : `${fileSafe(doc.number)}.pdf`;
  } else if (type === "statement") {
    const q = new URL(request.url).searchParams;
    const from = isYmd(q.get("from") ?? undefined) ? q.get("from") : null;
    const to = isYmd(q.get("to") ?? undefined) ? q.get("to") : null;
    const ledger = await getLedger(user, id, { from, to });
    if (!ledger) return notFound();
    const qs = new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) });
    path = `/accounts/ledger/${id}/statement${qs.size ? `?${qs}` : ""}`;
    filename = `statement-${fileSafe(ledger.customer.customerCode)}${from ? `-${from}` : ""}${to ? `-to-${to}` : ""}.pdf`;
  } else {
    return notFound();
  }

  try {
    const pdf = await renderPdf(request, path, "[data-accounts-doc]");
    if (!pdf) return Response.json({ error: "The PDF couldn't be generated. Try again." }, { status: 502 });
    return pdfResponse(pdf, filename);
  } catch (error) {
    console.error("[accounts PDF] Rendering failed", error);
    return Response.json({ error: "The PDF couldn't be generated. Try again." }, { status: 502 });
  }
}

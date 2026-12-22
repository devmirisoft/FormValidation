import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { pdfResponse, renderPdf } from "@/src/lib/pdf";
import { getProject } from "@/src/modules/request-form/queries";
import { revisionLabel } from "@/src/modules/request-form/options";

/**
 * PDF of a revision: a headless browser opens the print page as the requesting user (their cookies),
 * so the PDF is exactly the print layout and shows only what this user may see.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/projects/[id]/request/pdf">) {
  const user = await getCurrentUser();
  if (!user || !can(user, "requestForm", "view")) return Response.json({ error: "Not found" }, { status: 404 });
  const { id } = await ctx.params;
  const project = await getProject(user, id);
  if (!project) return Response.json({ error: "Not found" }, { status: 404 });

  const url = new URL(request.url);
  const asked = url.searchParams.get("rev");
  const rev = asked ? project.revisions.find((r) => String(r.revisionNo) === asked) : (project.current ?? project.latest);
  if (!rev) return Response.json({ error: "Not found" }, { status: 404 });

  try {
    const pdf = await renderPdf(request, `/projects/${project.id}/request/print?rev=${rev.revisionNo}`, "[data-request-print]");
    if (!pdf) return Response.json({ error: "The PDF couldn't be generated. Try again." }, { status: 502 });
    return pdfResponse(pdf, `${project.number}-${revisionLabel(rev.revisionNo)}${rev.submittedAt ? "" : "-draft"}.pdf`);
  } catch (error) {
    console.error("[request PDF] Rendering failed", error);
    return Response.json({ error: "The PDF couldn’t be generated. Try again." }, { status: 502 });
  }
}

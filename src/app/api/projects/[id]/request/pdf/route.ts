import { chromium } from "playwright-core";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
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

  // ponytail: one browser per download (~1 s); keep a shared browser if PDFs get frequent.
  // Configured, never the request's Host header: that would let a caller point the browser (and cookies) elsewhere.
  const origin = (process.env.PDF_RENDER_ORIGIN ?? process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const renderHost = new URL(origin);
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    browser = await chromium.launch({ executablePath: process.env.PDF_CHROMIUM_PATH || undefined });
    const context = await browser.newContext();
    const cookies = (request.headers.get("cookie") ?? "")
      .split(";")
      .map((c) => c.trim())
      .filter(Boolean)
      .map((c) => {
        const i = c.indexOf("=");
        const name = i > 0 ? c.slice(0, i) : "";
        return {
          name, value: c.slice(i + 1), domain: renderHost.hostname, path: "/", httpOnly: true,
          secure: name.startsWith("__Secure-") || renderHost.protocol === "https:",
        };
      })
      .filter((c) => /^(?:__Secure-)?authjs\.session-token(?:\.\d+)?$/.test(c.name));
    await context.addCookies(cookies);
    const page = await context.newPage();
    const res = await page.goto(`${origin}/projects/${project.id}/request/print?rev=${rev.revisionNo}`, { waitUntil: "load" });
    if (!res?.ok()) return Response.json({ error: "The PDF couldn't be generated. Try again." }, { status: 502 });
    await page.locator("[data-request-print]").waitFor({ timeout: 15_000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await document.querySelector<HTMLImageElement>("[data-request-print] header img")?.decode();
    });
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    const filename = `${project.number}-${revisionLabel(rev.revisionNo)}${rev.submittedAt ? "" : "-draft"}.pdf`;
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[request PDF] Rendering failed", error);
    return Response.json({ error: "The PDF couldn’t be generated. Try again." }, { status: 502 });
  } finally {
    await browser?.close();
  }
}

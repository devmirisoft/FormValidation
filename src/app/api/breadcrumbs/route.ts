import { getCurrentUser } from "@/src/lib/auth";
import { breadcrumbSegments } from "@/src/lib/breadcrumbs";
import { resolveBreadcrumbs } from "@/src/lib/breadcrumb-queries";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const path = new URL(request.url).searchParams.get("path");
  if (!path?.startsWith("/") || path.length > 1024) return Response.json({ error: "Invalid path" }, { status: 400 });
  const segments = breadcrumbSegments(path);
  if (segments.length > 8 || segments.some((segment) => segment === "." || segment === ".." || /[/\\]/.test(segment) || segment.includes("\0"))) {
    return Response.json({ error: "Invalid path" }, { status: 400 });
  }
  return Response.json(await resolveBreadcrumbs(user, segments), { headers: { "Cache-Control": "private, no-store" } });
}

import { NextResponse } from "next/server";
import { auth } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { can } from "@/src/lib/permissions";
import { dealerScopeWhere } from "@/src/lib/scope";
import { reportFor } from "@/src/modules/reports/definitions";
import { projectScopeWhere } from "@/src/modules/request-form/queries";

// Sign-in pages: public, and a signed-in user is sent to the dashboard instead.
const AUTH_PAGES = [/^\/login$/, /^\/forgot-password$/, /^\/reset-password\/[^/]+$/, /^\/set-password\/[^/]+$/];

// Deny by default: anything not listed needs a session. Role checks live in lib/permissions.ts.
const PUBLIC = [
  /^\/$/, // redirects to /login
  ...AUTH_PAGES,
  /^\/sign(\/.*)?$/,
  /^\/api\/auth(\/.*)?$/,
];

const matches = (patterns: RegExp[], pathname: string) => patterns.some((re) => re.test(pathname));

// Running auth() here also re-checks the user (jwt callback) and slides the session cookie.
export default auth(async (req) => {
  const { pathname, search } = req.nextUrl;
  if (req.auth?.user?.id) {
    const user = req.auth.user;
    const dealerMatch = pathname !== "/dealers/new" && /^\/dealers\/([^/]+)(?:\/(?:edit|agreement))?$/.exec(pathname);
    if (dealerMatch) {
      const id = dealerMatch[1];
      const dealer = /^[a-z0-9-]{1,64}$/i.test(id) && can(user, "dealerMaster", "view") &&
        await db.dealer.findFirst({
          where: { AND: [await dealerScopeWhere(user), { id }] },
          select: { id: true },
        });
      if (!dealer) return NextResponse.rewrite(new URL("/404", req.url), { status: 404 });
    }

    // Reports a role may not open (Value-wise for QC Head, dealer-wide reports for dealers) are a real 404.
    const report = /^\/reports\/([^/]+)$/.exec(pathname) ?? /^\/api\/reports\/([^/]+)\/export$/.exec(pathname);
    if (report && !(can(user, "reports", "view") && reportFor(report[1], user.role))) {
      return pathname.startsWith("/api/")
        ? NextResponse.json({ error: "Not found" }, { status: 404 })
        : NextResponse.rewrite(new URL("/404", req.url), { status: 404 });
    }

    // Cache Components stream a 200 before page-level checks can run. Check the scoped ID here
    // so requests for missing or inaccessible records have an actual 404 response.
    const match = /^\/fillForm\/([^/]+)$/.exec(pathname) ??
      /^\/projects\/([^/]+)(?:\/request(?:\/(?:print|revisions))?)?$/.exec(pathname);
    if (match) {
      const id = match[1];
      const project = /^[a-z0-9-]{1,64}$/i.test(id) && can(user, "requestForm", "view") &&
        await db.project.findFirst({
          where: { AND: [await projectScopeWhere(user), { id, requestForm: { revisions: { some: {} } } }] },
          select: { id: true },
        });
      if (!project) return NextResponse.rewrite(new URL("/404", req.url), { status: 404 });
    }
    return matches(AUTH_PAGES, pathname)
      ? NextResponse.redirect(new URL("/dashboard", req.nextUrl.origin))
      : NextResponse.next();
  }
  if (matches(PUBLIC, pathname)) return NextResponse.next();

  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const login = new URL("/login", req.nextUrl.origin);
  login.searchParams.set("callbackUrl", `${pathname}${search}`);
  return NextResponse.redirect(login);
});

export const config = {
  // Skip Next internals and static files from /public.
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpe?g|gif|svg|webp|ico|txt|xml)$).*)"],
};

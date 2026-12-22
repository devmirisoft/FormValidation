import { NextResponse } from "next/server";
import { auth } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { can } from "@/src/lib/permissions";
import { customerScopeWhere } from "@/src/lib/scope";
import { reportAt, reportFor } from "@/src/modules/reports/definitions";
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
    // The universal agreement editor is admin-only: a real 404 for everyone else.
    const universal = /^\/customers\/agreement(?:\/|$)/.test(pathname);
    if (universal && user.role !== "ADMIN") return NextResponse.rewrite(new URL("/404", req.url), { status: 404 });
    const customerMatch = pathname !== "/customers/new" && !universal && /^\/customers\/([^/]+)(?:\/(?:edit|agreement))?$/.exec(pathname);
    if (customerMatch) {
      const id = customerMatch[1];
      const customer = /^[a-z0-9-]{1,64}$/i.test(id) && can(user, "customerMaster", "view") &&
        await db.customer.findFirst({
          where: { AND: [await customerScopeWhere(user), { id }] },
          select: { id: true },
        });
      if (!customer) return NextResponse.rewrite(new URL("/404", req.url), { status: 404 });
    }

    // Accounts don't exist for roles without access (the QC Head): every page and API is a real 404.
    // Company settings are admin-only. Ledgers are customer-scoped like the customer pages above.
    const accounts = /^\/(?:accounts|api\/accounts|settings\/company)(?:\/|$)/.test(pathname) || /^\/projects\/[^/]+\/accounts(?:\/|$)/.test(pathname);
    const ledger = /^\/accounts\/ledger\/([^/]+)(?:\/statement)?$/.exec(pathname);
    if (accounts && (
      !can(user, "accounts", "view") ||
      (pathname.startsWith("/settings/company") && user.role !== "ADMIN") ||
      (ledger && !(/^[a-z0-9-]{1,64}$/i.test(ledger[1]) &&
        await db.customer.findFirst({ where: { AND: [await customerScopeWhere(user), { id: ledger[1] }] }, select: { id: true } })))
    )) {
      return pathname.startsWith("/api/")
        ? NextResponse.json({ error: "Not found" }, { status: 404 })
        : NextResponse.rewrite(new URL("/404", req.url), { status: 404 });
    }

    // Reports a role may not open (Value-wise for QC Head, customer-wide reports for customers) are a real 404.
    const section = /^\/reports\/([^/]+)$/.exec(pathname)?.[1];
    const exported = /^\/api\/reports\/([^/]+)\/export$/.exec(pathname)?.[1];
    const report = section ? reportAt(section, req.nextUrl.searchParams.get("view"), user.role) : exported && reportFor(exported, user.role);
    if ((section || exported) && !(can(user, "reports", "view") && report)) {
      return pathname.startsWith("/api/")
        ? NextResponse.json({ error: "Not found" }, { status: 404 })
        : NextResponse.rewrite(new URL("/404", req.url), { status: 404 });
    }

    // Cache Components stream a 200 before page-level checks can run. Check the scoped ID here
    // so requests for missing or inaccessible records have an actual 404 response.
    const match = /^\/fillForm\/([^/]+)$/.exec(pathname) ??
      /^\/projects\/([^/]+)(?:\/request(?:\/(?:print|revisions))?|\/accounts(?:\/.*)?)?$/.exec(pathname);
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

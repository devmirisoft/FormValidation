"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bell,
  Building2,
  ChartColumn,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  ClipboardPen,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeft,
  Search,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { focusRing, iconProps, input } from "@/src/components/ui/styles";
import { can, canAccess, roleLabel, type AppModule, type Role, type StaffLevel } from "@/src/lib/permissions";
import { logout } from "@/src/modules/auth/actions";

export type ShellUser = { name: string; email: string; role: Role; staffLevel: StaffLevel | null };

const NAV: { module: AppModule; href: string; label: string; icon: LucideIcon }[] = [
  { module: "dashboard", href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { module: "projects", href: "/fillForm", label: "Fill form", icon: ClipboardPen },
  { module: "projects", href: "/projects", label: "Validation requests", icon: ClipboardList },
  { module: "customers", href: "/customers", label: "Customers", icon: Building2 },
  { module: "staff", href: "/staff", label: "Staff", icon: Users },
  { module: "accounts", href: "/accounts", label: "Accounts", icon: Wallet },
  { module: "approvals", href: "/approvals", label: "Approvals", icon: ClipboardCheck },
  { module: "reports", href: "/reports", label: "Reports", icon: ChartColumn },
];

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
const humanize = (segment: string) => {
  const s = decodeURIComponent(segment).replace(/[-_]/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function AppShell({ user, children }: { user: ShellUser; children: ReactNode }) {
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false); // mobile overlay
  const [navHidden, setNavHidden] = useState(false); // desktop collapse
  const nav = NAV.filter((item) => canAccess(user.role, item.module) && (item.href !== "/fillForm" || can(user, "requestForm", "create")));

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNavOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [navOpen]);

  const segments = pathname.split("/").filter(Boolean);
  const crumbs = segments.map((seg, i) => ({
    href: `/${segments.slice(0, i + 1).join("/")}`,
    label: i === 0 ? (NAV.find((n) => n.href === `/${seg}`)?.label ?? humanize(seg)) : segments[0] === "fillForm" ? "Draft" : humanize(seg),
  }));

  return (
    <div className="min-h-screen bg-slate-50 print:bg-white">
      {navOpen && <div className="fixed inset-0 z-30 bg-slate-900/20 lg:hidden" onClick={() => setNavOpen(false)} aria-hidden />}

      <aside
        id="app-nav"
        className={`fixed inset-y-0 left-0 z-40 w-60 flex-col border-r border-slate-200 bg-white print:hidden ${navOpen ? "flex" : navHidden ? "hidden" : "hidden lg:flex"}`}
      >
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-4">
          <Image src="/omsons-logo.png" alt="" width={28} height={28} className="h-7 w-7 rounded-full" />
          <span className="text-sm font-semibold text-slate-900">Filter Validation</span>
          <button
            type="button"
            onClick={() => setNavOpen(false)}
            aria-label="Close navigation"
            className={`ml-auto rounded-control p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden ${focusRing}`}
          >
            <X {...iconProps} />
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto p-3">
          <ul className="space-y-0.5">
            {nav.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={() => setNavOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex h-9 items-center gap-2.5 rounded-control px-3 text-sm font-medium transition-colors duration-150 ease-out ${focusRing} ${
                      active ? "bg-brand-50 text-brand-600" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Icon {...iconProps} />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      <div className={navHidden ? "" : "lg:pl-60 print:pl-0"}>
        <header className="sticky top-0 z-20 flex h-14 print:hidden items-center gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            aria-label="Open navigation"
            aria-expanded={navOpen}
            aria-controls="app-nav"
            className={`-ml-1 rounded-control p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden ${focusRing}`}
          >
            <Menu {...iconProps} />
          </button>
          <button
            type="button"
            onClick={() => setNavHidden((v) => !v)}
            aria-label={navHidden ? "Show navigation" : "Hide navigation"}
            aria-expanded={!navHidden}
            aria-controls="app-nav"
            className={`-ml-1 hidden rounded-control p-1.5 text-slate-600 transition-colors duration-150 ease-out hover:bg-slate-100 lg:inline-flex ${focusRing}`}
          >
            <PanelLeft {...iconProps} />
          </button>

          <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
            <ol className="flex items-center gap-1.5 truncate text-sm">
              {crumbs.map((c, i) => {
                const last = i === crumbs.length - 1;
                return (
                  <li key={c.href} className="flex min-w-0 items-center gap-1.5">
                    {i > 0 && <span className="text-slate-300" aria-hidden>/</span>}
                    {last ? (
                      <span aria-current="page" className="truncate font-medium text-slate-900">{c.label}</span>
                    ) : (
                      <Link href={c.href} className={`truncate rounded-sm text-slate-500 hover:text-slate-900 ${focusRing}`}>
                        {c.label}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>

          <form action="/projects" role="search" className="relative hidden md:block">
            <label htmlFor="global-search" className="sr-only">Search projects</label>
            <Search {...iconProps} className="pointer-events-none absolute top-2.5 left-2.5 text-slate-400" />
            <input id="global-search" name="q" type="search" placeholder="Search projects" className={`${input} w-64 pl-8`} />
          </form>

          <Link
            href="/notifications"
            aria-label="Notifications"
            className={`rounded-control p-2 text-slate-600 transition-colors duration-150 ease-out hover:bg-slate-100 ${focusRing}`}
          >
            <Bell {...iconProps} />
          </Link>

          <UserMenu user={user} />
        </header>

        <main>{children}</main>
      </div>
    </div>
  );
}

function UserMenu({ user }: { user: ShellUser }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const initials = user.name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const role = roleLabel(user.role, user.staffLevel);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="user-menu"
        className={`flex items-center gap-2 rounded-control py-1 pr-1.5 pl-1 transition-colors duration-150 ease-out hover:bg-slate-100 ${focusRing}`}
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-medium text-slate-700" aria-hidden>
          {initials}
        </span>
        <span className="hidden text-left sm:block">
          <span className="block text-sm font-medium text-slate-900">{user.name}</span>
          <span className="block text-xs text-slate-500">{role}</span>
        </span>
        <span className="sr-only sm:hidden">{`${user.name}, ${role}`}</span>
        <ChevronDown {...iconProps} className="text-slate-400" />
      </button>

      {open && (
        <div id="user-menu" className="absolute right-0 z-30 mt-2 w-60 rounded-card border border-slate-200 bg-white p-1 shadow-xs">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-medium text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
          <div className="my-1 border-t border-slate-100" />
          <form action={logout}>
            <button
              type="submit"
              className={`flex h-9 w-full items-center gap-2 rounded-control px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 ${focusRing}`}
            >
              <LogOut {...iconProps} />
              Log out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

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
import { focusRing, iconProps, input, menu, menuItem } from "@/src/components/ui/styles";
import { can, canAccess, roleLabel, type AppModule, type Role, type StaffLevel } from "@/src/lib/permissions";
import { logout } from "@/src/modules/auth/actions";
import { Breadcrumbs } from "./Breadcrumbs";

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
export function AppShell({ user, children }: { user: ShellUser; children: ReactNode }) {
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false); // mobile overlay
  const [collapsed, setCollapsed] = useState(false); // desktop: icons only
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null); // name of the icon under the pointer, collapsed only
  // Text beside an icon: fades and slides out when the sidebar collapses. The icons never move.
  const fold = `whitespace-nowrap transition-[opacity,translate] duration-(--duration-panel) ease-in-out ${collapsed ? "lg:-translate-x-3 lg:opacity-0" : ""}`;
  const nav = NAV.filter((item) => canAccess(user.role, item.module) && (item.href !== "/fillForm" || can(user, "requestForm", "create")));

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNavOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [navOpen]);

  return (
    <div className="min-h-screen bg-slate-50 print:bg-white">
      {navOpen && <div className="animate-fade-in fixed inset-0 z-30 bg-slate-900/20 lg:hidden" onClick={() => setNavOpen(false)} aria-hidden />}

      <aside
        id="app-nav"
        style={{ viewTransitionName: "app-nav" }}
        className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col overflow-hidden border-r border-slate-200 bg-white transition-[width,translate,visibility] duration-(--duration-panel) ease-in-out lg:visible lg:translate-x-0 print:hidden ${
          navOpen ? "" : "invisible -translate-x-full"
        } ${collapsed ? "lg:w-18" : ""}`}
      >
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-slate-200 px-5.5">
          <Image src="/omsons-logo.png" alt="" width={28} height={28} className="h-7 w-7 shrink-0 rounded-full" />
          <span className={`text-sm font-semibold text-slate-900 ${fold}`}>Filter Validation</span>
          <button
            type="button"
            onClick={() => setNavOpen(false)}
            aria-label="Close navigation"
            className={`-mr-2 ml-auto rounded-control p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden ${focusRing}`}
          >
            <X {...iconProps} />
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-x-hidden overflow-y-auto p-3">
          <ul className="space-y-0.5">
            {nav.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              const showTip = (e: { currentTarget: HTMLElement }) => {
                const { top, height } = e.currentTarget.getBoundingClientRect();
                if (collapsed) setTip({ label, top: top + height / 2 });
              };
              const hideTip = () => setTip(null);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={() => setNavOpen(false)}
                    onMouseEnter={showTip}
                    onMouseLeave={hideTip}
                    onFocus={showTip}
                    onBlur={hideTip}
                    aria-current={active ? "page" : undefined}
                    className={`flex h-9 items-center gap-2.5 overflow-hidden rounded-control px-4 text-sm font-medium transition-colors duration-150 ease-out ${focusRing} ${
                      active ? "bg-brand-50 text-brand-600" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Icon {...iconProps} className="shrink-0" />
                    <span className={fold}>{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
      {collapsed && tip && (
        // The link already carries this name for screen readers.
        <div
          aria-hidden
          style={{ top: tip.top }}
          className="animate-fade-in pointer-events-none fixed left-20 z-50 hidden -translate-y-1/2 rounded-control bg-slate-900 px-2 py-1 text-xs font-medium whitespace-nowrap text-white lg:block print:hidden"
        >
          {tip.label}
        </div>
      )}

      <div className={`transition-[padding] duration-(--duration-panel) ease-in-out print:pl-0 ${collapsed ? "lg:pl-18" : "lg:pl-60"}`}>
        <header style={{ viewTransitionName: "app-bar" }} className="sticky top-0 z-20 flex h-14 print:hidden items-center gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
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
            onClick={() => {
              setCollapsed((v) => !v);
              setTip(null);
            }}
            aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
            aria-expanded={!collapsed}
            aria-controls="app-nav"
            className={`-ml-1 hidden rounded-control p-1.5 text-slate-600 transition-colors duration-150 ease-out hover:bg-slate-100 lg:inline-flex ${focusRing}`}
          >
            <PanelLeft {...iconProps} />
          </button>

          <div className="min-w-0 flex-1"><Breadcrumbs key={pathname} pathname={pathname} /></div>

          <form action="/projects" role="search" className="relative hidden w-44 shrink-0 md:block xl:w-64">
            <label htmlFor="global-search" className="sr-only">Search projects</label>
            <Search {...iconProps} className="pointer-events-none absolute top-2.5 left-2.5 text-slate-400" />
            <input id="global-search" name="q" type="search" placeholder="Search projects" className={`${input} pl-8`} />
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
        <ChevronDown {...iconProps} className={`text-slate-400 transition-[rotate] duration-200 ease-smooth ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div id="user-menu" className={`${menu} absolute right-0 z-30 mt-2 w-60 p-1`}>
          <div className="px-3 py-2">
            <p className="truncate text-sm font-medium text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
          <div className="my-1 border-t border-slate-100" />
          <form action={logout}>
            <button
              type="submit"
              className={menuItem}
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

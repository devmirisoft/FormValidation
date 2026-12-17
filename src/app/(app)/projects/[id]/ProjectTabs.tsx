"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { focusRing } from "@/src/components/ui/styles";

// Later modules fill these in; until then the tabs show where they'll live.
const LATER_TABS = ["Protocol", "Drug receipt", "Validation", "Closure"];

/** Project section tabs; the active one comes from the URL. Accounts only for roles that have it (never the QC Head). */
export function ProjectTabs({ projectId, accounts }: { projectId: string; accounts: boolean }) {
  const path = usePathname();
  const tabs = [
    { href: `/projects/${projectId}/request`, label: "Request" },
    ...(accounts ? [{ href: `/projects/${projectId}/accounts`, label: "Accounts" }] : []),
  ];
  return (
    <nav aria-label="Project sections" className="mt-6 overflow-x-auto border-b border-slate-200">
      <ul className="flex gap-6">
        {tabs.map((t) => {
          const active = path === t.href || path.startsWith(`${t.href}/`);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`-mb-px inline-flex h-10 items-center border-b-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 ease-out ${focusRing} ${
                  active ? "border-brand-600 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-900"
                }`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
        {LATER_TABS.map((t) => (
          <li key={t}>
            <span aria-disabled="true" title="Coming soon" className="-mb-px inline-flex h-10 cursor-not-allowed items-center border-b-2 border-transparent text-sm font-medium whitespace-nowrap text-slate-400">
              {t}
              <span className="sr-only"> (coming soon)</span>
            </span>
          </li>
        ))}
      </ul>
    </nav>
  );
}

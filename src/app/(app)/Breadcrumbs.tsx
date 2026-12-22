"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { focusRing } from "@/src/components/ui/styles";
import { breadcrumbDefaults, breadcrumbSegments, type Crumb } from "@/src/lib/breadcrumbs";

export function Breadcrumbs({ pathname }: { pathname: string }) {
  const { crumbs, resolve } = breadcrumbDefaults(breadcrumbSegments(pathname));
  const [resolved, setResolved] = useState<Crumb[]>();

  useEffect(() => {
    if (!resolve) return;
    const abort = new AbortController();
    const query = new URLSearchParams({ path: pathname });
    void fetch("/api/breadcrumbs?" + query, { signal: abort.signal }).then(async (response) => {
      if (response.ok && !abort.signal.aborted) setResolved(await response.json());
    }).catch(() => {
      // Keep the route labels if the lookup is unavailable.
    });
    return () => abort.abort();
  }, [pathname, resolve]);

  const trail = resolved ?? crumbs;
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex items-center gap-1.5 text-sm">
        {trail.map(({ href, label }, index) => {
          const last = index === trail.length - 1;
          const previous = index === trail.length - 2;
          return (
            <li key={index} className={`${last || previous ? "flex" : "hidden lg:flex"} min-w-0 items-center gap-1.5 ${last ? "max-w-[75%] shrink-0" : ""}`}>
              {index > 0 && <span className={`shrink-0 text-slate-300 ${previous ? "hidden lg:inline" : ""}`} aria-hidden>/</span>}
              {last ? (
                <span aria-current="page" title={label} className="truncate font-medium text-slate-900">{label}</span>
              ) : href ? (
                <Link href={href} title={label} className={`truncate rounded-sm text-slate-500 hover:text-slate-900 ${focusRing}`}>
                  {label}
                </Link>
              ) : (
                <span title={label} className="truncate text-slate-500">{label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

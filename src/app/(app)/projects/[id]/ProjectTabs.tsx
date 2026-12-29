"use client";

import { usePathname } from "next/navigation";
import { SegmentedTabs } from "@/src/components/ui/SegmentedTabs";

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
    <SegmentedTabs
      label="Project sections"
      className="mt-6"
      tabs={[
        ...tabs.map((t) => ({ ...t, current: path === t.href || path.startsWith(`${t.href}/`) })),
        ...LATER_TABS.map((label) => ({ label })),
      ]}
    />
  );
}

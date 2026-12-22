import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { card, focusRing, iconProps, pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { SECTIONS, sectionsFor } from "@/src/modules/reports/definitions";

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading reports…" />}>
      <ReportsHub />
    </Suspense>
  );
}

async function ReportsHub() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/reports");
  if (!can(user, "reports", "view")) notFound();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>Reports</h1>
        <p className={`mt-1 ${pageSubtitle}`}>
          {user.role === "CUSTOMER"
            ? "Reports on your company's validation requests."
            : user.role === "STAFF" && user.staffLevel !== "NSM"
              ? "Reports on customers assigned to you and your team."
              : "Reports on all filter validation requests."}
        </p>
      </div>

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sectionsFor(user.role).map((views) => {
          const first = views[0];
          const { title, description } = views.length > 1 ? SECTIONS[first.section] : first;
          const Icon = first.icon;
          return (
            <li key={first.section}>
              <Link
                href={`/reports/${first.section}`}
                className={`${card} flex h-full items-start gap-3 p-5 transition-colors duration-150 ease-out hover:border-slate-300 ${focusRing}`}
              >
                <Icon {...iconProps} className="mt-0.5 shrink-0 text-slate-400" />
                <span>
                  <span className="block text-sm font-medium text-slate-900">{title}</span>
                  <span className="mt-1 block text-sm text-slate-500">{description}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

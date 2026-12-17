import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LayoutDashboard, LoaderCircle } from "lucide-react";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card, caption, iconProps, pageTitle, sectionHeading } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { ActionQueue } from "@/src/modules/dashboard/admin/components/ActionQueue";
import { AdminDashboard } from "@/src/modules/dashboard/admin/components/AdminDashboard";
import { agreementActions } from "@/src/modules/dashboard/queries";

export default function Page(props: PageProps<"/dashboard">) {
  return (
    <Suspense
      fallback={
        <p className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-8 text-sm text-slate-500 sm:px-6">
          <LoaderCircle {...iconProps} className="animate-spin" /> Loading dashboard…
        </p>
      }
    >
      <RoleDashboard searchParams={props.searchParams} />
    </Suspense>
  );
}

async function RoleDashboard({ searchParams }: { searchParams: PageProps<"/dashboard">["searchParams"] }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/dashboard"); // proxy normally catches this first
  const actions = await agreementActions(user); // [] for the QC Head
  if (user.role === "ADMIN") return <AdminDashboard searchParams={await searchParams} extraActions={actions} />;
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className={pageTitle}>Dashboard</h1>
      {actions.length > 0 && (
        <section className="mt-10">
          <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className={sectionHeading}>{user.role === "CUSTOMER" ? "Needs your action" : "Needs attention"}</h2>
            <p className={caption}>As of today</p>
          </div>
          <ActionQueue items={actions} />
        </section>
      )}
      <div className={`${card} mt-10`}>
        <EmptyState icon={LayoutDashboard} title="More coming soon" description="The rest of your dashboard isn't available yet." />
      </div>
    </div>
  );
}

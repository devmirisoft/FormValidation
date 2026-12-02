import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LayoutDashboard, LoaderCircle } from "lucide-react";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card, iconProps } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { AdminDashboard } from "@/src/modules/dashboard/admin/components/AdminDashboard";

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
  if (user.role === "ADMIN") return <AdminDashboard searchParams={await searchParams} />;
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className={card}>
        <EmptyState icon={LayoutDashboard} title="Coming soon" description="Your dashboard isn't available yet." />
      </div>
    </div>
  );
}

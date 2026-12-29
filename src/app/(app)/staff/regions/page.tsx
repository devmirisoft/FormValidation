import { redirect } from "next/navigation";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { RegionsForm } from "@/src/modules/staff/components/RegionsForm";
import { getRegionMap } from "@/src/modules/staff/queries";

export default function Page() {
  return (
    <PageTransition fallback={<PageLoading label="Loading regions…" />}>
      <Regions />
    </PageTransition>
  );
}

async function Regions() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/staff/regions");
  if (user.role !== "ADMIN") redirect("/staff"); // admin only, like adding staff
  const initial = await getRegionMap();

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>Regions</h1>
        <p className={`mt-1 max-w-3xl ${pageSubtitle}`}>
          Choose the states in each region. A state can be in only one. An RSM covers their whole region, ASMs choose
          states within it, and reports group customers by it.
        </p>
      </div>
      <RegionsForm initial={initial} />
    </div>
  );
}

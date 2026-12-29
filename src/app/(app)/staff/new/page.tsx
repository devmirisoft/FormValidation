import { redirect } from "next/navigation";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { StaffForm } from "@/src/modules/staff/components/StaffForm";
import { loadStaffFormContext } from "@/src/modules/staff/queries";

export default function Page() {
  return (
    <PageTransition fallback={<PageLoading label="Loading form…" />}>
      <NewStaff />
    </PageTransition>
  );
}

async function NewStaff() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/staff/new");
  if (user.role !== "ADMIN") redirect("/staff"); // admin only, see modules/staff/actions.ts
  const context = await loadStaffFormContext();

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>Add staff</h1>
        <p className={`mt-1 ${pageSubtitle}`}>We&apos;ll email them a link to set their password. The link works for 72 hours.</p>
      </div>
      <StaffForm
        invited
        context={context}
        initial={{
          name: "",
          username: "",
          email: "",
          phone: "",
          alternatePhone: "",
          emergencyPhone1: "",
          emergencyPhone2: "",
          dateOfBirth: "",
          permanentAddress: "",
          localAddress: "",
          nationality: "",
          maritalStatus: "",
          qualification: "",
          role: "STAFF",
          staffLevel: "",
          region: "",
          reportsToId: "",
          territoryStates: [],
          territoryCities: [],
          warehouse: "",
          linkedRsmIds: [],
          city: "",
          state: "",
          gender: "",
        }}
      />
    </div>
  );
}

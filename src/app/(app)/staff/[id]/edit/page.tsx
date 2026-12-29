import { notFound, redirect } from "next/navigation";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { StaffForm } from "@/src/modules/staff/components/StaffForm";
import { getStaffMember, loadStaffFormContext } from "@/src/modules/staff/queries";

export default function Page(props: PageProps<"/staff/[id]/edit">) {
  return (
    <PageTransition fallback={<PageLoading label="Loading staff member…" />}>
      <EditStaff params={props.params} />
    </PageTransition>
  );
}

async function EditStaff({ params }: { params: PageProps<"/staff/[id]/edit">["params"] }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/staff/${id}/edit`);
  if (user.role !== "ADMIN") redirect("/staff"); // admin only, see modules/staff/actions.ts
  const [member, context] = await Promise.all([getStaffMember(id), loadStaffFormContext()]);
  if (!member || member.role === "CUSTOMER") notFound();
  const invited = member.status === "INVITED";

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>Edit {member.name}</h1>
        <p className={`mt-1 ${pageSubtitle}`}>
          {invited
            ? "They haven't set a password yet. Saving emails them a fresh link."
            : "Changes apply within a minute, even if they're signed in."}
        </p>
      </div>
      <StaffForm
        invited={invited}
        context={context}
        initial={{
          id: member.id,
          name: member.name,
          username: member.username,
          email: member.email,
          phone: member.phone ?? "",
          alternatePhone: member.alternatePhone ?? "",
          emergencyPhone1: member.emergencyPhone1 ?? "",
          emergencyPhone2: member.emergencyPhone2 ?? "",
          dateOfBirth: member.dateOfBirth?.toISOString().slice(0, 10) ?? "",
          permanentAddress: member.permanentAddress ?? "",
          localAddress: member.localAddress ?? "",
          nationality: member.nationality ?? "",
          maritalStatus: member.maritalStatus ?? "",
          qualification: member.qualification ?? "",
          role: member.role,
          staffLevel: member.staffLevel ?? "",
          region: member.region ?? "",
          // The form keeps it only where it fits: an admin for the QC Head and NSM, an ASM for an SM.
          reportsToId: member.reportsTo?.id ?? "",
          territoryStates: member.territoryStates,
          territoryCities: member.territoryCities,
          warehouse: member.warehouse ?? "",
          linkedRsmIds: member.linkedRsms.map((r) => r.id),
          city: member.city ?? "",
          state: member.state ?? "",
          gender: member.gender ?? "",
        }}
      />
    </div>
  );
}

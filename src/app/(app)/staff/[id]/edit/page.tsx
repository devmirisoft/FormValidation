import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { PageLoading } from "@/src/modules/dealers/components/Loading";
import { StaffForm } from "@/src/modules/staff/components/StaffForm";
import { getStaffMember, loadStaffFormContext } from "@/src/modules/staff/queries";

export default function Page(props: PageProps<"/staff/[id]/edit">) {
  return (
    <Suspense fallback={<PageLoading label="Loading staff member…" />}>
      <EditStaff params={props.params} />
    </Suspense>
  );
}

async function EditStaff({ params }: { params: PageProps<"/staff/[id]/edit">["params"] }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/staff/${id}/edit`);
  if (user.role !== "ADMIN") redirect("/staff"); // admin only, see modules/staff/actions.ts
  const [member, context] = await Promise.all([getStaffMember(id), loadStaffFormContext()]);
  if (!member || member.role === "DEALER") notFound();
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
          dateOfBirth: member.dateOfBirth?.toISOString().slice(0, 10) ?? "",
          role: member.role,
          staffLevel: member.staffLevel ?? "",
          region: member.region ?? "",
          // Only an SM's ASM is chosen in the form; every other manager is derived from the region.
          reportsToId: member.reportsTo?.staffLevel === "ASM" ? member.reportsTo.id : "",
          territoryStates: member.territoryStates,
          territoryCities: member.territoryCities,
          city: member.city ?? "",
          state: member.state ?? "",
          gender: member.gender ?? "",
        }}
      />
    </div>
  );
}

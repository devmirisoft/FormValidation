import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { DealerForm } from "@/src/modules/dealers/components/DealerForm";
import { PageLoading } from "@/src/modules/dealers/components/Loading";
import { getDealer, listAssignableStaff } from "@/src/modules/dealers/queries";

export default function Page(props: PageProps<"/dealers/[id]/edit">) {
  return (
    <Suspense fallback={<PageLoading label="Loading dealer…" />}>
      <EditDealer params={props.params} />
    </Suspense>
  );
}

async function EditDealer({ params }: { params: PageProps<"/dealers/[id]/edit">["params"] }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/dealers/${id}/edit`);
  const dealer = await getDealer(user, id);
  if (!dealer) notFound();
  if (!can(user, "dealerMaster", "edit") || !dealer.terms) redirect(`/dealers/${id}`);

  const staff = await listAssignableStaff(user);
  // Keep the current assignee selectable even if they're no longer in the active list.
  if (!staff.some((s) => s.id === dealer.assignedStaff.id)) staff.unshift(dealer.assignedStaff);

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>Edit {dealer.name}</h1>
        <p className={`mt-1 ${pageSubtitle} tabular-nums`}>{dealer.dealerCode} · changes are saved straight away and recorded in Activity.</p>
      </div>
      <DealerForm
        canSetCode={user.role === "ADMIN"}
        cancelHref={`/dealers/${id}`}
        staff={staff}
        initial={{
          id: dealer.id,
          dealerCode: dealer.dealerCode,
          name: dealer.name,
          type: dealer.type,
          gstin: dealer.gstin ?? "",
          pan: dealer.pan ?? "",
          addressLine1: dealer.addressLine1,
          addressLine2: dealer.addressLine2 ?? "",
          city: dealer.city,
          state: dealer.state,
          country: dealer.country,
          postalCode: dealer.postalCode,
          paymentTerms: dealer.terms.paymentTerms,
          creditLimit: dealer.terms.creditLimit?.toString() ?? "",
          creditDays: dealer.terms.creditDays?.toString() ?? "",
          remarks: dealer.remarks ?? "",
          assignedStaffId: dealer.assignedStaff.id,
          contacts: dealer.contacts
            .filter((c) => c.isActive)
            .map((c) => ({
              key: c.id,
              id: c.id,
              name: c.name,
              designation: c.designation,
              designationOther: c.designationOther ?? "",
              phone: c.phone,
              email: c.email,
              isDecisionMaker: c.isDecisionMaker,
              hasPortalAccess: !!c.portalUser && c.portalUser.status !== "DEACTIVATED",
            })),
        }}
      />
    </div>
  );
}

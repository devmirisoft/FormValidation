import { notFound, redirect } from "next/navigation";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { CustomerForm } from "@/src/modules/customers/components/CustomerForm";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { getCustomer, listAssignableStaff } from "@/src/modules/customers/queries";

export default function Page(props: PageProps<"/customers/[id]/edit">) {
  return (
    <PageTransition fallback={<PageLoading label="Loading customer…" />}>
      <EditCustomer params={props.params} />
    </PageTransition>
  );
}

async function EditCustomer({ params }: { params: PageProps<"/customers/[id]/edit">["params"] }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/customers/${id}/edit`);
  const customer = await getCustomer(user, id);
  if (!customer) notFound();
  if (!can(user, "customerMaster", "edit") || !customer.terms) redirect(`/customers/${id}`);

  const staff = await listAssignableStaff(user);
  // Keep the current assignee selectable even if they're no longer in the active list.
  if (!staff.some((s) => s.id === customer.assignedStaff.id)) staff.unshift(customer.assignedStaff);

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>Edit {customer.name}</h1>
        <p className={`mt-1 ${pageSubtitle} tabular-nums`}>{customer.customerCode} · changes are saved straight away and recorded in Activity.</p>
      </div>
      <CustomerForm
        canSetCode={user.role === "ADMIN"}
        cancelHref={`/customers/${id}`}
        staff={staff}
        initial={{
          id: customer.id,
          customerCode: customer.customerCode,
          name: customer.name,
          type: customer.type,
          gstin: customer.gstin ?? "",
          pan: customer.pan ?? "",
          addressLine1: customer.addressLine1,
          addressLine2: customer.addressLine2 ?? "",
          city: customer.city,
          state: customer.state,
          country: customer.country,
          postalCode: customer.postalCode,
          paymentTerms: customer.terms.paymentTerms,
          creditLimit: customer.terms.creditLimit?.toString() ?? "",
          creditDays: customer.terms.creditDays?.toString() ?? "",
          remarks: customer.remarks ?? "",
          assignedStaffId: customer.assignedStaff.id,
          contacts: customer.contacts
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

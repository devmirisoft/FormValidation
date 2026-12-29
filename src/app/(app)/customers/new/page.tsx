import { redirect } from "next/navigation";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { CustomerForm, type CustomerFormValues } from "@/src/modules/customers/components/CustomerForm";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { listAssignableStaff } from "@/src/modules/customers/queries";

export default function Page() {
  return (
    <PageTransition fallback={<PageLoading label="Loading form…" />}>
      <NewCustomer />
    </PageTransition>
  );
}

async function NewCustomer() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/customers/new");
  if (!can(user, "customerMaster", "create")) redirect("/customers");
  const staff = await listAssignableStaff(user);

  const initial: CustomerFormValues = {
    customerCode: "",
    name: "",
    type: "DOMESTIC",
    gstin: "",
    pan: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    country: "India",
    postalCode: "",
    paymentTerms: "CREDIT",
    creditLimit: "",
    creditDays: "",
    remarks: "",
    // Staff usually create customers for themselves.
    assignedStaffId: staff.some((s) => s.id === user.id) ? user.id : "",
    contacts: [{ key: "new-0", name: "", designation: "", designationOther: "", phone: "+91 ", email: "", isDecisionMaker: true }],
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>New customer</h1>
        <p className={`mt-1 ${pageSubtitle}`}>The customer code is assigned automatically when you save.</p>
      </div>
      <CustomerForm initial={initial} staff={staff} canSetCode={user.role === "ADMIN"} cancelHref="/customers" />
    </div>
  );
}

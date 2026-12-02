import { Suspense } from "react";
import { redirect } from "next/navigation";
import { pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { DealerForm, type DealerFormValues } from "@/src/modules/dealers/components/DealerForm";
import { PageLoading } from "@/src/modules/dealers/components/Loading";
import { listAssignableStaff } from "@/src/modules/dealers/queries";

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading form…" />}>
      <NewDealer />
    </Suspense>
  );
}

async function NewDealer() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/dealers/new");
  if (!can(user, "dealerMaster", "create")) redirect("/dealers");
  const staff = await listAssignableStaff(user);

  const initial: DealerFormValues = {
    dealerCode: "",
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
    // Staff usually create dealers for themselves.
    assignedStaffId: staff.some((s) => s.id === user.id) ? user.id : "",
    contacts: [{ key: "new-0", name: "", designation: "", designationOther: "", phone: "+91 ", email: "", isDecisionMaker: true }],
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>New dealer</h1>
        <p className={`mt-1 ${pageSubtitle}`}>The dealer code is assigned automatically when you save.</p>
      </div>
      <DealerForm initial={initial} staff={staff} canSetCode={user.role === "ADMIN"} cancelHref="/dealers" />
    </div>
  );
}

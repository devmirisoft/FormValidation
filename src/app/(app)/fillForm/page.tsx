import { notFound, redirect } from "next/navigation";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { newCustomerForm } from "@/src/modules/customers/queries";
import { RequestForm } from "@/src/modules/request-form/components/RequestForm";
import { listCustomerOptions, listMembraneOptions } from "@/src/modules/request-form/queries";
import { draftSchema } from "@/src/modules/request-form/schema";

export default function Page() {
  return <PageTransition fallback={<PageLoading label="Loading form…" />}><NewRequest /></PageTransition>;
}

async function NewRequest() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/fillForm");
  if (!can(user, "requestForm", "create")) notFound();
  const [customers, membraneOptions, newCustomer] = await Promise.all([listCustomerOptions(user), listMembraneOptions(), newCustomerForm(user)]);
  const initial = draftSchema.parse({ product: { components: [{}] }, signatories: [{}] });

  return (
    <RequestForm
      initial={initial}
      customers={customers}
      customerId={user.role === "CUSTOMER" ? (customers[0]?.id ?? "") : ""}
      canChangeCustomer={user.role !== "CUSTOMER"}
      newCustomer={newCustomer}
      membraneOptions={membraneOptions}
    />
  );
}

import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { RequestForm } from "@/src/modules/request-form/components/RequestForm";
import { listCustomerOptions, listMembraneOptions } from "@/src/modules/request-form/queries";
import { draftSchema } from "@/src/modules/request-form/schema";

export default function Page() {
  return <Suspense fallback={<PageLoading label="Loading form…" />}><NewRequest /></Suspense>;
}

async function NewRequest() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/fillForm");
  if (!can(user, "requestForm", "create")) notFound();
  const [customers, membraneOptions] = await Promise.all([listCustomerOptions(user), listMembraneOptions()]);
  const initial = draftSchema.parse({ product: { components: [{}] }, signatories: [{}] });

  return (
    <RequestForm
      initial={initial}
      customers={customers}
      customerId={user.role === "CUSTOMER" ? (customers[0]?.id ?? "") : ""}
      canChangeCustomer={user.role !== "CUSTOMER"}
      membraneOptions={membraneOptions}
      submitLabel="Submit form"
    />
  );
}

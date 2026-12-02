import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { PageLoading } from "@/src/modules/dealers/components/Loading";
import { RequestForm } from "@/src/modules/request-form/components/RequestForm";
import { listDealerOptions, listMembraneOptions } from "@/src/modules/request-form/queries";
import { draftSchema } from "@/src/modules/request-form/schema";

export default function Page() {
  return <Suspense fallback={<PageLoading label="Loading form…" />}><NewRequest /></Suspense>;
}

async function NewRequest() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/fillForm");
  if (!can(user, "requestForm", "create")) notFound();
  const [dealers, membraneOptions] = await Promise.all([listDealerOptions(user), listMembraneOptions()]);
  const initial = draftSchema.parse({ product: { components: [{}] }, signatories: [{}] });

  return (
    <RequestForm
      initial={initial}
      dealers={dealers}
      dealerId={user.role === "DEALER" ? (dealers[0]?.id ?? "") : ""}
      canChangeDealer={user.role !== "DEALER"}
      membraneOptions={membraneOptions}
      submitLabel="Submit form"
    />
  );
}

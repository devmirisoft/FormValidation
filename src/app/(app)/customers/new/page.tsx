import { redirect } from "next/navigation";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { CustomerForm } from "@/src/modules/customers/components/CustomerForm";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { newCustomerForm } from "@/src/modules/customers/queries";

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
  const form = await newCustomerForm(user);
  if (!form) redirect("/customers");

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>New customer</h1>
        <p className={`mt-1 ${pageSubtitle}`}>The customer code is assigned automatically when you save.</p>
      </div>
      <CustomerForm {...form} cancelHref="/customers" />
    </div>
  );
}

import { notFound, redirect } from "next/navigation";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { CompanySettingsForm } from "@/src/modules/accounts/components/CompanySettingsForm";
import { getCompanySettings } from "@/src/modules/accounts/queries";

export default function Page() {
  return (
    <PageTransition fallback={<PageLoading label="Loading settings…" />}>
      <CompanySettingsPage />
    </PageTransition>
  );
}

async function CompanySettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/settings/company");
  if (user.role !== "ADMIN") notFound();
  const s = await getCompanySettings();
  const str = (v: { toString(): string } | null | undefined) => (v == null ? "" : v.toString());
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="mb-8">
        <h1 className={pageTitle}>Company settings</h1>
        <p className={`mt-1 ${pageSubtitle}`}>{s ? "Used on every quotation, proforma invoice and statement." : "Fill these in before the first quotation can be made."}</p>
      </div>
      <CompanySettingsForm
        initial={{
          legalName: str(s?.legalName), address: str(s?.address), state: str(s?.state), gstin: str(s?.gstin), pan: str(s?.pan),
          email: str(s?.email), phone: str(s?.phone), bankName: str(s?.bankName), accountName: str(s?.accountName),
          accountNumber: str(s?.accountNumber), ifsc: str(s?.ifsc), branch: str(s?.branch), swift: str(s?.swift),
          defaultTerms: str(s?.defaultTerms), sacCode: s ? s.sacCode : "998346", gstRate: s ? str(s.gstRate) : "18",
          quotationValidityDays: s ? String(s.quotationValidityDays) : "30", lutNumber: str(s?.lutNumber),
        }}
      />
    </div>
  );
}

import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { iconProps, pageSubtitle, pageTitle, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { NewAgreementForm } from "@/src/modules/agreement/components/AgreementForm";
import { getAgreementCustomer, getCurrentAgreement, isAgreementAdmin } from "@/src/modules/agreement/queries";
import { PageLoading } from "@/src/modules/customers/components/Loading";

type Props = PageProps<"/customers/[id]/agreements/new">;

export default function Page(props: Props) {
  return (
    <PageTransition fallback={<PageLoading label="Loading…" />}>
      <NewAgreement params={props.params} />
    </PageTransition>
  );
}

/** Opens the customer's one agreement (the editor while it's a draft), or starts it when there is none. */
async function NewAgreement({ params }: Pick<Props, "params">) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/customers/${id}/agreements/new`);
  const customer = isAgreementAdmin(user) ? await getAgreementCustomer(user, id) : null;
  if (!customer) notFound();
  const [current, universal] = await Promise.all([
    getCurrentAgreement(db, id),
    db.universalAgreementVersion.findFirst({ where: { status: "PUBLISHED" }, select: { version: true, title: true } }),
  ]);
  if (current) redirect(`/customers/${id}/agreements/${current.id}${current.status === "DRAFT" ? "/edit" : ""}`);
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Link href={`/customers/${id}?tab=agreements`} className={`${textLink} inline-flex items-center gap-1.5 text-sm`}>
        <ArrowLeft {...iconProps} /> {customer.name}
      </Link>
      <header className="mt-4 mb-8">
        <h1 className={pageTitle}>New agreement</h1>
        <p className={`${pageSubtitle} mt-1`}>Each customer has one agreement. You&apos;ll check the text and pick signatories next.</p>
      </header>
      {customer.status === "ACTIVE" ? (
        <NewAgreementForm customerId={id} universal={universal} />
      ) : (
        <InlineMessage tone="warning">This customer is inactive. Reactivate it before creating an agreement.</InlineMessage>
      )}
    </div>
  );
}

import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { iconProps, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { UniversalVersionView } from "@/src/modules/agreement/components/UniversalVersionView";
import { isAgreementAdmin } from "@/src/modules/agreement/queries";
import { PageLoading } from "@/src/modules/customers/components/Loading";

type Props = PageProps<"/customers/agreement/[versionId]">;

export default function Page(props: Props) {
  return (
    <PageTransition fallback={<PageLoading label="Loading the agreement…" />}>
      <Version params={props.params} />
    </PageTransition>
  );
}

async function Version({ params }: Pick<Props, "params">) {
  const { versionId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/customers/agreement/${versionId}`);
  if (!isAgreementAdmin(user)) notFound();
  const [v, draft] = await Promise.all([
    db.universalAgreementVersion.findUnique({ where: { id: versionId }, include: { publishedBy: { select: { name: true } } } }),
    db.universalAgreementVersion.findFirst({ where: { status: "DRAFT" }, select: { version: true } }),
  ]);
  if (!v) notFound();
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Link href="/customers/agreement/history" className={`${textLink} inline-flex items-center gap-1.5 text-sm`}>
        <ArrowLeft {...iconProps} /> Version history
      </Link>
      <UniversalVersionView v={v} draftVersion={draft?.version ?? null} />
    </div>
  );
}

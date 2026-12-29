import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card, iconProps, pageSubtitle, pageTitle, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { CreateDraftButton, UniversalEditor } from "@/src/modules/agreement/components/UniversalEditor";
import { UniversalVersionView } from "@/src/modules/agreement/components/UniversalVersionView";
import { isAgreementAdmin } from "@/src/modules/agreement/queries";
import { PageLoading } from "@/src/modules/customers/components/Loading";

export default function Page() {
  return (
    <PageTransition fallback={<PageLoading label="Loading the editor…" />}>
      <Editor />
    </PageTransition>
  );
}

/**
 * The draft in progress if there is one; otherwise the published version (read-only, with Edit), or a first-draft
 * prompt. Never a redirect: a cached redirect would send "Edit" back to the read-only page.
 */
async function Editor() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/customers/agreement");
  if (!isAgreementAdmin(user)) notFound();
  const [draft, published] = await Promise.all([
    db.universalAgreementVersion.findFirst({ where: { status: "DRAFT" }, select: { id: true, version: true, title: true, bodyHtml: true } }),
    db.universalAgreementVersion.findFirst({ where: { status: "PUBLISHED" }, include: { publishedBy: { select: { name: true } } } }),
  ]);
  const back = (
    <Link href="/customers" className={`${textLink} inline-flex items-center gap-1.5 text-sm`}>
      <ArrowLeft {...iconProps} /> Customers
    </Link>
  );
  if (!draft && published) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {back}
        <UniversalVersionView v={published} draftVersion={null} />
      </div>
    );
  }

  return (
    <div className="px-4 py-8 sm:px-6">
      {back}
      <header className="mt-4 mb-8">
        <h1 className={pageTitle}>Universal agreement</h1>
        <p className={`${pageSubtitle} mt-1`}>
          {draft ? <span className="tabular-nums">Version {draft.version} · Draft</span> : "The default agreement every new customer receives as a draft."}
        </p>
      </header>
      {draft ? (
        <EditorFor draft={draft} />
      ) : (
        <div className={card}>
          <EmptyState
            icon={FileText}
            title="No universal agreement yet"
            description="Write the first version. Once published, every new customer gets a draft of it."
            action={<CreateDraftButton fromId={null} label="Create first draft" />}
          />
        </div>
      )}
    </div>
  );
}

async function EditorFor({ draft }: { draft: { id: string; version: number; title: string; bodyHtml: string } }) {
  const [customers, awaitingCount] = await Promise.all([
    db.customer.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true, customerCode: true } }),
    db.agreement.count({ where: { status: "AWAITING_SIGNATURES" } }),
  ]);
  return <UniversalEditor version={draft} customers={customers} awaitingCount={awaitingCount} />;
}

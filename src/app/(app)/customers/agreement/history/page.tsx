import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, History } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { Badge } from "@/src/components/ui/Badge";
import { DataTable } from "@/src/components/ui/DataTable";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { iconProps, pageSubtitle, pageTitle, textLink } from "@/src/components/ui/styles";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { isAgreementAdmin } from "@/src/modules/agreement/queries";
import { UNIVERSAL_STATUS_LABELS } from "@/src/modules/agreement/universal";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { formatDate } from "@/src/modules/dashboard/admin/types";

export default function Page() {
  return (
    <PageTransition fallback={<PageLoading label="Loading versions…" />}>
      <Versions />
    </PageTransition>
  );
}

async function Versions() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/customers/agreement/history");
  if (!isAgreementAdmin(user)) notFound();
  const rows = await db.universalAgreementVersion.findMany({
    orderBy: { version: "desc" },
    select: { id: true, version: true, title: true, status: true, publishedAt: true, retiredAt: true, publishedBy: { select: { name: true } } },
  });
  const date = (d: Date | null) => (d ? <span className="tabular-nums">{formatDate(d)}</span> : <span className="text-slate-400">—</span>);

  return (
    <div className="px-4 py-8 sm:px-6">
      <Link href="/customers/agreement" className={`${textLink} inline-flex items-center gap-1.5 text-sm`}>
        <ArrowLeft {...iconProps} /> Universal agreement
      </Link>
      <header className="mt-4 mb-8">
        <h1 className={pageTitle}>Version history</h1>
        <p className={`${pageSubtitle} mt-1`}>Every version of the universal agreement. Published versions are never changed.</p>
      </header>
      <DataTable
        caption="Universal agreement versions"
        rows={rows}
        rowKey={(r) => r.id}
        rowHref={(r) => `/customers/agreement/${r.id}`}
        noun={["version", "versions"]}
        empty={<EmptyState icon={History} title="No versions yet" description="Versions appear here once you create the first draft." />}
        columns={[
          { key: "version", header: "Version", align: "right", cell: (r) => <span className="tabular-nums">{r.version}</span> },
          { key: "title", header: "Title", cell: (r) => r.title },
          {
            key: "status",
            header: "Status",
            cell: (r) => <Badge tone={r.status === "PUBLISHED" ? "success" : "neutral"}>{UNIVERSAL_STATUS_LABELS[r.status]}</Badge>,
          },
          { key: "publishedBy", header: "Published by", cell: (r) => r.publishedBy?.name ?? <span className="text-slate-400">—</span> },
          { key: "publishedAt", header: "Published", cell: (r) => date(r.publishedAt) },
          { key: "retiredAt", header: "Retired", cell: (r) => date(r.retiredAt) },
        ]}
      />
    </div>
  );
}

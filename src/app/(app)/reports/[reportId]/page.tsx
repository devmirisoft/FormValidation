import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { ReportShell } from "@/src/modules/reports/components/ReportShell";
import { reportFor } from "@/src/modules/reports/definitions";
import {
  describeFilters,
  LIST_PAGE_SIZE,
  loadFilterOptions,
  parseQuery,
  runReport,
  toParams,
  withParams,
} from "@/src/modules/reports/engine";

export default function Page(props: PageProps<"/reports/[reportId]">) {
  return (
    <Suspense fallback={<PageLoading label="Loading report…" />}>
      <ReportPage params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ReportPage({ params, searchParams }: Pick<PageProps<"/reports/[reportId]">, "params" | "searchParams">) {
  const { reportId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/reports/${encodeURIComponent(reportId)}`);
  // Unknown, or not for this role (e.g. Value-wise for QC Head, Customer-wise for a customer). The proxy answers 404 first.
  const def = can(user, "reports", "view") ? reportFor(reportId, user.role) : null;
  if (!def) notFound();

  const q = parseQuery(def, user.role, await searchParams);
  const [result, options, filterLines] = await Promise.all([
    runReport(user, def, q),
    loadFilterOptions(user),
    describeFilters(user, def, q),
  ]);
  if (result.status === "ok" && result.kind === "list" && result.rows.length === 0 && result.total > 0) {
    const last = Math.ceil(result.total / LIST_PAGE_SIZE);
    redirect(withParams(`/reports/${def.id}`, { ...toParams(def, q), ...(q.sort ? { sort: q.sort, dir: q.dir } : {}), page: String(last) }));
  }

  return (
    <ReportShell
      def={def}
      q={q}
      result={result}
      options={options}
      filterLines={filterLines}
      user={{ name: user.name ?? user.email ?? "User", role: user.role }}
      generatedAt={new Date()}
    />
  );
}

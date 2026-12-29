import { notFound, redirect } from "next/navigation";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { PageLoading } from "@/src/modules/customers/components/Loading";
import { ReportShell } from "@/src/modules/reports/components/ReportShell";
import { reportAt } from "@/src/modules/reports/definitions";
import {
  describeFilters,
  LIST_PAGE_SIZE,
  loadFilterOptions,
  parseQuery,
  reportHref,
  runReport,
  toParams,
} from "@/src/modules/reports/engine";

export default function Page(props: PageProps<"/reports/[section]">) {
  return (
    <PageTransition fallback={<PageLoading label="Loading report…" />}>
      <ReportPage params={props.params} searchParams={props.searchParams} />
    </PageTransition>
  );
}

async function ReportPage({ params, searchParams }: Pick<PageProps<"/reports/[section]">, "params" | "searchParams">) {
  const { section } = await params;
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/reports/${encodeURIComponent(section)}`);
  // Unknown section or tab, or not for this role (e.g. Value-wise for QC Head, Customer-wise for a customer). The proxy answers 404 first.
  const def = can(user, "reports", "view") ? reportAt(section, typeof sp.view === "string" ? sp.view : undefined, user.role) : null;
  if (!def) notFound();

  const q = parseQuery(def, user.role, sp);
  const [result, options, filterLines] = await Promise.all([
    runReport(user, def, q),
    loadFilterOptions(user),
    describeFilters(user, def, q),
  ]);
  if (result.status === "ok" && result.kind === "list" && result.rows.length === 0 && result.total > 0) {
    const last = Math.ceil(result.total / LIST_PAGE_SIZE);
    redirect(reportHref(def, { ...toParams(def, q), ...(q.sort ? { sort: q.sort, dir: q.dir } : {}), page: String(last) }));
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

import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { focusRing, pageTitle } from "@/src/components/ui/styles";
import { Loading } from "@/src/modules/dealers/components/Loading";
import { RequestStatusBadge } from "@/src/modules/request-form/components/RevisionHistory";
import { STAGE_LABELS, revisionLabel } from "@/src/modules/request-form/options";
import { loadProject } from "@/src/modules/request-form/queries";

// Later modules fill these in; until then the tabs show where they'll live.
const LATER_TABS = ["Accounts", "Protocol", "Drug receipt", "Validation", "Closure"];

export default function Layout({ children, params }: LayoutProps<"/projects/[id]">) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 print:max-w-none print:p-0">
      <Suspense fallback={<Loading label="Loading request…" />}>
        <ProjectHeader params={params} />
      </Suspense>
      {children}
    </div>
  );
}

async function ProjectHeader({ params }: { params: LayoutProps<"/projects/[id]">["params"] }) {
  const { id } = await params;
  const loaded = await loadProject(id);
  if (!loaded) notFound(); // missing and out-of-scope look the same
  const { project } = loaded;
  // The revision in effect, plus a newer one being drafted or waiting for approval.
  const shown = project.current ?? project.latest;
  const latest = project.latest;
  const newer =
    latest.id === shown.id
      ? null
      : !latest.submittedAt
        ? `${revisionLabel(latest.revisionNo)} in draft`
        : project.form.status === "REVISION_PENDING_APPROVAL"
          ? `${revisionLabel(latest.revisionNo)} pending approval`
          : null;

  return (
    <header className="mb-8 print:hidden">
      <h1 className={`${pageTitle} tabular-nums`}>Request {project.number}</h1>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-500">
        <RequestStatusBadge status={project.form.status} />
        <span className="tabular-nums text-slate-700">
          {revisionLabel(shown.revisionNo)}
          {newer && <span className="text-slate-500"> · {newer}</span>}
        </span>
        <span aria-hidden className="text-slate-300">·</span>
        <span className="text-slate-700">{project.dealer.name}</span>
        <span aria-hidden className="text-slate-300">·</span>
        <span>Stage: {STAGE_LABELS[project.stage]}</span>
      </div>
      <nav aria-label="Project sections" className="mt-6 overflow-x-auto border-b border-slate-200">
        <ul className="flex gap-6">
          <li>
            <Link
              href={`/projects/${project.id}/request`}
              aria-current="page"
              className={`-mb-px inline-flex h-10 items-center border-b-2 border-brand-600 text-sm font-medium whitespace-nowrap text-slate-900 ${focusRing}`}
            >
              Request
            </Link>
          </li>
          {LATER_TABS.map((t) => (
            <li key={t}>
              <span aria-disabled="true" title="Coming soon" className="-mb-px inline-flex h-10 cursor-not-allowed items-center border-b-2 border-transparent text-sm font-medium whitespace-nowrap text-slate-400">
                {t}
                <span className="sr-only"> (coming soon)</span>
              </span>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}

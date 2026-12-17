import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { CircleCheck, Clock, SearchX } from "lucide-react";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { FiltersProvider } from "@/src/components/ui/TableFilters";
import { card, focusRing, pageSubtitle, pageTitle, sectionHeading, textLink } from "@/src/components/ui/styles";
import type { Role } from "@/src/generated/prisma/client";
import { formatPrintDate, formatTime24 } from "@/src/modules/request-form/options";
import { rangeCaption } from "../dates";
import { SECTIONS, sectionsFor, type ReportDefinition } from "../definitions";
import { DATE_BASES, DIMENSIONS, dimensionUsableBy, type Value } from "../dimensions";
import {
  drillHref,
  LIST_PAGE_SIZE,
  MAX_EXPORT_ROWS,
  parseQuery,
  reportTableId,
  toParams,
  withParams,
  type FilterLine,
  type FilterOptions,
  type ReportQuery,
  type ReportResult,
} from "../engine";
import { groupedTable, listTable } from "../table";
import { availableOnce, type DateBasisId, type DimensionId } from "../types";
import { ExportMenu } from "./ExportMenu";
import { ReportChart } from "./ReportChart";
import { ClearFiltersButton, ReportBody, ReportFilters, type SelectFilter } from "./ReportFilters";
import { ReportSummary } from "./ReportSummary";
import { ReportTable } from "./ReportTable";

type Props = {
  def: ReportDefinition;
  q: ReportQuery;
  result: ReportResult;
  options: FilterOptions;
  filterLines: FilterLine[];
  user: { name: string; role: Role };
  generatedAt: Date;
};

/** Filters with a control in the bar, in bar order. Anything else that is set shows as a chip. */
const CONTROLS: DimensionId[] = ["customer", "assignedStaff", "region", "state", "filterType", "study", "stage"];

/** A report page: header, filters, then tiles, chart and table (or the list), all from one query. */
export function ReportShell({ def, q, result, options, filterLines, user, generatedAt }: Props) {
  const base = `/reports/${def.id}`;
  const params = toParams(def, q);
  const views = sectionsFor(user.role).find((s) => s.some((r) => r.id === def.id)) ?? [def];
  const sorted: Record<string, string> = q.sort ? { sort: q.sort, dir: q.dir } : {};
  const usable = (id: DimensionId) => dimensionUsableBy(DIMENSIONS[id], user.role) && def.fixed?.[id] === undefined;

  const optionsFor: Partial<Record<DimensionId, readonly Value[] | null | undefined>> = {
    customer: options.customers,
    assignedStaff: options.staff,
    region: options.regions,
    state: options.states,
    filterType: DIMENSIONS.filterType.values,
    study: DIMENSIONS.study.values,
    stage: DIMENSIONS.stage.values,
  };
  const selects: SelectFilter[] = CONTROLS.flatMap((id) => {
    const opts = optionsFor[id];
    return opts && usable(id) ? [{ param: DIMENSIONS[id].param, label: DIMENSIONS[id].label, options: [...opts] }] : [];
  });
  const withControl = new Set(selects.map((s) => s.param));
  const chips = (Object.keys(q.filters) as DimensionId[])
    .filter((id) => !withControl.has(DIMENSIONS[id].param))
    .map((id) => {
      const label = DIMENSIONS[id].label;
      return { param: DIMENSIONS[id].param, label: `${label}: ${filterLines.find((l) => l.label === label)?.value ?? q.filters[id]}` };
    });
  const filterKeys = ["range", "from", "to", "basis", ...withControl, ...chips.map((c) => c.param)];
  const active = Object.keys(params).length > 0;

  const sortFor = (key: string) => {
    const dir = q.sort === key ? q.dir || null : null;
    const next = dir === null ? "asc" : dir === "asc" ? "desc" : "";
    return { dir, href: withParams(base, { ...params, ...(next ? { sort: key, dir: next } : {}) }) };
  };

  const rowCount = result.status === "ok" ? (result.kind === "list" ? result.total : result.rows.length) : 0;
  const blocked =
    result.status === "unavailable"
      ? `${availableOnce(result.modules)}.`
      : rowCount > MAX_EXPORT_ROWS
        ? `More than ${MAX_EXPORT_ROWS.toLocaleString("en-IN")} rows. Narrow the filters to download.`
        : null;

  const empty = (
    <EmptyState
      icon={SearchX}
      title="No projects match these filters."
      description={active ? "Try a different filter, or clear them." : def.asOfToday ? "There are no open projects." : "Try a longer period."}
      action={active ? <ClearFiltersButton variant="secondary" /> : undefined}
    />
  );

  let body: ReactNode;
  if (result.status === "unavailable") {
    body = (
      <div className={card}>
        <EmptyState
          icon={Clock}
          title={availableOnce(result.modules)}
          description="This report needs data that module records. It fills in by itself once the module is in use."
          action={active ? <ClearFiltersButton variant="secondary" /> : undefined}
        />
      </div>
    );
  } else if (result.kind === "list" ? result.total === 0 : !result.totals.projects) {
    body = <div className={card}>{empty}</div>;
  } else if (result.kind === "grouped" && def.kind === "grouped") {
    const dim = DIMENSIONS[def.dimension];
    body = (
      <div className="space-y-8">
        <ReportSummary def={def} q={q} totals={result.totals} />
        {result.series && <ReportChart def={def} series={result.series} />}
        <div>
          <ReportTable
            id={reportTableId(def)}
            caption={def.title}
            model={groupedTable(def, result, (key) => drillHref(def, q, { [def.dimension]: key }))}
            noun={dim.noun}
            empty={empty}
            sortFor={sortFor}
          />
          {"multi" in dim && dim.multi && <p className="mt-1 text-xs text-slate-500">{dim.multi}</p>}
        </div>
        {def.list && result.list && (
          <section>
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className={sectionHeading}>{def.list.title}</h2>
              {result.list.total > result.list.rows.length && (
                <Link href={drillHref(def, q, def.list.filters)} className={`${textLink} text-sm`}>
                  View all {result.list.total}
                </Link>
              )}
            </div>
            <ReportTable
              caption={def.list.title}
              model={listTable(user.role, result.list.rows)}
              noun={["project", "projects"]}
              empty={<EmptyState icon={CircleCheck} title="None" description="No open project is older than 90 days." />}
            />
          </section>
        )}
      </div>
    );
  } else if (result.kind === "list") {
    body = (
      <ReportTable
        caption={def.title}
        model={listTable(user.role, result.rows)}
        noun={["project", "projects"]}
        empty={empty}
        sortFor={sortFor}
        pagination={{
          page: q.page,
          pageSize: LIST_PAGE_SIZE,
          total: result.total,
          hrefFor: (page) => withParams(base, { ...params, ...sorted, ...(page > 1 ? { page: String(page) } : {}) }),
        }}
      />
    );
  }

  return (
    <div className={`${def.kind === "list" ? "" : "mx-auto max-w-7xl"} px-4 py-8 sm:px-6 print:max-w-none print:p-0`}>
      {/* Reports print landscape; this replaces the portrait default of globals.css while the page is open. */}
      <style>{"@page { size: A4 landscape; margin: 12mm; }"}</style>

      <div className="mb-6 hidden border-b border-slate-300 pb-3 text-slate-900 print:block">
        <div className="flex items-start justify-between gap-6">
          <div className="flex items-center gap-3">
            <Image src="/omsons-logo.png" alt="Omsons" width={40} height={40} className="h-10 w-10 object-contain" />
            <div>
              <p className="text-base font-semibold">Omsons Glassware Pvt. Ltd.</p>
              <p className="text-sm text-slate-700">Filter validation report</p>
            </div>
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-3 text-right text-xs tabular-nums">
            <dt className="text-slate-600">Generated</dt>
            <dd>{`${formatPrintDate(generatedAt)} ${formatTime24(generatedAt)}`}</dd>
            <dt className="text-slate-600">By</dt>
            <dd>{user.name}</dd>
          </dl>
        </div>
        <p className="mt-4 text-xl font-semibold">{def.title}</p>
        <p className="mt-1 text-xs text-slate-700">{filterLines.map((l) => `${l.label}: ${l.value}`).join(" · ")}</p>
      </div>

      <div className="mb-8 flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div>
          <h1 className={pageTitle}>{views.length > 1 ? SECTIONS[def.section].title : def.title}</h1>
          <p className={`mt-1 ${pageSubtitle}`}>{def.description}</p>
        </div>
        <ExportMenu reportId={def.id} params={{ ...params, ...sorted }} rowCount={rowCount} blocked={blocked} />
      </div>

      {views.length > 1 && (
        // The section's reports, as a view switch. Filters you set carry over; each report's own defaults fill the rest.
        <nav aria-label={`${SECTIONS[def.section].title} reports`} className="mb-4 inline-flex flex-wrap rounded-lg bg-slate-100 p-1 print:hidden">
          {views.map((v) => {
            const current = v.id === def.id;
            return (
              <Link
                key={v.id}
                href={withParams(`/reports/${v.id}`, toParams(v, parseQuery(v, user.role, params, q.today)))}
                aria-current={current ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150 ease-out ${focusRing} ${
                  current ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {v.title}
              </Link>
            );
          })}
        </nav>
      )}

      <FiltersProvider basePath={base} values={Object.fromEntries(filterKeys.map((k) => [k, params[k] ?? ""]))} keep={sorted}>
        <ReportFilters
          today={q.today}
          showDates={!def.asOfToday}
          defaults={{ range: def.defaultRange, basis: def.defaultBasis }}
          range={q.range}
          bases={(Object.keys(DATE_BASES) as DateBasisId[]).map((id) => {
            const b = DATE_BASES[id];
            return { id, label: b.label, unavailable: "pending" in b ? availableOnce([b.pending]) : undefined };
          })}
          selects={selects}
          chips={chips}
        />
        <p className="sr-only" aria-live="polite">
          {def.asOfToday ? "As of today" : rangeCaption(q.range)}
        </p>
        <ReportBody>{body}</ReportBody>
      </FiltersProvider>
    </div>
  );
}

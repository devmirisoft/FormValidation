import type { ReactNode } from "react";
import { connection } from "next/server";
import { BarChart } from "@/src/components/ui/BarChart";
import { StatTile } from "@/src/components/ui/StatTile";
import { caption, pageSubtitle, pageTitle, sectionHeading } from "@/src/components/ui/styles";
import {
  getActionQueue,
  getDashboardCharts,
  getEtaRisk,
  getKpiSummary,
  getMoneySummary,
  getRecentActivity,
} from "../queries";
import { formatDate, formatPercent, periodQuery, type ActionItem } from "../types";
import { ActionQueue } from "./ActionQueue";
import { ActivityFeed } from "./ActivityFeed";
import { DateRangeFilter, resolveRange } from "./DateRangeFilter";
import { EtaRiskTable } from "./EtaRiskTable";
import { MoneySummary } from "./MoneySummary";

export function Section({ title, scope, children }: { title: string; scope?: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className={sectionHeading}>{title}</h2>
        {scope && <p className={`${caption} tabular-nums`}>{scope}</p>}
      </div>
      {children}
    </section>
  );
}

export async function AdminDashboard({
  extraActions = [],
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
  /** Real counts from other modules (agreements), shown after the queue items. */
  extraActions?: ActionItem[];
}) {
  // Everything below reads the clock; keep it out of the (partial) prerender.
  await connection();
  const now = new Date();
  const range = resolveRange(searchParams, now);
  const period = periodQuery(range);
  const [actions, kpi, money, charts, etaRisk, activity] = await Promise.all([
    getActionQueue(),
    getKpiSummary(range),
    getMoneySummary(range),
    getDashboardCharts(range),
    getEtaRisk(),
    getRecentActivity(15),
  ]);
  const decided = kpi.passed + kpi.failed;
  const periodLabel = `${formatDate(range.from)} – ${formatDate(range.to)}`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className={pageTitle}>Admin dashboard</h1>
          <p className={`${pageSubtitle} mt-1 tabular-nums`}>{periodLabel}</p>
        </div>
        <DateRangeFilter range={range} today={now} />
      </header>

      <Section title="Action queue" scope="As of today">
        <ActionQueue items={[...actions, ...extraActions]} />
      </Section>

      <Section title="Projects" scope={periodLabel}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Active projects" value={kpi.activeProjects} caption="As of today" href="/projects?status=active" />
          <StatTile label="New requests" value={kpi.newRequests} caption="Received in period" href={`/projects?status=REQUEST&${period}`} />
          <StatTile label="Closed" value={kpi.closed} caption="Closure signed in period" href={`/projects?closed=1&${period}`} />
          <StatTile
            label="Pass rate"
            value={decided ? formatPercent(kpi.passed / decided) : "—"}
            caption={decided ? `${kpi.passed} passed · ${kpi.failed} failed` : "No closures in period"}
            href={`/projects?closed=1&result=any&${period}`}
          />
        </div>
      </Section>

      <Section title="Money" scope={periodLabel}>
        <MoneySummary data={money} period={period} />
      </Section>

      <Section title="Charts" scope={periodLabel}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <BarChart title="Projects by stage" data={charts.byStage} orientation="horizontal" categoryLabel="Stage" valueLabel="projects" />
          <BarChart title="Requests and closures per month, last 12 months" data={charts.requestsPerMonth} orientation="vertical" categoryLabel="Month" valueLabel="requests" lineLabel="closures" />
          <BarChart title="Open projects by days in current stage" data={charts.ageing} orientation="vertical" categoryLabel="Days in stage" valueLabel="projects" />
          <BarChart title="Projects by state" data={charts.byState} orientation="horizontal" categoryLabel="State" valueLabel="projects" />
        </div>
      </Section>

      <Section title="ETA risk" scope="Due within 7 days or past ETA · As of today">
        <EtaRiskTable rows={etaRisk} />
      </Section>

      <Section title="Recent activity" scope="Last 15 changes">
        <ActivityFeed entries={activity} />
      </Section>
    </div>
  );
}

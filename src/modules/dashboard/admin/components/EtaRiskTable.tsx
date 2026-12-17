import Link from "next/link";
import { CalendarClock, TriangleAlert } from "lucide-react";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card, tableHeadCell, textLink } from "@/src/components/ui/styles";
import { STAGE_LABELS, formatDate, type EtaRiskRow } from "../types";

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export function EtaRiskTable({ rows }: { rows: EtaRiskRow[] }) {
  if (rows.length === 0) {
    return (
      <div className={card}>
        <EmptyState icon={CalendarClock} title="No projects at risk" description="Nothing is due in the next 7 days or past its ETA." />
      </div>
    );
  }
  return (
    <div className={`${card} overflow-hidden`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <caption className="sr-only">Projects due within 7 days or past ETA, soonest first</caption>
          <thead className="border-b border-slate-200 bg-slate-50 text-left">
            <tr>
              <th scope="col" className={tableHeadCell}>Request no.</th>
              <th scope="col" className={tableHeadCell}>Customer</th>
              <th scope="col" className={tableHeadCell}>Stage</th>
              <th scope="col" className={`${tableHeadCell} text-right`}>ETA</th>
              <th scope="col" className={`${tableHeadCell} text-right`}>Days left / over</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => {
              const over = r.daysLeft < 0;
              return (
                <tr key={r.projectId} className="h-11 transition-colors duration-150 ease-out hover:bg-slate-50">
                  <th scope="row" className="px-4 text-left font-normal">
                    <Link href={`/projects/${r.projectId}`} className={`${textLink} tabular-nums`}>{r.requestNo}</Link>
                  </th>
                  <td className="px-4 text-slate-700">{r.customer}</td>
                  <td className="px-4 text-slate-700">{STAGE_LABELS[r.stage]}</td>
                  <td className="px-4 text-right tabular-nums text-slate-700">{formatDate(r.eta)}</td>
                  <td className="px-4 text-right tabular-nums">
                    {over ? (
                      <span className="inline-flex items-center gap-1 font-medium text-danger">
                        <TriangleAlert size={14} strokeWidth={1.75} aria-hidden /> Overdue · {days(-r.daysLeft)}
                      </span>
                    ) : (
                      <span className="text-slate-700">{r.daysLeft === 0 ? "Due today" : `${days(r.daysLeft)} left`}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-4 py-2.5 text-right text-xs text-slate-500 tabular-nums">
        {rows.length} {rows.length === 1 ? "project" : "projects"}
      </p>
    </div>
  );
}

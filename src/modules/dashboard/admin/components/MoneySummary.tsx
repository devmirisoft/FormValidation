import { CircleCheck, TriangleAlert } from "lucide-react";
import { StatTile } from "@/src/components/ui/StatTile";
import { formatINR, formatINRCompact, type MoneySummaryData } from "../types";

export function MoneySummary({ data, period }: { data: MoneySummaryData; period: string }) {
  const overdue = data.overdue > 0;
  const money = (n: number) => ({ value: formatINRCompact(n), valueTitle: formatINR(n) });

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <StatTile label="Quoted value" {...money(data.quoted)} caption="Quotations in period" href={`/accounts?view=quotations&${period}`} />
      <StatTile label="PO value" {...money(data.po)} caption="POs received in period" href={`/accounts?view=purchase-orders&${period}`} />
      <StatTile label="Received" {...money(data.received)} caption="Payments in period" href={`/accounts?view=payments&${period}`} />
      <StatTile label="Outstanding" {...money(data.outstanding)} caption="As of today" href="/accounts?status=outstanding" />
      <StatTile
        label="Overdue beyond credit days"
        {...money(data.overdue)}
        tone={overdue ? "danger" : undefined}
        href="/accounts?status=overdue"
        caption={
          overdue ? (
            <span className="inline-flex items-center gap-1 font-medium text-danger">
              <TriangleAlert size={14} strokeWidth={1.75} aria-hidden />
              Overdue · {data.overdueInvoices} {data.overdueInvoices === 1 ? "invoice" : "invoices"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <CircleCheck size={14} strokeWidth={1.75} aria-hidden /> None overdue · As of today
            </span>
          )
        }
      />
    </div>
  );
}

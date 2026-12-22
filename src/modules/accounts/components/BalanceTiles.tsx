import type { ReactNode } from "react";
import { AlertTriangle, BookOpen } from "lucide-react";
import { StatTile } from "@/src/components/ui/StatTile";
import { formatINRCompact } from "@/src/modules/dashboard/admin/types";
import { formatINR } from "@/src/modules/customers/options";
import type { Ageing } from "../ageing";
import { drCr } from "./LedgerTable";

/** Balance due (or paid in advance) and overdue, as of today. Shared by the statement of account and the customer dashboard. */
export function BalanceTiles({ ageing, href, balanceCaption = "As of today" }: { ageing: Ageing; href?: string; balanceCaption?: ReactNode }) {
  return (
    <>
      <StatTile
        label={ageing.balance.isNegative() ? "Paid in advance" : "Balance due"}
        value={formatINRCompact(ageing.balance.abs().toNumber())}
        valueTitle={drCr(ageing.balance)}
        caption={balanceCaption}
        href={href}
        icon={href ? BookOpen : undefined}
      />
      <StatTile
        label="Overdue"
        value={formatINRCompact(ageing.overdue.amount.toNumber())}
        valueTitle={formatINR(ageing.overdue.amount.toString())}
        tone={ageing.overdue.count ? "danger" : undefined}
        href={href}
        caption={
          ageing.overdue.count ? (
            <span className="inline-flex items-center gap-1"><AlertTriangle size={14} strokeWidth={1.75} aria-hidden />{ageing.overdue.count} {ageing.overdue.count === 1 ? "invoice" : "invoices"} past due</span>
          ) : "No invoices past due"
        }
      />
    </>
  );
}

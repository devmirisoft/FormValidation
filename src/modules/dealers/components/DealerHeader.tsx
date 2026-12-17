import Link from "next/link";
import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import { Badge } from "@/src/components/ui/Badge";
import { buttonClass } from "@/src/components/ui/Button";
import { iconProps, pageTitle } from "@/src/components/ui/styles";
import type { DealerStatus, DealerType, StaffLevel } from "@/src/generated/prisma/enums";
import { STATUS_LABELS, TYPE_LABELS } from "../options";
import { DeactivateDealerButton, ReactivateDealerButton } from "./ActionButtons";

export function StatusBadge({ status }: { status: DealerStatus }) {
  return <Badge tone={status === "ACTIVE" ? "success" : "neutral"}>{STATUS_LABELS[status]}</Badge>;
}

export function DealerHeader({
  dealer,
  canEdit,
  actions,
}: {
  dealer: {
    id: string;
    name: string;
    dealerCode: string;
    type: DealerType;
    status: DealerStatus;
    assignedStaff: { name: string; staffLevel: StaffLevel | null };
  };
  canEdit: boolean;
  /** Extra header buttons shown before Edit, e.g. "New agreement". */
  actions?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className={`${pageTitle} break-words`}>{dealer.name}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-500">
          <span className="tabular-nums">{dealer.dealerCode}</span>
          <Badge dot={false}>{TYPE_LABELS[dealer.type]}</Badge>
          <StatusBadge status={dealer.status} />
          <span>
            Assigned to <span className="text-slate-700">{dealer.assignedStaff.name}</span>
            {dealer.assignedStaff.staffLevel && ` · ${dealer.assignedStaff.staffLevel}`}
          </span>
        </div>
      </div>
      {(canEdit || actions) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
          {canEdit && (
            <>
              <Link href={`/dealers/${dealer.id}/edit`} className={buttonClass("secondary")}>
                <Pencil {...iconProps} />
                Edit
              </Link>
              {dealer.status === "ACTIVE" ? (
                <DeactivateDealerButton dealerId={dealer.id} name={dealer.name} />
              ) : (
                <ReactivateDealerButton dealerId={dealer.id} />
              )}
            </>
          )}
        </div>
      )}
    </header>
  );
}

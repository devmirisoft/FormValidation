import Link from "next/link";
import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import { Badge } from "@/src/components/ui/Badge";
import { buttonClass } from "@/src/components/ui/Button";
import { iconProps, pageTitle } from "@/src/components/ui/styles";
import type { CustomerStatus, CustomerType, StaffLevel } from "@/src/generated/prisma/enums";
import { STATUS_LABELS, TYPE_LABELS } from "../options";
import { DeactivateCustomerButton, ReactivateCustomerButton } from "./ActionButtons";

export function StatusBadge({ status }: { status: CustomerStatus }) {
  return <Badge tone={status === "ACTIVE" ? "success" : "neutral"}>{STATUS_LABELS[status]}</Badge>;
}

export function CustomerHeader({
  customer,
  canEdit,
  actions,
}: {
  customer: {
    id: string;
    name: string;
    customerCode: string;
    type: CustomerType;
    status: CustomerStatus;
    assignedStaff: { name: string; staffLevel: StaffLevel | null };
  };
  canEdit: boolean;
  /** Extra header buttons shown before Edit, e.g. "New agreement". */
  actions?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className={`${pageTitle} break-words`}>{customer.name}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-500">
          <span className="tabular-nums">{customer.customerCode}</span>
          <Badge dot={false}>{TYPE_LABELS[customer.type]}</Badge>
          <StatusBadge status={customer.status} />
          <span>
            Assigned to <span className="text-slate-700">{customer.assignedStaff.name}</span>
            {customer.assignedStaff.staffLevel && ` · ${customer.assignedStaff.staffLevel}`}
          </span>
        </div>
      </div>
      {(canEdit || actions) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
          {canEdit && (
            <>
              <Link href={`/customers/${customer.id}/edit`} className={buttonClass("secondary")}>
                <Pencil {...iconProps} />
                Edit
              </Link>
              {customer.status === "ACTIVE" ? (
                <DeactivateCustomerButton customerId={customer.id} name={customer.name} />
              ) : (
                <ReactivateCustomerButton customerId={customer.id} />
              )}
            </>
          )}
        </div>
      )}
    </header>
  );
}

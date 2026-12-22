"use client";

import { FilePlus, Scale, Undo2 } from "lucide-react";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { iconProps, input } from "@/src/components/ui/styles";
import { ReasonButton } from "@/src/modules/request-form/components/RequestActions";
import { todayIst } from "@/src/modules/reports/dates";
import { postAdjustment, recordTaxInvoice, reverseEntry } from "../ledger";
import { Field, FormDialog } from "./UploadForms";

const values = (fd: FormData) => Object.fromEntries([...fd].map(([k, v]) => [k, typeof v === "string" ? v : ""]));

/** A tax invoice raised in the accounting system: posts a debit due after the customer's credit days. */
export function RecordInvoiceDialog({ customerId, projects }: { customerId: string; projects: { id: string; number: string }[] }) {
  return (
    <FormDialog
      label="Record tax invoice"
      icon={<FilePlus {...iconProps} />}
      title="Record a tax invoice"
      description="Enter the invoice exactly as issued by the accounting system. It is debited to the ledger with its due date."
      confirmLabel="Post invoice"
      submit={(fd) => recordTaxInvoice(values(fd))}
      fields={(id, error) => (
        <>
          <input type="hidden" name="customerId" value={customerId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={id("reference")} name="reference" label="Invoice number" error={error("reference")} maxLength={60} autoComplete="off" />
            <Field id={id("date")} name="date" label="Invoice date" type="date" max={todayIst()} error={error("date")} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={id("amount")} name="amount" label="Invoice total (₹)" inputMode="decimal" error={error("amount")} />
            <FieldRow id={id("projectId")} label="Project" error={error("projectId")}>
              <select {...fieldProps(id("projectId"), error("projectId"))} name="projectId" defaultValue="" className={input}>
                <option value="">Not for one project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.number}</option>)}
              </select>
            </FieldRow>
          </div>
          <Field id={id("narration")} name="narration" label="Narration" required={false} error={error("narration")} maxLength={300} hint="Optional. Defaults to the project number." />
        </>
      )}
    />
  );
}

/** Admin only: an adjustment, credit note or the customer's one opening balance, always with a reason. */
export function AdjustmentDialog({ customerId, canOpen }: { customerId: string; canOpen: boolean }) {
  return (
    <FormDialog
      label="Post adjustment"
      icon={<Scale {...iconProps} />}
      title="Post an adjustment"
      description="Debit increases what the customer owes; credit reduces it. Credit notes are always credits. The reason is kept on the ledger."
      confirmLabel="Post entry"
      submit={(fd) => postAdjustment(values(fd))}
      fields={(id, error) => (
        <>
          <input type="hidden" name="customerId" value={customerId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldRow id={id("type")} label="Type" required error={error("type")}>
              <select {...fieldProps(id("type"), error("type"))} name="type" defaultValue="ADJUSTMENT" className={input}>
                <option value="ADJUSTMENT">Adjustment</option>
                <option value="CREDIT_NOTE">Credit note</option>
                {canOpen && <option value="OPENING_BALANCE">Opening balance</option>}
              </select>
            </FieldRow>
            <FieldRow id={id("side")} label="Side" required error={error("side")}>
              <select {...fieldProps(id("side"), error("side"))} name="side" defaultValue="DEBIT" className={input}>
                <option value="DEBIT">Debit (customer owes more)</option>
                <option value="CREDIT">Credit (customer owes less)</option>
              </select>
            </FieldRow>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={id("amount")} name="amount" label="Amount (₹)" inputMode="decimal" error={error("amount")} />
            <Field id={id("date")} name="date" label="Date" type="date" max={todayIst()} defaultValue={todayIst()} error={error("date")} />
          </div>
          <Field id={id("reference")} name="reference" label="Reference" required={false} error={error("reference")} maxLength={60} hint="Optional, e.g. the credit note number." />
          <FieldRow id={id("reason")} label="Reason" required error={error("reason")}>
            <textarea {...fieldProps(id("reason"), error("reason"))} name="reason" rows={3} className={`${input} h-auto py-2`} />
          </FieldRow>
        </>
      )}
    />
  );
}

export function ReverseEntryButton({ entryId, label }: { entryId: string; label: string }) {
  return (
    <ReasonButton
      label="Reverse"
      icon={<Undo2 {...iconProps} />}
      variant="ghost"
      title={`Reverse ${label}?`}
      description="An equal and opposite entry is posted today. The original stays on the ledger, marked reversed. Post a corrected entry afterwards if needed."
      fieldLabel="Reason"
      fieldKey="reason"
      confirmLabel="Post reversal"
      danger
      run={(reason) => reverseEntry({ entryId, reason })}
    />
  );
}

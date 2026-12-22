"use client";

import { useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { FileUp, Wallet } from "lucide-react";
import { Button, type ButtonVariant } from "@/src/components/ui/Button";
import { Dialog } from "@/src/components/ui/Dialog";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { iconProps, input } from "@/src/components/ui/styles";
import { useAction } from "@/src/modules/customers/components/ActionButtons";
import { todayIst } from "@/src/modules/reports/dates";
import { submitPayment } from "../payments";
import { submitPurchaseOrder } from "../purchase-order";
import { PAYMENT_MODES, PAYMENT_MODE_LABELS } from "../schema";

const ACCOUNT_HINT = "Choose 'Account payment' if it isn't for one project.";
const fileInput = `${input} h-auto py-1.5 file:mr-3 file:rounded-control file:border-0 file:bg-slate-100 file:px-3 file:py-1 file:text-sm file:font-medium file:text-slate-700`;

/** A button that opens a dialog holding a form; the form posts FormData (with its file) to `submit`. */
export function FormDialog({
  label,
  icon,
  variant = "secondary",
  title,
  description,
  confirmLabel,
  submit,
  fields,
}: {
  label: string;
  icon: ReactNode;
  variant?: ButtonVariant;
  title: string;
  description: string;
  confirmLabel: string;
  submit: (fd: FormData) => Promise<{ ok: true; message?: string } | { ok: false; error?: string; fieldErrors?: Record<string, string> }>;
  fields: (id: (name: string) => string, error: (name: string) => string | undefined) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const a = useAction();
  const formId = useId();
  const id = (name: string) => `${formId}-${name}`;
  const error = (name: string) => a.error?.fieldErrors?.[name];
  return (
    <>
      <Button variant={variant} icon={icon} onClick={() => { a.setError(null); setOpen(true); }}>{label}</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={description}
        actions={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" form={formId} variant="primary" pending={a.pending} icon={icon}>{confirmLabel}</Button>
          </>
        }
      >
        <form
          id={formId}
          ref={form}
          noValidate
          className="space-y-4 pb-1"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            a.run(() => submit(fd), () => { form.current?.reset(); setOpen(false); });
          }}
        >
          {fields(id, error)}
          {a.errorText && !Object.keys(a.error?.fieldErrors ?? {}).length && <InlineMessage tone="danger">{a.errorText}</InlineMessage>}
        </form>
      </Dialog>
      {a.toastEl}
    </>
  );
}

export function Field({ id, name, label, error, hint, required = true, ...rest }: {
  id: string; name: string; label: string; error?: string; hint?: string; required?: boolean;
} & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <FieldRow id={id} label={label} required={required} error={error} hint={hint}>
      <input {...rest} {...fieldProps(id, error, hint)} name={name} className={rest.type === "file" ? fileInput : `${input} ${rest.inputMode === "decimal" ? "tabular-nums" : ""}`} />
    </FieldRow>
  );
}

export function PurchaseOrderDialog({ projectId, total, staff }: { projectId: string; total: string; staff: boolean }) {
  const today = todayIst();
  return (
    <FormDialog
      label={staff ? "Record PO" : "Upload PO"}
      icon={<FileUp {...iconProps} />}
      variant={staff ? "secondary" : "primary"}
      title={staff ? "Record the customer's purchase order" : "Upload your purchase order"}
      description={`For the accepted quotation of ${total}. Omsons reviews it before work is scheduled.`}
      confirmLabel={staff ? "Record PO" : "Upload PO"}
      submit={submitPurchaseOrder}
      fields={(id, error) => (
        <>
          <input type="hidden" name="projectId" value={projectId} />
          <Field id={id("poNumber")} name="poNumber" label="PO number" error={error("poNumber")} maxLength={60} autoComplete="off" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={id("poDate")} name="poDate" label="PO date" type="date" max={today} error={error("poDate")} />
            <Field id={id("amount")} name="amount" label="PO amount (₹)" inputMode="decimal" placeholder="e.g. 118000" error={error("amount")} />
          </div>
          <Field id={id("file")} name="file" label="PO document" type="file" accept=".pdf,application/pdf" hint="PDF, up to 20 MB" error={error("file")} />
        </>
      )}
    />
  );
}

/** Customers: any of their projects, or none. Staff: fixed to the project they're on. */
export function PaymentDialog({ projectId, projects, staff }: { projectId?: string; projects?: { id: string; label: string }[]; staff: boolean }) {
  const today = todayIst();
  return (
    <FormDialog
      label={staff ? "Record payment" : "Submit payment"}
      icon={<Wallet {...iconProps} />}
      variant={staff ? "secondary" : "primary"}
      title={staff ? "Record a payment from the customer" : "Tell Omsons about a payment"}
      description={staff
        ? "It waits in the payment review queue; accepting it there credits the ledger."
        : "Omsons checks it against the bank account before crediting your ledger. You can't edit it afterwards; submit a new one to correct it."}
      confirmLabel={staff ? "Record payment" : "Submit payment"}
      submit={submitPayment}
      fields={(id, error) => (
        <>
          {projectId ? (
            <input type="hidden" name="projectId" value={projectId} />
          ) : (
            <FieldRow id={id("projectId")} label="Project" error={error("projectId")} hint={ACCOUNT_HINT}>
              <select {...fieldProps(id("projectId"), error("projectId"), ACCOUNT_HINT)} name="projectId" defaultValue="" className={input}>
                <option value="">Account payment</option>
                {projects?.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </FieldRow>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={id("amount")} name="amount" label="Amount paid (₹)" inputMode="decimal" placeholder="e.g. 59000" error={error("amount")} />
            <Field id={id("paidOn")} name="paidOn" label="Paid on" type="date" max={today} error={error("paidOn")} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldRow id={id("mode")} label="Mode" required error={error("mode")}>
              <select {...fieldProps(id("mode"), error("mode"))} name="mode" defaultValue="NEFT" className={input}>
                {PAYMENT_MODES.map((m) => <option key={m} value={m}>{PAYMENT_MODE_LABELS[m]}</option>)}
              </select>
            </FieldRow>
            <Field id={id("reference")} name="reference" label="UTR / cheque no." error={error("reference")} maxLength={60} autoComplete="off" />
          </div>
          <Field id={id("file")} name="file" label="Proof of payment" type="file" required={false} accept=".pdf,.jpg,.jpeg,.png" hint="Optional. PDF, JPG or PNG, up to 20 MB" error={error("file")} />
        </>
      )}
    />
  );
}

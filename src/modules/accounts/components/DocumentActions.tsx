"use client";

import { useState, type ReactNode } from "react";
import { Ban, Check, FilePen, FileText, MessageSquare, Send, X } from "lucide-react";
import { Button, type ButtonVariant } from "@/src/components/ui/Button";
import { Dialog } from "@/src/components/ui/Dialog";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { iconProps } from "@/src/components/ui/styles";
import { useAction } from "@/src/modules/customers/components/ActionButtons";
import { ReasonButton } from "@/src/modules/request-form/components/RequestActions";
import type { ActionResult } from "../access";
import { cancelProforma, issueProforma } from "../proforma";
import { reviewPurchaseOrder } from "../purchase-order";
import { cancelQuotation, decideQuotation, reviseQuotation, sendQuotation } from "../quotation";

/** A button that asks "are you sure?" in a dialog, then runs the action. */
export function ConfirmButton({
  label,
  icon,
  variant = "secondary",
  title,
  description,
  children,
  confirmLabel,
  run,
}: {
  label: string;
  icon: ReactNode;
  variant?: ButtonVariant;
  title: string;
  description: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  run: () => Promise<ActionResult | undefined>;
}) {
  const [open, setOpen] = useState(false);
  const a = useAction();
  // Actions that redirect resolve to undefined; that counts as success.
  const go = () => a.run(async () => (await run()) ?? { ok: true, message: "Done." }, () => setOpen(false));
  return (
    <>
      <Button variant={variant} icon={icon} onClick={() => setOpen(true)}>{label}</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={description}
        actions={
          <>
            <Button onClick={() => setOpen(false)}>Back</Button>
            <Button variant="primary" pending={a.pending} icon={icon} onClick={go}>{confirmLabel}</Button>
          </>
        }
      >
        {(children || a.errorText) && (
          <div className="space-y-3 pb-1">
            {children}
            {a.errorText && <InlineMessage tone="danger">{a.errorText}</InlineMessage>}
          </div>
        )}
      </Dialog>
      {a.toastEl}
    </>
  );
}

export function SendQuotationButton({ quotationId, label, warning }: { quotationId: string; label: string; warning: string | null }) {
  return (
    <ConfirmButton
      label="Send to customer"
      variant="primary"
      icon={<Send {...iconProps} />}
      title={`Send quotation ${label}?`}
      description="The customer is notified and can accept, reject or ask for a revision. A sent quotation can't be edited; you can revise it into a new version."
      confirmLabel="Send quotation"
      run={() => sendQuotation({ quotationId })}
    >
      {warning && <InlineMessage tone="warning">{warning} You can still send it.</InlineMessage>}
    </ConfirmButton>
  );
}

export function ReviseQuotationButton({ quotationId, label, nextVersion }: { quotationId: string; label: string; nextVersion: number }) {
  return (
    <ConfirmButton
      label="Revise"
      icon={<FilePen {...iconProps} />}
      title={`Revise ${label}?`}
      description={`A draft v${nextVersion} opens with the same lines for you to change. ${label} is marked superseded and stays viewable.`}
      confirmLabel={`Create v${nextVersion}`}
      run={() => reviseQuotation({ quotationId })}
    />
  );
}

export function CancelQuotationButton({ quotationId, label }: { quotationId: string; label: string }) {
  return (
    <ReasonButton
      label="Cancel quotation"
      icon={<Ban {...iconProps} />}
      variant="destructive"
      title={`Cancel ${label}?`}
      description="Nothing is deleted: the quotation stays viewable, marked cancelled. If it was sent, the customer is told."
      fieldLabel="Reason"
      fieldKey="reason"
      confirmLabel="Cancel quotation"
      danger
      run={(reason) => cancelQuotation({ quotationId, reason })}
    />
  );
}

/** The customer's three answers. Accept is blocked once the validity date has passed. */
export function QuotationDecision({ quotationId, label, total, expired }: { quotationId: string; label: string; total: string; expired: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ReasonButton
        label="Reject"
        icon={<X {...iconProps} />}
        variant="destructive"
        title={`Reject ${label}?`}
        description="Omsons sees your reason. To get changes instead, use Request revision."
        fieldLabel="Reason"
        fieldKey="comment"
        confirmLabel="Reject quotation"
        danger
        run={(comment) => decideQuotation({ quotationId, decision: "REJECT", comment })}
      />
      <ReasonButton
        label="Request revision"
        icon={<MessageSquare {...iconProps} />}
        title={`Ask for changes to ${label}?`}
        description="Omsons will send you a new version of the quotation."
        fieldLabel="What should change"
        fieldKey="comment"
        confirmLabel="Request revision"
        run={(comment) => decideQuotation({ quotationId, decision: "REVISION", comment })}
      />
      {!expired && (
        <ConfirmButton
          label="Accept quotation"
          variant="primary"
          icon={<Check {...iconProps} />}
          title={`Accept ${label}?`}
          description={`You agree to the lines, total of ${total} and the terms. A proforma invoice is issued straight away; you then upload your purchase order.`}
          confirmLabel="Accept quotation"
          run={() => decideQuotation({ quotationId, decision: "ACCEPT" })}
        />
      )}
    </div>
  );
}

export function IssueProformaButton({ quotationId }: { quotationId: string }) {
  return (
    <ConfirmButton
      label="Issue proforma"
      icon={<FileText {...iconProps} />}
      title="Issue a new proforma invoice?"
      description="It takes the next PI number and the accepted quotation's lines and totals. The customer is notified."
      confirmLabel="Issue proforma"
      run={() => issueProforma({ quotationId })}
    />
  );
}

export function CancelProformaButton({ proformaId, number }: { proformaId: string; number: string }) {
  return (
    <ReasonButton
      label="Cancel"
      icon={<Ban {...iconProps} />}
      variant="destructive"
      title={`Cancel proforma ${number}?`}
      description="It stays viewable, marked cancelled. You can issue a new one from the accepted quotation."
      fieldLabel="Reason"
      fieldKey="reason"
      confirmLabel="Cancel proforma"
      danger
      run={(reason) => cancelProforma({ proformaId, reason })}
    />
  );
}

/** Accept (warns when the PO is below the accepted quotation) or reject with a reason the customer sees. */
export function ReviewPurchaseOrder({ id, poNumber, shortfall }: { id: string; poNumber: string; shortfall: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ReasonButton
        label="Reject"
        icon={<X {...iconProps} />}
        variant="destructive"
        title={`Reject PO ${poNumber}?`}
        description="The customer sees your reason and can upload a corrected purchase order."
        fieldLabel="Reason"
        fieldKey="note"
        confirmLabel="Reject PO"
        danger
        run={(note) => reviewPurchaseOrder({ id, decision: "REJECT", note })}
      />
      <ConfirmButton
        label="Accept"
        icon={<Check {...iconProps} />}
        title={`Accept PO ${poNumber}?`}
        description="The project moves to PO received and the customer is notified."
        confirmLabel="Accept PO"
        run={() => reviewPurchaseOrder({ id, decision: "ACCEPT" })}
      >
        {shortfall && <InlineMessage tone="warning">This PO is {shortfall} below the accepted quotation total. Check it before accepting.</InlineMessage>}
      </ConfirmButton>
    </div>
  );
}

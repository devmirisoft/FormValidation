"use client";

import { useId, useState, type ReactNode } from "react";

import { Ban, Check, FilePen, LoaderCircle, Mail, Printer, X } from "lucide-react";
import { Button, type ButtonVariant } from "@/src/components/ui/Button";
import { Dialog } from "@/src/components/ui/Dialog";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { iconProps, input } from "@/src/components/ui/styles";
import { dangerButton, useAction } from "@/src/modules/customers/components/ActionButtons";
import { approveRevision, cancelRequest, rejectRevision, resendSignatureLink, startRevision, type ActionResult } from "../actions";

/** Button that opens a dialog asking for a reason, then runs the action. */
export function ReasonButton({
  label,
  icon,
  variant = "secondary",
  triggerClass,
  title,
  description,
  fieldLabel,
  fieldKey,
  confirmLabel,
  danger,
  run,
}: {
  label: string;
  icon: ReactNode;
  variant?: ButtonVariant;
  /** Replaces the button styling, e.g. `menuItem` inside a RowMenu. */
  triggerClass?: string;
  title: string;
  description: string;
  fieldLabel: string;
  fieldKey: string;
  confirmLabel: string;
  danger?: boolean;
  run: (text: string) => Promise<ActionResult | undefined>;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const a = useAction();
  const fieldError = a.error?.fieldErrors?.[fieldKey];
  const id = useId();
  // Actions that redirect resolve to undefined; that counts as success.
  const go = () => a.run(async () => (await run(text)) ?? { ok: true, message: "Done." }, () => setOpen(false));
  return (
    <>
      {triggerClass ? (
        <button type="button" className={triggerClass} onClick={() => setOpen(true)}>{icon} {label}</button>
      ) : (
        <Button variant={variant} icon={icon} onClick={() => setOpen(true)}>{label}</Button>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={description}
        actions={
          <>
            <Button onClick={() => setOpen(false)}>Back</Button>
            {danger ? (
              <button type="button" className={dangerButton} disabled={a.pending} onClick={go}>
                {a.pending ? <LoaderCircle {...iconProps} className="animate-spin" /> : icon}
                {confirmLabel}
              </button>
            ) : (
              <Button variant="primary" pending={a.pending} icon={icon} onClick={go}>{confirmLabel}</Button>
            )}
          </>
        }
      >
        <FieldRow id={id} label={fieldLabel} required error={fieldError}>
          <textarea {...fieldProps(id, fieldError)} rows={3} value={text} onChange={(e) => setText(e.target.value)} className={`${input} h-auto py-2`} />
        </FieldRow>
        {a.errorText && !fieldError && (
          <div className="mt-3"><InlineMessage tone="danger">{a.errorText}</InlineMessage></div>
        )}
      </Dialog>
      {a.toastEl}
    </>
  );
}

export function ReviseButton({ projectId, nextRevision, triggerClass }: { projectId: string; nextRevision: string; triggerClass?: string }) {
  return (
    <ReasonButton
      label="Revise"
      triggerClass={triggerClass}
      icon={<FilePen {...iconProps} />}
      title={`Start revision ${nextRevision}?`}
      description="You'll get a copy of the current form to edit. Omsons approves the revision before it goes for signature; the current revision stays in effect until then."
      fieldLabel="Reason for the revision"
      fieldKey="reason"
      confirmLabel="Start revision"
      run={(reason) => startRevision({ projectId, reason })}
    />
  );
}

export function CancelRequestButton({ projectId, number, triggerClass }: { projectId: string; number: string; triggerClass?: string }) {
  return (
    <ReasonButton
      label="Cancel request"
      icon={<Ban {...iconProps} />}
      variant="destructive"
      triggerClass={triggerClass}
      title={`Cancel ${number}?`}
      description="The request and its project stop here. Nothing is deleted: every revision stays viewable. Signing links stop working."
      fieldLabel="Reason"
      fieldKey="reason"
      confirmLabel="Cancel request"
      danger
      run={(reason) => cancelRequest({ projectId, reason })}
    />
  );
}

export function RevisionDecision({ projectId, revisionId, revision, first }: {
  projectId: string;
  revisionId: string;
  revision: string;
  /** No revision is in effect yet, so rejecting reopens the form as a draft. */
  first: boolean;
}) {
  const a = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ReasonButton
        label="Reject"
        icon={<X {...iconProps} />}
        variant="destructive"
        title={`Reject revision ${revision}?`}
        description={first ? "The form reopens as a draft to correct and submit again. The requester sees your note." : "The current revision stays in effect. The requester sees your note."}
        fieldLabel="Note to the requester"
        fieldKey="note"
        confirmLabel="Reject revision"
        danger
        run={(note) => rejectRevision({ projectId, revisionId, note })}
      />
      <Button variant="primary" pending={a.pending} icon={<Check {...iconProps} />} onClick={() => a.run(() => approveRevision({ projectId, revisionId }))}>
        Approve {revision}
      </Button>
      {a.errorText && <InlineMessage tone="danger">{a.errorText}</InlineMessage>}
      {a.toastEl}
    </div>
  );
}

export function ResendLinkButton({ signatoryId, name }: { signatoryId: string; name: string }) {
  const a = useAction();
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        variant="ghost"
        className="-ml-2 h-8 px-2"
        pending={a.pending}
        icon={<Mail {...iconProps} />}
        aria-label={`Resend signing link to ${name}`}
        onClick={() => a.run(() => resendSignatureLink({ signatoryId }))}
      >
        Resend link
      </Button>
      {a.errorText && <InlineMessage tone="danger" size="xs">{a.errorText}</InlineMessage>}
      {a.toastEl}
    </span>
  );
}

export function PrintButton() {
  return (
    <Button variant="primary" icon={<Printer {...iconProps} />} onClick={() => window.print()}>
      Print
    </Button>
  );
}



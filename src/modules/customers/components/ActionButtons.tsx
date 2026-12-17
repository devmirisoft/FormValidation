"use client";

import { useState, useTransition } from "react";
import { Check, KeyRound, LoaderCircle, MailPlus, Power, RotateCcw, UserX, X } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Dialog } from "@/src/components/ui/Dialog";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { Toast } from "@/src/components/ui/Toast";
import { focusRing, iconProps, input } from "@/src/components/ui/styles";
import type { UserStatus } from "@/src/generated/prisma/enums";
import {
  approveChange,
  deactivateCustomer,
  grantPortalAccess,
  reactivateCustomer,
  rejectChange,
  revokePortalAccess,
  type ActionResult,
} from "../actions";

/** Solid red is allowed only inside confirm dialogs (ui_design.md §5). */
export const dangerButton = `inline-flex h-9 items-center justify-center gap-2 rounded-control bg-danger px-3.5 text-sm font-medium whitespace-nowrap text-white transition-colors duration-150 ease-out hover:bg-danger/90 disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;

const firstError = (r: Extract<ActionResult, { ok: false }>) =>
  r.error ?? Object.values(r.fieldErrors ?? {})[0] ?? "Something went wrong. Try again.";

/** Runs a server action; remembers the success toast and the error. */
export function useAction() {
  const [pending, start] = useTransition();
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [error, setError] = useState<Extract<ActionResult, { ok: false }> | null>(null);
  const run = (fn: () => Promise<ActionResult>, onOk?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        setError(null);
        setToast({ id: Date.now(), text: r.message ?? "Saved." });
        onOk?.();
      } else setError(r);
    });
  const toastEl = toast && <Toast key={toast.id} message={toast.text} />;
  return { pending, run, error, setError, toastEl, errorText: error ? firstError(error) : null };
}

export function DeactivateCustomerButton({ customerId, name }: { customerId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const a = useAction();
  const reasonError = a.error?.fieldErrors?.reason;
  return (
    <>
      <Button variant="destructive" icon={<Power {...iconProps} />} onClick={() => setOpen(true)}>
        Deactivate
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Deactivate ${name}?`}
        description="The record stays for history but can't be used for new work. Every portal login for this customer stops working."
        actions={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <button
              type="button"
              className={dangerButton}
              disabled={a.pending}
              onClick={() => a.run(() => deactivateCustomer({ id: customerId, reason }), () => setOpen(false))}
            >
              {a.pending ? <LoaderCircle {...iconProps} className="animate-spin" /> : <Power {...iconProps} />}
              Deactivate customer
            </button>
          </>
        }
      >
        <FieldRow id="deactivate-reason" label="Reason" required error={reasonError}>
          <textarea
            {...fieldProps("deactivate-reason", reasonError)}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={`${input} h-auto py-2`}
          />
        </FieldRow>
        {a.errorText && !reasonError && <div className="mt-3"><InlineMessage tone="danger">{a.errorText}</InlineMessage></div>}
      </Dialog>
      {a.toastEl}
    </>
  );
}

export function ReactivateCustomerButton({ customerId }: { customerId: string }) {
  const a = useAction();
  return (
    <>
      <Button pending={a.pending} icon={<RotateCcw {...iconProps} />} onClick={() => a.run(() => reactivateCustomer(customerId))}>
        Reactivate
      </Button>
      {a.errorText && <InlineMessage tone="danger">{a.errorText}</InlineMessage>}
      {a.toastEl}
    </>
  );
}

/** Give / resend / revoke a contact's portal login. Status comes from the linked user. */
export function PortalAccessButtons({
  contactId,
  name,
  email,
  status,
  disabledReason,
}: {
  contactId: string;
  name: string;
  email: string;
  status: UserStatus | null;
  /** Why access can't be given right now (inactive customer or contact). */
  disabledReason?: string;
}) {
  const [confirm, setConfirm] = useState<"grant" | "revoke" | null>(null);
  const a = useAction();
  const live = status === "ACTIVE" || status === "INVITED";
  const close = () => setConfirm(null);

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {!live && !disabledReason && (
        <Button className="h-8" aria-label={`Give ${name} portal access`} icon={<KeyRound {...iconProps} />} onClick={() => setConfirm("grant")}>
          Give access
        </Button>
      )}
      {status === "INVITED" && (
        <Button className="h-8" pending={a.pending && confirm === null} aria-label={`Resend portal invite to ${name}`} icon={<MailPlus {...iconProps} />} onClick={() => a.run(() => grantPortalAccess(contactId))}>
          Resend invite
        </Button>
      )}
      {live && (
        <Button variant="destructive" className="h-8" aria-label={`Revoke ${name}'s portal access`} icon={<UserX {...iconProps} />} onClick={() => setConfirm("revoke")}>
          Revoke
        </Button>
      )}
      {a.errorText && <InlineMessage tone="danger" size="xs">{a.errorText}</InlineMessage>}

      <Dialog
        open={confirm === "grant"}
        onClose={close}
        title={`Give ${name} portal access?`}
        description={<>We&apos;ll email an invite to <span className="font-medium text-slate-900">{email}</span>. They choose their own password from the link, which expires in 72 hours.</>}
        actions={
          <>
            <Button onClick={close}>Cancel</Button>
            <Button variant="primary" pending={a.pending} icon={<MailPlus {...iconProps} />} onClick={() => a.run(() => grantPortalAccess(contactId), close)}>
              Send invite
            </Button>
          </>
        }
      />
      <Dialog
        open={confirm === "revoke"}
        onClose={close}
        title={`Revoke ${name}'s portal access?`}
        description="They'll be signed out within a minute and can't sign in again until you give access again."
        actions={
          <>
            <Button onClick={close}>Cancel</Button>
            <button type="button" className={dangerButton} disabled={a.pending} onClick={() => a.run(() => revokePortalAccess(contactId), close)}>
              {a.pending ? <LoaderCircle {...iconProps} className="animate-spin" /> : <UserX {...iconProps} />}
              Revoke access
            </button>
          </>
        }
      />
      {a.toastEl}
    </div>
  );
}

export function ReviewButtons({ changeId, customerName }: { changeId: string; customerName: string }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const approve = useAction();
  const reject = useAction();
  const noteError = reject.error?.fieldErrors?.note;
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button className="h-8" pending={approve.pending} icon={<Check {...iconProps} />} onClick={() => approve.run(() => approveChange(changeId))}>
        Approve change
      </Button>
      <Button variant="destructive" className="h-8" icon={<X {...iconProps} />} onClick={() => setRejecting(true)}>
        Reject
      </Button>
      {approve.errorText && <InlineMessage tone="danger" size="xs">{approve.errorText}</InlineMessage>}
      <Dialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        title="Reject this change?"
        description={`${customerName} will see your note. Nothing on their record changes.`}
        actions={
          <>
            <Button onClick={() => setRejecting(false)}>Cancel</Button>
            <button
              type="button"
              className={dangerButton}
              disabled={reject.pending}
              onClick={() => reject.run(() => rejectChange({ id: changeId, note }), () => setRejecting(false))}
            >
              {reject.pending ? <LoaderCircle {...iconProps} className="animate-spin" /> : <X {...iconProps} />}
              Reject change
            </button>
          </>
        }
      >
        <FieldRow id={`reject-note-${changeId}`} label="Note to the customer" required error={noteError}>
          <textarea
            {...fieldProps(`reject-note-${changeId}`, noteError)}
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={`${input} h-auto py-2`}
          />
        </FieldRow>
        {reject.errorText && !noteError && <div className="mt-3"><InlineMessage tone="danger">{reject.errorText}</InlineMessage></div>}
      </Dialog>
      {approve.toastEl}
      {reject.toastEl}
    </div>
  );
}

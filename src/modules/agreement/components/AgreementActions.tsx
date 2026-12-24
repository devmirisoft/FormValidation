"use client";

import { useRef, useState, type ReactNode } from "react";
import { Check, CopyPlus, LoaderCircle, MessageSquarePlus, PenLine, Printer, X } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Dialog } from "@/src/components/ui/Dialog";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { SignaturePad, type SignaturePadHandle } from "@/src/components/ui/SignaturePad";
import { focusRing, iconProps, input } from "@/src/components/ui/styles";
import { dangerButton, useAction } from "@/src/modules/customers/components/ActionButtons";
import {
  approveChangeRequest,
  createNewVersion,
  rejectChangeRequest,
  requestAgreementChange,
  signAgreement,
} from "../actions";

const textarea = input.replace("h-9", "min-h-24 py-2");

/** "Sign here" inside the signer's empty block, on their turn. Opens the sign dialog. */
export function SignButton({ agreementId, signatoryId, title, signerName }: { agreementId: string; signatoryId: string; title: string; signerName: string }) {
  const [open, setOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [padError, setPadError] = useState<string | null>(null);
  const pad = useRef<SignaturePadHandle>(null);
  const a = useAction();
  const close = () => {
    setOpen(false);
    setPadError(null);
    a.setError(null);
  };
  const confirm = async () => {
    if (!agreed) return setPadError("Tick the box to confirm you have read and agree to this agreement.");
    setPreparing(true);
    const sig = await pad.current?.export().finally(() => setPreparing(false));
    if (!sig || !pad.current) return;
    if (!sig.ok) return setPadError(sig.error);
    setPadError(null);
    a.run(() => signAgreement({ agreementId, signatoryId, method: sig.method, image: sig.png, agreed: true }), close);
  };
  const error = padError ?? a.errorText;
  return (
    <>
      <Button variant="primary" icon={<PenLine {...iconProps} />} onClick={() => setOpen(true)}>
        Sign here
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={`Sign ${title}`}
        description={`You're signing as ${signerName}. Your signature, the time, your IP address and browser are recorded.`}
        actions={
          <>
            <Button onClick={close}>Cancel</Button>
            <Button variant="primary" pending={preparing || a.pending} icon={<Check {...iconProps} />} onClick={confirm}>
              Confirm signature
            </Button>
          </>
        }
      >
        {/* Mounted only while open, so the canvas sizes itself to the visible dialog. */}
        {open && (
          <div className="space-y-4 pb-1">
            <SignaturePad ref={pad} defaultName={signerName} />
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className={`mt-0.5 h-4 w-4 rounded border-slate-300 accent-brand-600 ${focusRing}`}
              />
              I have read and agree to this agreement
            </label>
            {error && <InlineMessage tone="danger">{error}</InlineMessage>}
          </div>
        )}
      </Dialog>
      {a.toastEl}
    </>
  );
}

/** A dialog with one required reason field and a solid red confirm, for reject. */
function ReasonDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  icon,
  run,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  confirmLabel: string;
  icon: ReactNode;
  run: (reason: string) => ReturnType<typeof rejectChangeRequest>;
}) {
  const [reason, setReason] = useState("");
  const a = useAction();
  const err = a.error?.fieldErrors?.reason;
  return (
    <>
      <Dialog
        open={open}
        onClose={() => {
          a.setError(null);
          onClose();
        }}
        title={title}
        description={description}
        actions={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <button type="button" className={dangerButton} disabled={a.pending} onClick={() => a.run(() => run(reason), onClose)}>
              {a.pending ? <LoaderCircle {...iconProps} className="animate-spin" /> : icon}
              {confirmLabel}
            </button>
          </>
        }
      >
        <FieldRow id="reason" label="Reason" required error={err}>
          <textarea {...fieldProps("reason", err)} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} className={textarea} />
        </FieldRow>
        {a.error && !err && (
          <div className="mt-3">
            <InlineMessage tone="danger">{a.errorText}</InlineMessage>
          </div>
        )}
      </Dialog>
      {a.toastEl}
    </>
  );
}

/** `replaces`: the agreement is still waiting for signatures, so confirm first; signatures already given don't carry over. */
export function NewVersionButton({ id, replaces = false }: { id: string; replaces?: boolean }) {
  const [open, setOpen] = useState(false);
  const a = useAction();
  const create = () => a.run(() => createNewVersion(id));
  const close = () => {
    setOpen(false);
    a.setError(null);
  };
  return (
    <>
      <Button pending={!replaces && a.pending} icon={<CopyPlus {...iconProps} />} onClick={replaces ? () => setOpen(true) : create}>
        New version
      </Button>
      {!replaces && a.error && <InlineMessage tone="danger">{a.errorText}</InlineMessage>}
      <Dialog
        open={open}
        onClose={close}
        title="Replace this version?"
        description="This version can no longer be signed, and everyone signs the new one. You can edit the new version before you send it."
        actions={
          <>
            <Button onClick={close}>Cancel</Button>
            <Button variant="primary" pending={a.pending} icon={<CopyPlus {...iconProps} />} onClick={create}>
              Create new version
            </Button>
          </>
        }
      >
        {a.error && <InlineMessage tone="danger">{a.errorText}</InlineMessage>}
      </Dialog>
    </>
  );
}

/** CUSTOMER, before they sign: ask Omsons to change the text. */
export function RequestChangesButton({ agreementId }: { agreementId: string }) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [quoted, setQuoted] = useState("");
  const a = useAction();
  const errors = a.error?.fieldErrors ?? {};
  const close = () => {
    setOpen(false);
    a.setError(null);
  };
  return (
    <>
      <Button icon={<MessageSquarePlus {...iconProps} />} onClick={() => setOpen(true)}>
        Request changes
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title="Request changes"
        description="Omsons reviews your request. If it's approved, you'll get a new version to sign."
        actions={
          <>
            <Button onClick={close}>Cancel</Button>
            <Button
              variant="primary"
              pending={a.pending}
              icon={<MessageSquarePlus {...iconProps} />}
              onClick={() =>
                a.run(() => requestAgreementChange({ agreementId, comment, quotedText: quoted }), () => {
                  close();
                  setComment("");
                  setQuoted("");
                })
              }
            >
              Send request
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FieldRow id="cr-quoted" label="Text you want changed" hint="Optional. Paste the sentence or clause." error={errors.quotedText}>
            <textarea
              {...fieldProps("cr-quoted", errors.quotedText, "Optional. Paste the sentence or clause.")}
              rows={3}
              value={quoted}
              onChange={(e) => setQuoted(e.target.value)}
              maxLength={2000}
              className={textarea}
            />
          </FieldRow>
          <FieldRow id="cr-comment" label="What should change" required error={errors.comment}>
            <textarea {...fieldProps("cr-comment", errors.comment)} rows={4} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={5000} className={textarea} />
          </FieldRow>
          {a.error && !errors.comment && !errors.quotedText && <InlineMessage tone="danger">{a.errorText}</InlineMessage>}
        </div>
      </Dialog>
      {a.toastEl}
    </>
  );
}

/** ADMIN: approve (new draft version) or reject (note required) a pending change request. */
export function ReviewButtons({ id }: { id: string }) {
  const [rejecting, setRejecting] = useState(false);
  const a = useAction();
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button variant="destructive" icon={<X {...iconProps} />} disabled={a.pending} onClick={() => setRejecting(true)}>
        Reject
      </Button>
      <Button pending={a.pending} icon={<Check {...iconProps} />} onClick={() => a.run(() => approveChangeRequest(id))}>
        Approve change
      </Button>
      {a.error && <InlineMessage tone="danger">{a.errorText}</InlineMessage>}
      <ReasonDialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        title="Reject this change request?"
        description="The customer sees your note and can still sign the current version."
        confirmLabel="Reject request"
        icon={<X {...iconProps} />}
        run={(reason) => rejectChangeRequest({ id, reason })}
      />
    </div>
  );
}

export function PrintButton() {
  return (
    <Button variant="primary" icon={<Printer {...iconProps} />} onClick={() => window.print()}>
      Print or save as PDF
    </Button>
  );
}

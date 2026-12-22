"use client";

import { useState } from "react";
import { PencilLine, Send } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Dialog } from "@/src/components/ui/Dialog";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { PhoneInput } from "@/src/components/ui/PhoneInput";
import { iconProps, input } from "@/src/components/ui/styles";
import { requestChange } from "../actions";
import { useAction } from "./ActionButtons";

export type ChangeField = {
  name: string;
  label: string;
  value: string;
  options?: readonly { value: string; label: string }[];
  hint?: string;
  /** Only shown while this other field has this value (e.g. "Designation (other)"). */
  showWhen?: { field: string; equals: string };
  /** A 10-digit mobile number after this fixed country code, e.g. "+91". */
  phonePrefix?: string;
};

/**
 * CUSTOMER role: proposes edits to their own record. Sends only changed fields; Omsons approves
 * before anything is applied (modules/customers/actions.ts requestChange).
 */
export function ChangeRequestDialog({
  entity,
  entityId,
  title,
  fields,
  buttonLabel = "Request a change",
}: {
  entity: "Customer" | "CustomerContact";
  entityId: string;
  title: string;
  fields: ChangeField[];
  buttonLabel?: string;
}) {
  const initial = Object.fromEntries(fields.map((f) => [f.name, f.value]));
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initial);
  const a = useAction();
  const errors = a.error?.fieldErrors ?? {};
  const changed = Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== initial[k]));

  const close = () => {
    setOpen(false);
    setValues(initial);
    a.setError(null);
  };

  return (
    <>
      <Button icon={<PencilLine {...iconProps} />} onClick={() => setOpen(true)}>
        {buttonLabel}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={title}
        description="Omsons reviews every change before it's applied. You'll be notified of the decision."
        actions={
          <>
            <Button onClick={close}>Cancel</Button>
            <Button
              variant="primary"
              pending={a.pending}
              disabled={Object.keys(changed).length === 0}
              icon={<Send {...iconProps} />}
              onClick={() => a.run(() => requestChange({ entity, entityId, values: changed }), close)}
            >
              Send request
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {fields.map((f) => {
            if (f.showWhen && values[f.showWhen.field] !== f.showWhen.equals) return null;
            const id = `change-${entityId}-${f.name}`;
            const props = {
              ...fieldProps(id, errors[f.name], f.hint),
              value: values[f.name] ?? "",
              onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [f.name]: e.target.value })),
              className: input,
            };
            return (
              <FieldRow key={f.name} id={id} label={f.label} hint={f.hint} error={errors[f.name]}>
                {f.phonePrefix ? (
                  <PhoneInput
                    {...fieldProps(id, errors[f.name], f.hint)}
                    prefix={f.phonePrefix}
                    value={values[f.name] ?? ""}
                    onChange={(value) => setValues((v) => ({ ...v, [f.name]: value }))}
                  />
                ) : f.options ? (
                  <select {...props}>
                    <option value="">Choose…</option>
                    {f.options.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                ) : (
                  <input {...props} autoComplete="off" />
                )}
              </FieldRow>
            );
          })}
          {a.error && !Object.keys(errors).some((k) => fields.some((f) => f.name === k)) && (
            <InlineMessage tone="danger">{a.errorText}</InlineMessage>
          )}
        </div>
      </Dialog>
      {a.toastEl}
    </>
  );
}

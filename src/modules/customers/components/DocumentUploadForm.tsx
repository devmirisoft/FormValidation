"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { iconProps, input } from "@/src/components/ui/styles";
import { uploadDocument } from "../actions";
import { DOCUMENT_TYPES, DOCUMENT_TYPE_LABELS } from "../options";
import { MAX_DOCUMENT_BYTES } from "../schema";
import { useAction } from "./ActionButtons";

export function DocumentUploadForm({ customerId }: { customerId: string }) {
  const form = useRef<HTMLFormElement>(null);
  const a = useAction();
  const [tooBig, setTooBig] = useState(false);
  const e = a.error?.fieldErrors ?? {};
  const fileError = tooBig ? "Files can be up to 20 MB. Compress it or split it and try again." : e.file;
  const known = ["type", "title", "signedOn", "validUntil", "file"];

  return (
    <form
      ref={form}
      noValidate
      onSubmit={(ev) => {
        ev.preventDefault();
        if (tooBig) return;
        const data = new FormData(ev.currentTarget);
        a.run(() => uploadDocument(data), () => form.current?.reset());
      }}
      className="space-y-4"
    >
      <input type="hidden" name="customerId" value={customerId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldRow id="doc-type" label="Type" required error={e.type}>
          <select {...fieldProps("doc-type", e.type)} name="type" defaultValue="NDA" className={input}>
            {DOCUMENT_TYPES.map((t) => (
              <option key={t} value={t}>{DOCUMENT_TYPE_LABELS[t]}</option>
            ))}
          </select>
        </FieldRow>
        <FieldRow id="doc-title" label="Title" required error={e.title}>
          <input {...fieldProps("doc-title", e.title)} name="title" autoComplete="off" className={input} />
        </FieldRow>
        <FieldRow id="doc-signedOn" label="Signed on" error={e.signedOn}>
          <input {...fieldProps("doc-signedOn", e.signedOn)} name="signedOn" type="date" className={`${input} tabular-nums`} />
        </FieldRow>
        <FieldRow id="doc-validUntil" label="Valid until" error={e.validUntil}>
          <input {...fieldProps("doc-validUntil", e.validUntil)} name="validUntil" type="date" className={`${input} tabular-nums`} />
        </FieldRow>
        <FieldRow id="doc-file" label="File" required hint="PDF, JPG or PNG, up to 20 MB" error={fileError} className="sm:col-span-2">
          <input
            {...fieldProps("doc-file", fileError, "PDF, JPG or PNG, up to 20 MB")}
            name="file"
            type="file"
            accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
            onChange={(ev) => setTooBig((ev.target.files?.[0]?.size ?? 0) > MAX_DOCUMENT_BYTES)}
            className="block w-full text-sm text-slate-700 file:mr-3 file:h-9 file:rounded-control file:border file:border-slate-300 file:bg-white file:px-3.5 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
          />
        </FieldRow>
      </div>
      {a.error && !Object.keys(e).some((k) => known.includes(k)) && <InlineMessage tone="danger">{a.errorText}</InlineMessage>}
      <div className="flex justify-end">
        <Button type="submit" pending={a.pending} icon={<Upload {...iconProps} />}>
          Upload document
        </Button>
      </div>
      {a.toastEl}
    </form>
  );
}

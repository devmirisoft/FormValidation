"use client";

import { useRef, useState, useTransition } from "react";
import { FileText, Paperclip, X } from "lucide-react";
import { Button } from "./Button";
import { InlineMessage } from "./InlineMessage";
import { iconProps } from "./styles";

export type UploadedRef = { id: string; name: string; size: number };

const formatSize = (n: number) => (n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * One attachment: pick a file, upload it through `upload` (the server re-checks type and size), show it with
 * Remove. The size/type check here is only for quick feedback.
 */
export function FileUpload({
  id,
  label,
  hideLabel = false,
  file,
  accept,
  typeLabel,
  maxBytes,
  error,
  upload,
  onChange,
}: {
  id: string;
  label: string;
  /** Where a column header already names the field; screen readers still get the label. */
  hideLabel?: boolean;
  file: UploadedRef | null;
  /** <input accept>, e.g. ".pdf". */
  accept: string;
  /** "PDF", "PDF, DOC or DOCX". */
  typeLabel: string;
  maxBytes: number;
  error?: string;
  upload: (file: File) => Promise<{ ok: true; file: UploadedRef } | { ok: false; error?: string }>;
  onChange: (file: UploadedRef | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [ownError, setOwnError] = useState<string | null>(null);
  const shown = ownError ?? error;
  const extensions = accept.split(",").filter((a) => a.startsWith("."));

  const pick = (f: File | undefined) => {
    if (ref.current) ref.current.value = "";
    if (!f) return;
    setOwnError(null);
    if (f.size > maxBytes) return setOwnError(`Files can be up to ${Math.round(maxBytes / (1024 * 1024))} MB. Compress it or split it and try again.`);
    if (extensions.length && !extensions.some((x) => f.name.toLowerCase().endsWith(x))) return setOwnError(`Upload a ${typeLabel} file.`);
    start(async () => {
      try {
        const res = await upload(f);
        if (res.ok) onChange(res.file);
        else setOwnError(res.error ?? "The upload failed. Try again.");
      } catch {
        setOwnError("The upload failed. Check your connection and try again.");
      }
    });
  };

  return (
    <div>
      <p className={hideLabel ? "sr-only" : "mb-1.5 block text-sm font-medium text-slate-700"}>{label}</p>
      <input
        ref={ref}
        id={id}
        type="file"
        accept={accept}
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={(e) => pick(e.target.files?.[0])}
      />
      {file && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-control border border-slate-200 bg-white px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <FileText {...iconProps} className="shrink-0 text-slate-500" />
            <span title={file.name} className="truncate text-sm text-slate-900">{file.name}</span>
            <span className="shrink-0 text-xs tabular-nums text-slate-600">{formatSize(file.size)}</span>
          </div>
          <Button variant="ghost" className="px-2" disabled={pending} onClick={() => { setOwnError(null); onChange(null); }} aria-label={`Remove ${file.name}`}>
            <X {...iconProps} /> Remove
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          pending={pending}
          icon={<Paperclip {...iconProps} />}
          onClick={() => ref.current?.click()}
          aria-label={`${label}: ${file ? "replace" : "attach"} file`}
          aria-describedby={shown ? `${id}-error` : `${id}-hint`}
        >
          {pending ? "Uploading…" : file ? "Replace file" : "Attach file"}
        </Button>
        <span id={`${id}-hint`} className="text-xs text-slate-600">
          {typeLabel}, up to {Math.round(maxBytes / (1024 * 1024))} MB
        </span>
        <span role="status" className="sr-only">{pending ? "Uploading attachment" : file ? `${file.name} uploaded` : ""}</span>
      </div>
      {shown && (
        <div className="mt-1.5">
          <InlineMessage tone="danger" size="xs" id={`${id}-error`}>{shown}</InlineMessage>
        </div>
      )}
    </div>
  );
}

"use client";

import { FileUpload } from "@/src/components/ui/FileUpload";
import { MAX_UPLOAD_BYTES, UPLOAD_KINDS } from "../../options";
import { TextArea, type SectionProps } from "./fields";
import type { Upload } from "./TestProductDetails";

/** Section 6. Mandatory: text, a PDF, or both. */
export function DrugDisposition({ value, onChange, errors, upload }: SectionProps<"disposition"> & { upload: Upload }) {
  return (
    <>
      <TextArea
        path="disposition.text"
        label="Drug disposition procedure"
        fullWidth
        required
        hint="Write it here, attach a PDF, or both."
        errors={errors}
        value={value.text}
        onChange={(text) => onChange({ text })}
        rows={7}
      />
      <FileUpload
        id="disposition-file"
        label="Drug disposition procedure (PDF)"
        file={value.file}
        accept={UPLOAD_KINDS.disposition.accept}
        typeLabel={UPLOAD_KINDS.disposition.label}
        maxBytes={MAX_UPLOAD_BYTES}
        upload={(f) => upload("disposition", f)}
        onChange={(file) => onChange({ file })}
      />
    </>
  );
}

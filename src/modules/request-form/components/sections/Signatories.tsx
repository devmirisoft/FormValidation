"use client";

import { useState } from "react";
import { Clock, Plus, Trash2 } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { fieldProps } from "@/src/components/ui/FieldRow";
import { FileUpload } from "@/src/components/ui/FileUpload";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { focusRing, iconProps, input, tableHeadCell } from "@/src/components/ui/styles";
import { MAX_SIGNATORIES, MAX_SIGNATURE_BYTES, UPLOAD_KINDS } from "../../options";
import type { CustomerOption } from "../../queries";
import { fieldId, type SignatoryRow } from "../../schema";
import { SignatureImage } from "../SignatureImage";
import type { Errors } from "./fields";
import type { Upload } from "./TestProductDetails";

const emptySignatory = (): SignatoryRow => ({ name: null, designation: null, email: null, contactId: null, signature: null });
const columns = [
  { field: "name", label: "Name", autoComplete: "name", maxLength: 120 },
  { field: "designation", label: "Designation", autoComplete: "organization-title", maxLength: 120 },
  { field: "email", label: "Email", autoComplete: "email", maxLength: 254 },
] as const;

export function Signatories({ value, onChange, errors, contacts, upload, uploading, signatureUrls }: {
  value: SignatoryRow[];
  /** Takes an updater: an upload finishes later, and must not undo what was typed meanwhile. */
  onChange: (change: (rows: SignatoryRow[]) => SignatoryRow[]) => void;
  errors: Errors;
  contacts: CustomerOption["contacts"];
  upload: Upload;
  /** Rows can't be removed or switched to someone else mid-upload: the image would land on the wrong person. */
  uploading: boolean;
  signatureUrls: Record<string, string>;
}) {
  // Files picked in this visit are previewed from memory; the server has no URL for them until the draft is saved.
  const [picked, setPicked] = useState<Record<string, string>>({});
  const update = (i: number, patch: Partial<SignatoryRow>) => onChange((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <>
      <div tabIndex={0} role="region" aria-label="Signatories table" className={`relative overflow-x-auto rounded-control border border-slate-200 ${focusRing}`}>
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              {columns.map(({ field, label }) => <th key={field} scope="col" className={tableHeadCell}>{label} <span aria-hidden>*</span></th>)}
              <th scope="col" className={tableHeadCell}>Signature</th>
              <th scope="col" className="w-12"><span className="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {value.map((row, i) => (
              <tr key={i} className="align-top">
                {columns.map(({ field, label, autoComplete, maxLength }) => {
                  const path = `signatories.${i}.${field}`;
                  const id = fieldId(path);
                  const error = errors[path];
                  return (
                    <td key={field} className="px-3 py-2">
                      <input {...fieldProps(id, error)}
                        value={row[field] ?? ""} aria-label={`Signatory ${i + 1} ${label.toLowerCase()}`}
                        aria-required="true" type={field === "email" ? "email" : "text"}
                        autoComplete={autoComplete} maxLength={maxLength} className={input}
                        onChange={(e) => update(i, field === "designation" ? { designation: e.target.value } : { [field]: e.target.value, contactId: null })}
                      />
                      {error && <div className="mt-1.5"><InlineMessage tone="danger" size="xs" id={`${id}-error`}>{error}</InlineMessage></div>}
                      {field === "name" && contacts.length > 0 && (
                        <select
                          aria-label={`Fill signatory ${i + 1} from a contact`}
                          value={row.contactId ?? ""}
                          disabled={uploading}
                          onChange={(e) => {
                            const contact = contacts.find((c) => c.id === e.target.value);
                            update(i, contact ? { name: contact.name, designation: contact.designation, email: contact.email, contactId: contact.id, signature: null } : { contactId: null });
                          }}
                          className={`${input} mt-2`}
                        >
                          <option value="">Choose a contact</option>
                          {contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
                        </select>
                      )}
                    </td>
                  );
                })}
                <td className="w-64 space-y-2 px-3 py-2 text-slate-600">
                  {row.signature && (picked[row.signature.id] ?? signatureUrls[row.signature.id]) && (
                    <SignatureImage src={picked[row.signature.id] ?? signatureUrls[row.signature.id]} name={row.name} />
                  )}
                  <FileUpload
                    id={fieldId(`signatories.${i}.signature`)}
                    label={`Signatory ${i + 1} signature`}
                    hideLabel
                    file={row.signature}
                    accept={UPLOAD_KINDS.signature.accept}
                    typeLabel={UPLOAD_KINDS.signature.label}
                    maxBytes={MAX_SIGNATURE_BYTES}
                    upload={async (f) => {
                      const res = await upload("signature", f);
                      if (res.ok) setPicked((p) => ({ ...p, [res.file.id]: URL.createObjectURL(f) }));
                      return res;
                    }}
                    onChange={(signature) => update(i, { signature })}
                  />
                  <span className="flex items-start gap-1.5"><Clock {...iconProps} className="shrink-0" /> Confirms by email after approval</span>
                </td>
                <td className="px-2 py-2">
                  <Button variant="ghost" className="px-2" aria-label={`Remove signatory ${i + 1}`} disabled={value.length === 1 || uploading}
                    onClick={() => onChange((rows) => rows.filter((_, j) => j !== i))}><Trash2 {...iconProps} /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {errors.signatories && <div id="signatories" tabIndex={-1}><InlineMessage tone="danger" size="xs">{errors.signatories}</InlineMessage></div>}
      <Button icon={<Plus {...iconProps} />} onClick={() => onChange((rows) => [...rows, emptySignatory()])} disabled={value.length >= MAX_SIGNATORIES}>
        Add signatory
      </Button>
    </>
  );
}

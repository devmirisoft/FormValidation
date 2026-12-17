"use client";

import { Clock, Plus, Trash2 } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { focusRing, iconProps, input, tableHeadCell } from "@/src/components/ui/styles";
import { MAX_SIGNATORIES } from "../../options";
import type { CustomerOption } from "../../queries";
import { fieldId, type SignatoryRow } from "../../schema";
import type { Errors } from "./fields";

const emptySignatory = (): SignatoryRow => ({ name: null, designation: null, email: null, contactId: null });
const columns = [
  { field: "name", label: "Name", autoComplete: "name", maxLength: 120 },
  { field: "designation", label: "Designation", autoComplete: "organization-title", maxLength: 120 },
  { field: "email", label: "Email", autoComplete: "email", maxLength: 254 },
] as const;

export function Signatories({ value, onChange, errors, contacts }: {
  value: SignatoryRow[];
  onChange: (rows: SignatoryRow[]) => void;
  errors: Errors;
  contacts: CustomerOption["contacts"];
}) {
  const update = (i: number, patch: Partial<SignatoryRow>) => onChange(value.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <>
      <div tabIndex={0} role="region" aria-label="Signatories table" className={`relative overflow-x-auto rounded-control border border-slate-200 ${focusRing}`}>
        <table className="w-full min-w-[600px] text-left text-sm">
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
                          onChange={(e) => {
                            const contact = contacts.find((c) => c.id === e.target.value);
                            update(i, contact ? { name: contact.name, designation: contact.designation, email: contact.email, contactId: contact.id } : { contactId: null });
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
                <td className="px-3 py-4 text-slate-600">
                  <span className="flex items-start gap-1.5"><Clock {...iconProps} className="shrink-0" /> Signs after submission</span>
                </td>
                <td className="px-2 py-2">
                  <Button variant="ghost" className="px-2" aria-label={`Remove signatory ${i + 1}`} disabled={value.length === 1}
                    onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 {...iconProps} /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {errors.signatories && <div id="signatories" tabIndex={-1}><InlineMessage tone="danger" size="xs">{errors.signatories}</InlineMessage></div>}
      <Button icon={<Plus {...iconProps} />} onClick={() => onChange([...value, emptySignatory()])} disabled={value.length >= MAX_SIGNATORIES}>
        Add signatory
      </Button>
    </>
  );
}

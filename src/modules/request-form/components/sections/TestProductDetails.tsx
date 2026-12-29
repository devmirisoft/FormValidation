"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { FileUpload, type UploadedRef } from "@/src/components/ui/FileUpload";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { Reveal } from "@/src/components/ui/Reveal";
import { TypeableSelect } from "@/src/components/ui/TypeableSelect";
import { focusRing, iconProps, input, label as labelClass, tableHeadCell } from "@/src/components/ui/styles";
import { MAX_COMPONENTS, MAX_UPLOAD_BYTES, UNIT_OPTIONS, UPLOAD_KINDS, isQsUnit, type Unit, type UploadKind } from "../../options";
import { fieldId, type ComponentRow } from "../../schema";
import { NumberField, NumberInput, TextArea, TextField, type SectionProps } from "./fields";

export type Upload = (kind: UploadKind, file: File) => Promise<{ ok: true; file: UploadedRef } | { ok: false; error?: string }>;

const emptyRow = (): ComponentRow => ({ name: null, value: null, unit: null });
/** A q.s. unit has no value, so choosing one clears it. */
const withUnit = (r: ComponentRow, unit: Unit | null): ComponentRow => ({ ...r, unit, value: isQsUnit(unit) ? null : r.value });
const unitSearch = { options: UNIT_OPTIONS, searchLabel: "Search units", noOptions: "No units are available.", noMatches: "No matching units." };
const checkbox = `h-4 w-4 rounded border-slate-300 accent-brand-600 ${focusRing}`;

/** Section 4. Components need units; tick rows and use "Set unit for selected" to fill many at once. */
export function TestProductDetails({ value, onChange, errors, upload }: SectionProps<"product"> & { upload: Upload }) {
  const rows = value.components;
  // Selection is by row index; it's cleared whenever rows are added or removed so it can't point at the wrong row.
  const [selected, setSelected] = useState<number[]>([]);
  const [bulkUnit, setBulkUnit] = useState<Unit | "">("");
  const setRows = (components: ComponentRow[], keepSelection = false) => {
    onChange({ components });
    if (!keepSelection) setSelected([]);
  };
  const update = (i: number, patch: Partial<ComponentRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)), true);
  const allSelected = rows.length > 0 && selected.length === rows.length;
  const tableError = errors["product.components"];

  const applyUnit = () => {
    if (!bulkUnit) return;
    setRows(rows.map((r, i) => (selected.includes(i) ? withUnit(r, bulkUnit) : r)));
    setBulkUnit("");
  };

  return (
    <>
      <TextField path="product.name" label="Name of the test product" required errors={errors} value={value.name} onChange={(name) => onChange({ name })} maxLength={200} />

      <fieldset className="min-w-0" aria-describedby={tableError ? "product-components-error" : undefined}>
        <legend className={labelClass}>
          Drug components<span className="ml-0.5 text-slate-400" aria-hidden>*</span>
        </legend>
        <div tabIndex={0} role="region" aria-label="Drug components table" className={`relative overflow-x-auto rounded-control border border-slate-200 bg-white ${focusRing}`}>
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left">
              <tr>
                <th scope="col" className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all components"
                    checked={allSelected}
                    disabled={rows.length === 0}
                    onChange={(e) => setSelected(e.target.checked ? rows.map((_, i) => i) : [])}
                    className={checkbox}
                  />
                </th>
                <th scope="col" className={`${tableHeadCell} w-14 px-2 text-right`}>Sr. No.</th>
                <th scope="col" className={tableHeadCell}>Name of component</th>
                <th scope="col" className={`${tableHeadCell} w-32`}>Value</th>
                <th scope="col" className={`${tableHeadCell} w-48`}>
                  Units<span className="ml-0.5 text-slate-400" aria-hidden>*</span>
                </th>
                <th scope="col" className="w-12"><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, i) => {
                const p = (f: string) => `product.components.${i}.${f}`;
                const nameError = errors[p("name")];
                const valueError = errors[p("value")];
                const unitError = errors[p("unit")];
                return (
                  <tr key={i} className="align-top">
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Select component ${i + 1}`}
                        checked={selected.includes(i)}
                        onChange={(e) => setSelected(e.target.checked ? [...selected, i] : selected.filter((x) => x !== i))}
                        className={`${checkbox} mt-2`}
                      />
                    </td>
                    <td className="px-2 py-2.5 pt-4 text-right tabular-nums text-slate-500">{i + 1}</td>
                    <td className="px-4 py-2">
                      <input
                        id={fieldId(p("name"))}
                        aria-label={`Component ${i + 1} name`}
                        aria-invalid={errors[p("name")] ? true : undefined}
                        aria-describedby={nameError ? `${fieldId(p("name"))}-error` : undefined}
                        value={r.name ?? ""}
                        maxLength={200}
                        onChange={(e) => update(i, { name: e.target.value })}
                        className={input}
                      />
                      {nameError && (
                        <div className="mt-1.5">
                          <InlineMessage tone="danger" size="xs" id={`${fieldId(p("name"))}-error`}>{nameError}</InlineMessage>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <NumberInput id={fieldId(p("value"))} label={`Component ${i + 1} value`} error={valueError} value={r.value} min={0} disabled={isQsUnit(r.unit)} onChange={(v) => update(i, { value: v })} />
                      {valueError && <div className="mt-1.5"><InlineMessage id={`${fieldId(p("value"))}-error`} size="xs" tone="danger">{valueError}</InlineMessage></div>}
                    </td>
                    <td className="px-4 py-2">
                      <TypeableSelect
                        {...unitSearch}
                        id={fieldId(p("unit"))}
                        aria-label={`Component ${i + 1} units`}
                        aria-invalid={unitError ? true : undefined}
                        aria-describedby={unitError ? `${fieldId(p("unit"))}-error` : undefined}
                        value={r.unit ?? ""}
                        onChange={(unit) => update(i, withUnit(r, unit as Unit))}
                        placeholder="Choose…"
                        required
                      />
                      {unitError && <div className="mt-1.5"><InlineMessage id={`${fieldId(p("unit"))}-error`} size="xs" tone="danger">{unitError}</InlineMessage></div>}
                    </td>
                    <td className="px-2 py-2">
                      <Button
                        variant="ghost"
                        className="px-2"
                        aria-label={`Remove component ${i + 1}`}
                        disabled={rows.length === 1}
                        onClick={() => setRows(rows.filter((_, j) => j !== i))}
                      >
                        <Trash2 {...iconProps} />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {tableError && (
          <div className="mt-1.5">
            <InlineMessage tone="danger" size="xs" id="product-components-error">{tableError}</InlineMessage>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Button icon={<Plus {...iconProps} />} onClick={() => setRows([...rows, emptyRow()])} disabled={rows.length >= MAX_COMPONENTS}>
            Add component
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="bulk-unit" className="text-sm text-slate-700">
              Set unit for selected
              <span className="ml-1 tabular-nums text-slate-500">({selected.length})</span>
            </label>
            <div className="w-40">
              <TypeableSelect
                {...unitSearch}
                id="bulk-unit"
                value={bulkUnit}
                disabled={selected.length === 0}
                onChange={(unit) => setBulkUnit(unit as Unit)}
                placeholder="Units…"
              />
            </div>
            <Button onClick={applyUnit} disabled={selected.length === 0 || !bulkUnit}>Apply</Button>
          </div>
        </div>
      </fieldset>

      <div className="space-y-4">
        <NumberField path="product.ph" label="pH of test product" required hint="0 to 14, up to 2 decimals." errors={errors} value={value.ph} onChange={(ph) => onChange({ ph })} min={0} max={14} step="0.01" />
        <NumberField path="product.storageTempC" label="Storage temperature (°C)" required hint="−80 to 60 °C." errors={errors} value={value.storageTempC} onChange={(storageTempC) => onChange({ storageTempC })} min={-80} max={60} />
      </div>

      <TextArea path="product.specificInfo" label="Specific information, if any" errors={errors} value={value.specificInfo} onChange={(specificInfo) => onChange({ specificInfo })} rows={3} />

      <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
        <input type="checkbox" checked={value.unprepared} onChange={(e) => onChange({ unprepared: e.target.checked })} className={checkbox} />
        The drug/test product is unprepared.
      </label>
      <Reveal show={value.unprepared} className="space-y-4 border-l border-slate-200 pl-4 sm:ml-6">
        <TextArea
          path="product.manufacturingText"
          label="Manufacturing procedure"
          fullWidth
          required
          hint="Write it here, attach a file, or both."
          errors={errors}
          value={value.manufacturingText}
          onChange={(manufacturingText) => onChange({ manufacturingText })}
          rows={5}
        />
        <FileUpload
          id="product-manufacturingFile"
          label="Manufacturing procedure file"
          file={value.manufacturingFile}
          accept={UPLOAD_KINDS.manufacturing.accept}
          typeLabel={UPLOAD_KINDS.manufacturing.label}
          maxBytes={MAX_UPLOAD_BYTES}
          upload={(f) => upload("manufacturing", f)}
          onChange={(manufacturingFile) => onChange({ manufacturingFile })}
        />
      </Reveal>
    </>
  );
}

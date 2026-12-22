"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, GripVertical, Plus, Undo2, UserMinus } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { PhoneInput } from "@/src/components/ui/PhoneInput";
import { focusRing, iconProps, input } from "@/src/components/ui/styles";
import type { Designation } from "@/src/generated/prisma/enums";
import { DESIGNATIONS, DESIGNATION_LABELS } from "../options";

export type ContactRow = {
  /** Stable React key (the id for saved contacts). */
  key: string;
  id?: string;
  name: string;
  designation: Designation | "";
  designationOther: string;
  phone: string;
  email: string;
  isDecisionMaker: boolean;
  /** Saved contacts with a live portal login can't change email. */
  hasPortalAccess?: boolean;
};

export const newContactRow = (): ContactRow => ({
  key: `new-${Math.random().toString(36).slice(2)}`,
  name: "",
  designation: "",
  designationOther: "",
  phone: "+91 ",
  email: "",
  isDecisionMaker: false,
});

/**
 * Inline repeatable contacts. Order = priority (1 first); reorder by dragging the handle or with the
 * up/down buttons. Removing a saved contact deactivates it on save; it is never deleted.
 */
export function ContactsEditor({
  rows,
  onChange,
  removed,
  onRemovedChange,
  errors,
  domestic,
}: {
  /** Domestic customer: +91 and a 10-digit mobile number. */
  domestic: boolean;
  rows: ContactRow[];
  onChange: (rows: ContactRow[]) => void;
  removed: ContactRow[];
  onRemovedChange: (rows: ContactRow[]) => void;
  /** Keyed like the server's: "contacts.0.email", "contacts". */
  errors: Record<string, string>;
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const phoneHint = domestic ? "10-digit mobile number." : "With country code, e.g. +44 20 7946 0958";

  const update = (i: number, patch: Partial<ContactRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length || from === to) return;
    const next = [...rows];
    const [row] = next.splice(from, 1);
    next.splice(to, 0, row);
    onChange(next);
  };
  const remove = (i: number) => {
    const row = rows[i];
    onChange(rows.filter((_, j) => j !== i));
    if (row.id) onRemovedChange([...removed, row]);
  };
  const restore = (row: ContactRow) => {
    onRemovedChange(removed.filter((r) => r.key !== row.key));
    onChange([...rows, row]);
  };

  const noDecisionMaker = rows.length > 0 && !rows.some((r) => r.isDecisionMaker);

  return (
    <div className="space-y-4">
      {errors.contacts && <InlineMessage tone="danger">{errors.contacts}</InlineMessage>}
      <ol className="space-y-3">
        {rows.map((row, i) => {
          const id = (f: string) => `contact-${row.key}-${f}`;
          const err = (f: string) => errors[`contacts.${i}.${f}`];
          const emailHint = row.hasPortalAccess ? "Used to sign in to the portal. Revoke portal access to change it." : undefined;
          return (
            <li
              key={row.key}
              onDragOver={(e) => dragIndex !== null && e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null) move(dragIndex, i);
                setDragIndex(null);
              }}
              className={`rounded-card border bg-white p-4 transition-colors duration-150 ease-out ${dragIndex === i ? "border-slate-400" : "border-slate-200"}`}
            >
              <div className="mb-4 flex items-center gap-2">
                <span
                  draggable
                  onDragStart={(e) => {
                    setDragIndex(i);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => setDragIndex(null)}
                  className="cursor-grab text-slate-400"
                  title="Drag to reorder"
                  aria-hidden
                >
                  <GripVertical {...iconProps} />
                </span>
                <p className="text-sm font-medium text-slate-900">
                  <span className="tabular-nums">Priority {i + 1}</span>
                  {row.name && <span className="font-normal text-slate-500"> · {row.name}</span>}
                </p>
                <div className="ml-auto flex items-center gap-1">
                  <IconButton label={`Move ${row.name || "contact"} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                    <ArrowUp {...iconProps} />
                  </IconButton>
                  <IconButton label={`Move ${row.name || "contact"} down`} disabled={i === rows.length - 1} onClick={() => move(i, i + 1)}>
                    <ArrowDown {...iconProps} />
                  </IconButton>
                  <Button variant="ghost" className="h-8 px-2.5" icon={<UserMinus {...iconProps} />} onClick={() => remove(i)}>
                    {row.id ? "Deactivate" : "Remove"}
                  </Button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FieldRow id={id("name")} label="Name" required error={err("name")}>
                  <input
                    {...fieldProps(id("name"), err("name"))}
                    value={row.name}
                    autoComplete="off"
                    onChange={(e) => update(i, { name: e.target.value })}
                    className={input}
                  />
                </FieldRow>
                <FieldRow id={id("designation")} label="Designation" required error={err("designation")}>
                  <select
                    {...fieldProps(id("designation"), err("designation"))}
                    value={row.designation}
                    onChange={(e) => update(i, { designation: e.target.value as Designation })}
                    className={input}
                  >
                    <option value="">Choose…</option>
                    {DESIGNATIONS.map((d) => (
                      <option key={d} value={d}>{DESIGNATION_LABELS[d]}</option>
                    ))}
                  </select>
                </FieldRow>
                {row.designation === "OTHER" && (
                  <FieldRow id={id("designationOther")} label="Designation (other)" required error={err("designationOther")} className="sm:col-span-2">
                    <input
                      {...fieldProps(id("designationOther"), err("designationOther"))}
                      value={row.designationOther}
                      onChange={(e) => update(i, { designationOther: e.target.value })}
                      className={input}
                    />
                  </FieldRow>
                )}
                <FieldRow id={id("phone")} label="Phone" required hint={phoneHint} error={err("phone")}>
                  {domestic ? (
                    <PhoneInput
                      {...fieldProps(id("phone"), err("phone"), phoneHint)}
                      prefix="+91"
                      value={row.phone}
                      onChange={(phone) => update(i, { phone })}
                    />
                  ) : (
                    <input
                      {...fieldProps(id("phone"), err("phone"), phoneHint)}
                      type="tel"
                      autoComplete="off"
                      value={row.phone}
                      onChange={(e) => update(i, { phone: e.target.value })}
                      className={`${input} tabular-nums`}
                    />
                  )}
                </FieldRow>
                <FieldRow
                  id={id("email")}
                  label="Email"
                  required
                  hint={emailHint}
                  error={err("email")}
                >
                  <input
                    {...fieldProps(id("email"), err("email"), emailHint)}
                    type="email"
                    autoComplete="off"
                    readOnly={row.hasPortalAccess}
                    value={row.email}
                    onChange={(e) => update(i, { email: e.target.value })}
                    className={`${input} read-only:bg-slate-50 read-only:text-slate-500`}
                  />
                </FieldRow>
                <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={row.isDecisionMaker}
                    onChange={(e) => update(i, { isDecisionMaker: e.target.checked })}
                    className={`h-4 w-4 rounded border-slate-300 accent-brand-600 ${focusRing}`}
                  />
                  Decision maker
                </label>
              </div>
            </li>
          );
        })}
      </ol>

      {noDecisionMaker && (
        <InlineMessage tone="warning">No decision maker yet. We recommend marking at least one contact who can sign off.</InlineMessage>
      )}

      {removed.length > 0 && (
        <div className="rounded-card border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-700">These contacts will be deactivated when you save:</p>
          <ul className="mt-2 space-y-1">
            {removed.map((r) => (
              <li key={r.key} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-slate-900">
                  {r.name}
                  {r.hasPortalAccess && <span className="text-slate-500"> · portal access will be revoked</span>}
                </span>
                <Button variant="ghost" className="h-8 px-2.5" icon={<Undo2 {...iconProps} />} onClick={() => restore(r)}>
                  Undo
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Button icon={<Plus {...iconProps} />} onClick={() => onChange([...rows, newContactRow()])}>
        Add contact
      </Button>
    </div>
  );
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-control p-1.5 text-slate-500 transition-colors duration-150 ease-out hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 disabled:hover:bg-transparent ${focusRing}`}
    >
      {children}
    </button>
  );
}

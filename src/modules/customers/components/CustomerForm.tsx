"use client";

import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { Save } from "lucide-react";
import { Button, buttonClass } from "@/src/components/ui/Button";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { iconProps, input, sectionHeading } from "@/src/components/ui/styles";
import type { CustomerType, StaffLevel } from "@/src/generated/prisma/enums";
import { createCustomer, updateCustomer, type ActionResult } from "../actions";
import { COUNTRIES, CUSTOMER_TYPES, INDIAN_STATES, TYPE_LABELS } from "../options";
import { BusinessTermsFields, type TermsValues } from "./BusinessTermsFields";
import { ContactsEditor, type ContactRow } from "./ContactsEditor";
import { Segmented } from "./Segmented";

export type CustomerFormValues = TermsValues & {
  id?: string;
  customerCode: string;
  name: string;
  type: CustomerType;
  gstin: string;
  pan: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  remarks: string;
  assignedStaffId: string;
  contacts: ContactRow[];
};

type StaffOption = { id: string; name: string; staffLevel: StaffLevel | null };

export function CustomerForm({
  initial,
  staff,
  canSetCode,
  cancelHref = "/customers",
  popup,
}: {
  initial: CustomerFormValues;
  staff: StaffOption[];
  /** ADMIN only: may override the generated OMC code. */
  canSetCode: boolean;
  cancelHref?: string;
  /** Inside a Dialog: Cancel and a successful create call these instead of changing page. */
  popup?: { onCancel: () => void; onCreated: (id: string) => void };
}) {
  const [v, setV] = useState(initial);
  const [removed, setRemoved] = useState<ContactRow[]>([]);
  const [result, setResult] = useState<Extract<ActionResult, { ok: false }> | null>(null);
  const [pending, startTransition] = useTransition();
  const errors = result?.fieldErrors ?? {};
  const set = (patch: Partial<CustomerFormValues>) => setV((prev) => ({ ...prev, ...patch }));
  const domestic = v.type === "DOMESTIC";

  const submit = (confirmWarnings: boolean) =>
    startTransition(async () => {
      const payload = {
        ...v,
        contacts: v.contacts.map((c) => ({
          id: c.id,
          name: c.name,
          designation: c.designation,
          designationOther: c.designationOther,
          phone: c.phone,
          email: c.email,
          isDecisionMaker: c.isDecisionMaker,
        })),
        confirmWarnings,
      };
      const res = v.id ? await updateCustomer(payload) : await createCustomer(payload, !popup);
      // Success redirects to the customer, except in a pop-up.
      if (res?.ok && res.id) popup?.onCreated(res.id);
      if (res && !res.ok) {
        setResult(res);
        if (res.fieldErrors) document.getElementById(Object.keys(res.fieldErrors)[0] ?? "")?.focus();
      }
    });

  // Keep PAN in step with GSTIN chars 3–12 until the user types a different PAN.
  const onGstin = (raw: string) => {
    const gstin = raw.toUpperCase().replace(/\s/g, "");
    const derived = v.gstin.slice(2, 12);
    set({ gstin, ...(v.pan === "" || v.pan === derived ? { pan: gstin.slice(2, 12) } : {}) });
  };

  const text = (key: keyof CustomerFormValues, label: string, opts: { required?: boolean; hint?: string; className?: string; upper?: boolean; inputMode?: "numeric" } = {}) => (
    <FieldRow id={key} label={label} required={opts.required} hint={opts.hint} error={errors[key]} className={opts.className}>
      <input
        {...fieldProps(key, errors[key], opts.hint)}
        value={String(v[key] ?? "")}
        inputMode={opts.inputMode}
        autoComplete="off"
        onChange={(e) => set({ [key]: opts.upper ? e.target.value.toUpperCase() : e.target.value } as Partial<CustomerFormValues>)}
        className={`${input} ${opts.upper ? "uppercase tabular-nums" : ""}`}
      />
    </FieldRow>
  );

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit(Boolean(result?.warnings?.length));
      }}
      className="max-w-3xl"
    >
      <Section first title="Company details" description="The legal name, as it appears on invoices.">
        {canSetCode &&
          text("customerCode", "Customer code", { upper: true, hint: v.id ? "Admins only. Must stay unique." : "Leave blank to generate the next OMC number." })}
        <FieldRow id="name" label="Company name" required error={errors.name}>
          <input
            {...fieldProps("name", errors.name)}
            value={v.name}
            autoComplete="organization"
            onChange={(e) => {
              set({ name: e.target.value });
              if (result?.warnings) setResult(null); // a new name needs a fresh similarity check
            }}
            className={input}
          />
        </FieldRow>
        <Segmented
          name="type"
          legend="Customer type"
          value={v.type}
          options={CUSTOMER_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
          onChange={(type) => set({ type, state: "", country: type === "DOMESTIC" ? "India" : "" })}
        />
      </Section>

      <Section title="Address" description={domestic ? "Registered address in India." : "Registered address abroad."}>
        {text("addressLine1", "Address line 1", { required: true })}
        {text("addressLine2", "Address line 2")}
        <div className="grid gap-5 sm:grid-cols-2">
          {text("city", "City", { required: true })}
          {domestic ? (
            <FieldRow id="state" label="State or union territory" required error={errors.state}>
              <select {...fieldProps("state", errors.state)} value={v.state} onChange={(e) => set({ state: e.target.value })} className={input}>
                <option value="">Choose…</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s.name} value={s.name}>{s.name}</option>
                ))}
              </select>
            </FieldRow>
          ) : (
            text("state", "State, province or region", { required: true })
          )}
          {domestic
            ? text("postalCode", "PIN code", { required: true, inputMode: "numeric" })
            : text("postalCode", "Postal code", { required: true })}
          {domestic ? (
            <FieldRow id="country" label="Country">
              <input id="country" value="India" readOnly className={`${input} bg-slate-50 text-slate-500`} />
            </FieldRow>
          ) : (
            <FieldRow id="country" label="Country" required error={errors.country}>
              <select {...fieldProps("country", errors.country)} value={v.country} onChange={(e) => set({ country: e.target.value })} className={input}>
                <option value="">Choose…</option>
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </FieldRow>
          )}
        </div>
      </Section>

      {domestic && (
        <Section title="Tax" description="The GSTIN's first two digits must match the state above.">
          <div className="grid gap-5 sm:grid-cols-2">
            <FieldRow id="gstin" label="GSTIN" required hint="15 characters, e.g. 27AABCU9603R1ZM" error={errors.gstin}>
              <input
                {...fieldProps("gstin", errors.gstin, "15 characters, e.g. 27AABCU9603R1ZM")}
                value={v.gstin}
                maxLength={15}
                autoComplete="off"
                onChange={(e) => onGstin(e.target.value)}
                className={`${input} uppercase tabular-nums`}
              />
            </FieldRow>
            {text("pan", "PAN", { required: true, upper: true, hint: "Characters 3–12 of the GSTIN" })}
          </div>
        </Section>
      )}

      <Section title="Business terms" description="Credit customers are invoiced; advance customers pay before work starts.">
        <BusinessTermsFields values={v} onChange={set} errors={errors} />
      </Section>

      <Section title="Assignment" description="The staff member responsible for this customer. Their managers see it too.">
        <FieldRow id="assignedStaffId" label="Assigned to" required error={errors.assignedStaffId}>
          <select
            {...fieldProps("assignedStaffId", errors.assignedStaffId)}
            value={v.assignedStaffId}
            onChange={(e) => set({ assignedStaffId: e.target.value })}
            className={input}
          >
            <option value="">Choose…</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.staffLevel ? ` (${s.staffLevel})` : ""}
              </option>
            ))}
          </select>
        </FieldRow>
      </Section>

      <Section title="Contacts" description="Priority 1 is contacted first. Drag or use the arrows to reorder.">
        <ContactsEditor domestic={domestic} rows={v.contacts} onChange={(contacts) => set({ contacts })} removed={removed} onRemovedChange={setRemoved} errors={errors} />
      </Section>

      <Section title="Remarks" description="Internal notes. Customers can't see these.">
        <FieldRow id="remarks" label="Remarks" error={errors.remarks}>
          <textarea
            {...fieldProps("remarks", errors.remarks)}
            rows={4}
            value={v.remarks}
            onChange={(e) => set({ remarks: e.target.value })}
            className={`${input} h-auto py-2`}
          />
        </FieldRow>
      </Section>

      <div className={`sticky bottom-0 z-10 mt-10 border-t border-slate-200 bg-white py-3 ${popup ? "-mx-6 px-6" : "-mx-4 px-4 sm:-mx-6 sm:px-6"}`}>
        {result?.warnings?.length ? (
          <div className="mb-3 space-y-1">
            {result.warnings.map((w) => (
              <InlineMessage key={w} tone="warning">{w}</InlineMessage>
            ))}
            <p className="text-xs text-slate-500">Check it isn&apos;t a duplicate. Save again to continue anyway.</p>
          </div>
        ) : (
          result?.error && <div className="mb-3"><InlineMessage tone="danger">{result.error}</InlineMessage></div>
        )}
        <div className="flex justify-end gap-2">
          {popup ? <Button onClick={popup.onCancel}>Cancel</Button> : <Link href={cancelHref} className={buttonClass("secondary")}>Cancel</Link>}
          <Button type="submit" variant="primary" pending={pending} icon={<Save {...iconProps} />}>
            {result?.warnings?.length ? "Save anyway" : v.id ? "Save changes" : "Create customer"}
          </Button>
        </div>
      </div>
    </form>
  );
}

/** Form section per ui_design.md §5 forms: heading, one-line description, top rule except the first. */
export function Section({ title, description, first, children }: { title: string; description: string; first?: boolean; children: ReactNode }) {
  return (
    <section className={first ? "" : "mt-8 border-t border-slate-200 pt-8"}>
      <h2 className={sectionHeading}>{title}</h2>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
      <div className="mt-5 space-y-5">{children}</div>
    </section>
  );
}

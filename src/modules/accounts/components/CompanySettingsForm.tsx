"use client";

import type { InputHTMLAttributes } from "react";
import { Save } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { input } from "@/src/components/ui/styles";
import { useAction } from "@/src/modules/customers/components/ActionButtons";
import { Section } from "@/src/modules/customers/components/CustomerForm";
import { INDIAN_STATES } from "@/src/modules/customers/options";
import type { CompanySettingsInput } from "../schema";
import { saveCompanySettings } from "../settings";

type Values = Record<keyof CompanySettingsInput, string>;

const TERMS_HINT = "Prefilled on every new quotation; staff can change it per quotation.";

/** Omsons' letterhead, bank details and quotation defaults. Admins only. */
export function CompanySettingsForm({ initial }: { initial: Values }) {
  const a = useAction();
  const errors = a.error?.fieldErrors ?? {};
  const field = (name: keyof Values, label: string, rest: InputHTMLAttributes<HTMLInputElement> & { hint?: string; optional?: boolean } = {}) => {
    const { hint, optional, ...props } = rest;
    return (
      <FieldRow id={name} label={label} required={!optional} hint={hint} error={errors[name]}>
        <input {...props} {...fieldProps(name, errors[name], hint)} name={name} defaultValue={initial[name]} className={`${input} ${props.inputMode ? "tabular-nums" : ""}`} />
      </FieldRow>
    );
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        a.run(() => saveCompanySettings(Object.fromEntries([...fd].map(([k, v]) => [k, typeof v === "string" ? v : ""]))));
      }}
    >
      <Section first title="Company" description="Printed in the letterhead of quotations, proforma invoices and statements.">
        {field("legalName", "Legal name", { autoComplete: "organization" })}
        <FieldRow id="address" label="Address" required error={errors.address}>
          <textarea {...fieldProps("address", errors.address)} name="address" rows={3} defaultValue={initial.address} className={`${input} h-auto py-2`} />
        </FieldRow>
        <div className="grid gap-5 sm:grid-cols-2">
          <FieldRow id="state" label="State" required error={errors.state} hint="Decides CGST + SGST (same state) or IGST.">
            <select {...fieldProps("state", errors.state, "Decides CGST + SGST (same state) or IGST.")} name="state" defaultValue={initial.state} className={input}>
              <option value="">Choose a state</option>
              {INDIAN_STATES.map((s) => <option key={s.name} value={s.name}>{s.name} ({s.gst})</option>)}
            </select>
          </FieldRow>
          {field("gstin", "GSTIN", { maxLength: 15, autoComplete: "off", inputMode: "text" })}
          {field("pan", "PAN", { maxLength: 10, autoComplete: "off", inputMode: "text" })}
          {field("email", "Email", { type: "email", autoComplete: "email" })}
          {field("phone", "Phone", { type: "tel", autoComplete: "tel" })}
        </div>
      </Section>

      <Section title="Bank details" description="Printed on documents for customers to pay into.">
        <div className="grid gap-5 sm:grid-cols-2">
          {field("bankName", "Bank name")}
          {field("branch", "Branch")}
          {field("accountName", "Account name")}
          {field("accountNumber", "Account number", { inputMode: "numeric", autoComplete: "off" })}
          {field("ifsc", "IFSC", { maxLength: 11, autoComplete: "off", inputMode: "text" })}
          {field("swift", "SWIFT code", { maxLength: 11, optional: true, hint: "For customers paying from abroad." })}
        </div>
      </Section>

      <Section title="Tax and quotation defaults" description="Changes apply to quotations saved from now on; sent documents keep their figures.">
        <div className="grid gap-5 sm:grid-cols-3">
          {field("gstRate", "GST rate (%)", { inputMode: "decimal" })}
          {field("sacCode", "SAC", { inputMode: "numeric", maxLength: 6 })}
          {field("quotationValidityDays", "Quotation validity (days)", { inputMode: "numeric" })}
        </div>
        {field("lutNumber", "LUT number", { optional: true, hint: "Letter of undertaking, printed on zero-rated export documents." })}
        <FieldRow id="defaultTerms" label="Default terms and conditions" required hint={TERMS_HINT} error={errors.defaultTerms}>
          <textarea {...fieldProps("defaultTerms", errors.defaultTerms, TERMS_HINT)} name="defaultTerms" rows={8} defaultValue={initial.defaultTerms} className={`${input} h-auto py-2`} />
        </FieldRow>
      </Section>

      <div className="sticky bottom-0 z-10 mt-10 -mx-4 border-t border-slate-200 bg-white px-4 py-3 sm:-mx-6 sm:px-6">
        {a.errorText && <div className="mb-3"><InlineMessage tone="danger">{a.errorText}</InlineMessage></div>}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" pending={a.pending} icon={<Save size={16} strokeWidth={1.75} aria-hidden />}>Save settings</Button>
        </div>
      </div>
      {a.toastEl}
    </form>
  );
}

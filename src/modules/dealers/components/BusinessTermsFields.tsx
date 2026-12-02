"use client";

import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { input } from "@/src/components/ui/styles";
import type { PaymentTerms } from "@/src/generated/prisma/enums";
import { PAYMENT_TERMS, TERMS_LABELS } from "../options";
import { Segmented } from "./Segmented";

export type TermsValues = { paymentTerms: PaymentTerms; creditLimit: string; creditDays: string };

/** Payment terms; credit limit and days only exist for CREDIT (the server stores them null for ADVANCE). */
export function BusinessTermsFields({
  values,
  onChange,
  errors,
}: {
  values: TermsValues;
  onChange: (patch: Partial<TermsValues>) => void;
  errors: Record<string, string>;
}) {
  return (
    <div className="space-y-5">
      <Segmented
        name="paymentTerms"
        legend="Payment terms"
        value={values.paymentTerms}
        options={PAYMENT_TERMS.map((t) => ({ value: t, label: TERMS_LABELS[t] }))}
        onChange={(paymentTerms) => onChange({ paymentTerms })}
      />
      {values.paymentTerms === "CREDIT" && (
        <div className="grid gap-5 sm:grid-cols-2">
          <FieldRow id="creditLimit" label="Credit limit" required hint="In rupees, e.g. 500000" error={errors.creditLimit}>
            <div className="relative">
              <span className="pointer-events-none absolute top-2 left-3 text-sm text-slate-500" aria-hidden>₹</span>
              <input
                {...fieldProps("creditLimit", errors.creditLimit, "In rupees, e.g. 500000")}
                inputMode="decimal"
                autoComplete="off"
                value={values.creditLimit}
                onChange={(e) => onChange({ creditLimit: e.target.value.replace(/[^0-9.]/g, "") })}
                className={`${input} pl-7 tabular-nums`}
              />
            </div>
          </FieldRow>
          <FieldRow id="creditDays" label="Credit period" required hint="Days, 1 to 365" error={errors.creditDays}>
            <input
              {...fieldProps("creditDays", errors.creditDays, "Days, 1 to 365")}
              type="number"
              min={1}
              max={365}
              step={1}
              value={values.creditDays}
              onChange={(e) => onChange({ creditDays: e.target.value })}
              className={`${input} tabular-nums`}
            />
          </FieldRow>
        </div>
      )}
    </div>
  );
}

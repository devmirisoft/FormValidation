"use client";

import { Check, X } from "lucide-react";
import { iconProps } from "@/src/components/ui/styles";
import { ReasonButton } from "@/src/modules/request-form/components/RequestActions";
import { reviewPayment } from "../payments";
import { ConfirmButton } from "./DocumentActions";

/** Accept posts the credit to the customer's ledger; reject needs a reason the customer sees. */
export function PaymentReview({ id, amount, customer }: { id: string; amount: string; customer: string }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <ReasonButton
        label="Reject"
        icon={<X {...iconProps} />}
        variant="destructive"
        title={`Reject the ${amount} payment?`}
        description="Nothing is posted to the ledger. The customer sees your reason and can submit a corrected payment."
        fieldLabel="Reason"
        fieldKey="note"
        confirmLabel="Reject payment"
        danger
        run={(note) => reviewPayment({ id, decision: "REJECT", note })}
      />
      <ConfirmButton
        label="Accept"
        icon={<Check {...iconProps} />}
        title={`Accept the ${amount} payment?`}
        description={`Confirm it has reached the bank account. It is credited to ${customer}'s ledger and can't be edited afterwards; a mistake needs an admin reversal.`}
        confirmLabel="Accept payment"
        run={() => reviewPayment({ id, decision: "ACCEPT" })}
      />
    </div>
  );
}

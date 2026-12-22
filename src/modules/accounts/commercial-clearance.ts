// "Commercially cleared": the only accounts fact the QC Head may see (a boolean, never an amount).
// PROVISIONAL rule from the Accounts sheet, driven by the customer's payment-terms setting — TODO confirm with Omsons:
//   CREDIT customers:  the purchase order is accepted.
//   ADVANCE customers: the purchase order is accepted AND accepted payments for the project cover the proforma total.
import { Prisma } from "@/src/generated/prisma/browser";
import type { PaymentTerms } from "@/src/generated/prisma/enums";

export function isCommerciallyCleared(p: {
  paymentTerms: PaymentTerms;
  poAccepted: boolean;
  /** Σ accepted payments linked to the project. */
  paid: InstanceType<typeof Prisma.Decimal> | string | number;
  /** The issued proforma's total; null when none is issued. */
  proformaTotal: InstanceType<typeof Prisma.Decimal> | string | number | null;
}): boolean {
  if (!p.poAccepted) return false;
  if (p.paymentTerms === "CREDIT") return true;
  return p.proformaTotal != null && new Prisma.Decimal(p.paid).gte(p.proformaTotal);
}

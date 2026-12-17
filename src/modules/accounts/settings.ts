"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/src/lib/db";
import { gstCodeFor } from "@/src/modules/customers/options";
import { accountsSession, attempt, audit, fail, fromZod, inTx, type ActionResult } from "./access";
import { companySettingsSchema } from "./schema";

/** Admin only. Company details print on every new document; the GST rate applies to quotations saved from now on. */
export async function saveCompanySettings(raw: unknown): Promise<ActionResult> {
  const { user, ctx } = await accountsSession("edit");
  if (user.role !== "ADMIN") return fail("Only an admin can change company settings.");
  const input = companySettingsSchema.safeParse(raw);
  if (!input.success) return fromZod(input.error);
  const s = input.data;
  const stateCode = gstCodeFor(s.state);
  if (!stateCode) return { ok: false, fieldErrors: { state: "Choose a state or union territory." } };
  if (s.gstin.slice(0, 2) !== stateCode) {
    return { ok: false, fieldErrors: { gstin: `This GSTIN is registered in state code ${s.gstin.slice(0, 2)}, but ${s.state} is ${stateCode}.` } };
  }
  if (s.pan !== s.gstin.slice(2, 12)) return { ok: false, fieldErrors: { pan: `PAN must match characters 3–12 of the GSTIN (${s.gstin.slice(2, 12)}).` } };

  const data = { ...s, stateCode };
  const result = await attempt(() =>
    inTx(async (tx) => {
      const before = await tx.companySettings.findUnique({ where: { id: 1 } });
      await tx.companySettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
      const changed = Object.fromEntries(
        Object.entries(data).flatMap(([k, v]) => {
          const was = before?.[k as keyof typeof before];
          return String(was ?? "") === String(v ?? "") ? [] : [[k, { from: was == null ? null : String(was), to: v }]];
        }),
      );
      await audit(tx, ctx, "COMPANY_SETTINGS_SAVED", "CompanySettings", "1", { changes: changed });
      return { ok: true as const };
    }),
  );
  if (!result.ok) return result;
  revalidatePath("/settings/company");
  revalidatePath("/accounts", "layout");
  return { ok: true, message: "Company settings saved." };
}

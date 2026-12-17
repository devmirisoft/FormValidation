import type { Prisma } from "@/src/generated/prisma/client";

export type Series = "QT" | "PI";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Indian financial year (April–March, IST) of a moment: 16 Dec 2026 → "2026-27", 10 Mar 2027 → "2026-27". */
export function financialYear(at: Date): string {
  const ist = new Date(at.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export const formatDocumentNumber = (series: Series, fy: string, n: number) => `${series}/${fy}/${String(n).padStart(4, "0")}`;

/**
 * Next number in the series for the current financial year: QT/2026-27/0001. The upsert takes a row lock held
 * until the caller's transaction ends, so concurrent documents never share a number and a rollback frees it.
 */
export async function nextDocumentNumber(tx: Prisma.TransactionClient, series: Series, at = new Date()): Promise<string> {
  const fy = financialYear(at);
  const [{ last }] = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "DocumentCounter" ("series", "fy", "last") VALUES (${series}, ${fy}, 1)
    ON CONFLICT ("series", "fy") DO UPDATE SET "last" = "DocumentCounter"."last" + 1
    RETURNING "last"`;
  return formatDocumentNumber(series, fy, Number(last));
}

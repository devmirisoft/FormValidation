import type { Prisma } from "@/src/generated/prisma/client";

export const formatDealerCode = (n: number) => `OMC-${String(n).padStart(4, "0")}`;

/**
 * Next free OMC-#### from the dealer_code_seq sequence (race-free). Skips numbers an ADMIN
 * already took by hand. Gaps after a rolled-back create are expected and harmless.
 */
export async function nextDealerCode(tx: Prisma.TransactionClient): Promise<string> {
  for (;;) {
    const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('dealer_code_seq') AS n`;
    const code = formatDealerCode(Number(n));
    if (!(await tx.dealer.findUnique({ where: { dealerCode: code }, select: { id: true } }))) return code;
  }
}

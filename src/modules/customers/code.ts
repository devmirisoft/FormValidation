import type { Prisma } from "@/src/generated/prisma/client";

export const formatCustomerCode = (n: number) => `OMC-${String(n).padStart(4, "0")}`;

/**
 * Next free OMC-#### from the customer_code_seq sequence (race-free). Skips numbers an ADMIN
 * already took by hand. Gaps after a rolled-back create are expected and harmless.
 */
export async function nextCustomerCode(tx: Prisma.TransactionClient): Promise<string> {
  for (;;) {
    const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('customer_code_seq') AS n`;
    const code = formatCustomerCode(Number(n));
    if (!(await tx.customer.findUnique({ where: { customerCode: code }, select: { id: true } }))) return code;
  }
}

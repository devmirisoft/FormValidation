import type { Prisma } from "@/src/generated/prisma/client";

export const formatProjectNumber = (n: number) => `OFV-${String(n).padStart(4, "0")}`;

/**
 * Next OFV-#### from the project_number_seq sequence. nextval is atomic, so concurrent creates never
 * get the same number. Gaps after a rolled-back create are expected and harmless.
 */
export async function nextProjectNumber(tx: Prisma.TransactionClient): Promise<string> {
  const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('project_number_seq') AS n`;
  return formatProjectNumber(Number(n));
}

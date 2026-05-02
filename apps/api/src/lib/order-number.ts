// Allocate the next order number using the Postgres sequence created in
// migrations/20260503_order_number_seq. Format: SOUQ-YYYY-NNNNNN where YYYY
// is the year at allocation time and NNNNNN is zero-padded to 6 digits.
//
// `nextval()` is race-free under concurrent transactions — that's the whole
// point of using a sequence rather than `MAX(order_number) + 1`.

import type { PrismaClient } from "@prisma/client";

interface NextRow { next: bigint }

export async function allocateOrderNumber(
  prisma: Pick<PrismaClient, "$queryRaw">,
  nowDate: Date = new Date(),
): Promise<string> {
  const rows = await prisma.$queryRaw<NextRow[]>`SELECT nextval('order_number_seq') AS next`;
  const first = rows[0];
  if (!first) throw new Error("order_number_seq returned no row");
  const n = Number(first.next);
  const year = nowDate.getUTCFullYear();
  return `SOUQ-${year}-${String(n).padStart(6, "0")}`;
}

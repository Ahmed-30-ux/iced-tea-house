import type { Prisma } from "@prisma/client";
import { effectiveMinor, fromMinor } from "@/lib/money";

/** Rebuild running balances in chronological order after inserting a backdated transaction. */
export async function recomputeLedgerBalances(tx: Prisma.TransactionClient, businessId: string) {
  const rows = await tx.financialTransaction.findMany({
    where: { businessId },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  let balanceMinor = 0;
  for (const row of rows) {
    balanceMinor += effectiveMinor(row.moneyInMinor, row.moneyIn) - effectiveMinor(row.moneyOutMinor, row.moneyOut);
    if (row.balanceMinor !== balanceMinor || Math.round(row.balance * 100) !== balanceMinor) {
      await tx.financialTransaction.update({
        where: { id: row.id },
        data: { balanceMinor, balance: fromMinor(balanceMinor) },
      });
    }
  }
}

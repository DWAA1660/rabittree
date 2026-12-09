import type { Transaction } from '@rabbittree/shared';
import { filterLedgerRows, ledgerTotals, NO_LEDGER_FILTERS } from './ledgerReport';

export type ProfitabilityPeriod = { start: string; end: string };

type ProfitabilityRow = {
  animalId: string | null;
  animalName: string | null;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
};

export function breederProfitability(transactions: Transaction[], period: ProfitabilityPeriod) {
  const ledgerRows = filterLedgerRows(transactions, { ...NO_LEDGER_FILTERS, ...period });
  const buckets = new Map<string | null, ProfitabilityRow>();

  for (const transaction of ledgerRows) {
    const animalId = transaction.rabbitId || null;
    const bucket = buckets.get(animalId) ?? {
      animalId, animalName: transaction.rabbitName || null, incomeCents: 0, expenseCents: 0, netCents: 0,
    };
    if (!bucket.animalName && transaction.rabbitName) bucket.animalName = transaction.rabbitName;
    if (transaction.type === 'income') bucket.incomeCents += transaction.amountCents;
    else if (transaction.type === 'expense') bucket.expenseCents += transaction.amountCents;
    bucket.netCents = bucket.incomeCents - bucket.expenseCents;
    buckets.set(animalId, bucket);
  }

  const rows = Array.from(buckets.values()).sort((first, second) => {
    if (first.animalId === null) return 1;
    if (second.animalId === null) return -1;
    return second.netCents - first.netCents || (first.animalName || '').localeCompare(second.animalName || '');
  });
  return { rows, totals: ledgerTotals(ledgerRows), count: ledgerRows.length };
}

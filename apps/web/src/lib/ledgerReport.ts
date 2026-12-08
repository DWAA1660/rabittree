import type { Transaction } from '@rabbittree/shared';

export type LedgerFilters = {
  start: string;
  end: string;
  query: string;
  type: '' | Transaction['type'];
  category: string;
  rabbitId: string;
};

export const NO_LEDGER_FILTERS: LedgerFilters = { start: '', end: '', query: '', type: '', category: '', rabbitId: '' };

export function filterLedgerRows<T extends Transaction>(rows: T[], filters: LedgerFilters): T[] {
  const query = filters.query.trim().toLowerCase();
  return rows.filter((row) =>
    (!filters.start || row.date >= filters.start)
    && (!filters.end || row.date <= filters.end)
    && (!filters.type || row.type === filters.type)
    && (!filters.category || row.category === filters.category)
    && (!filters.rabbitId || (filters.rabbitId === 'unlinked' ? !row.rabbitId : row.rabbitId === filters.rabbitId))
    && (!query || [row.description, row.category, row.rabbitName, row.contactName, row.litterCode, row.date]
      .some((value) => value?.toLowerCase().includes(query))));
}

export function ledgerTotals(rows: Transaction[]) {
  let incomeCents = 0;
  let expenseCents = 0;
  for (const row of rows) {
    if (row.type === 'income') incomeCents += row.amountCents;
    else if (row.type === 'expense') expenseCents += row.amountCents;
  }
  return { incomeCents, expenseCents, netCents: incomeCents - expenseCents };
}

function csvText(value: string | undefined | null) {
  const text = value ?? '';
  // Quote delimiters/newlines and avoid treating user-supplied text as spreadsheet formulas.
  const safe = /^(?:\s*[=+\-@]|[\t\r\n])/u.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function ledgerCsv(rows: Transaction[], currency: string) {
  return [
    'Date,Type,Category,Description,Animal,Litter,Contact,Amount,Currency',
    ...rows.map((row) => [
      csvText(row.date), csvText(row.type), csvText(row.category), csvText(row.description), csvText(row.rabbitName),
      csvText(row.litterCode), csvText(row.contactName), (row.amountCents / 100).toFixed(2), csvText(currency),
    ].join(',')),
  ].join('\r\n') + '\r\n';
}

import { describe, expect, it } from 'vitest';
import type { Transaction } from '@rabbittree/shared';
import { filterLedgerRows, ledgerCsv, ledgerTotals, NO_LEDGER_FILTERS } from './ledgerReport';

function row(id: string, fields: Partial<Transaction> = {}): Transaction {
  return {
    id, userId: 'fixture', type: 'expense', category: 'Feed', amountCents: 1105, date: '2026-02-01',
    description: 'Pellets', rabbitId: 'oak', rabbitName: 'Oak', litterId: null, contactId: null,
    createdAt: '2026-02-01T00:00:00Z', ...fields,
  };
}

describe('filtered Finance Ledger CSV', () => {
  it('applies all filters to the same selected rows and totals income/expense separately', () => {
    const fixtures = [
      row('match'),
      row('match-end', { date: '2026-02-28', description: 'Hay', contactName: 'PELLETS SUPPLY' }),
      row('outside-date', { date: '2026-03-01' }),
      row('outside-category', { category: 'Medical' }),
      row('outside-animal', { rabbitId: 'ash' }),
      row('outside-type', { type: 'income' }),
      row('outside-search', { description: 'Hay' }),
    ];
    const filtered = filterLedgerRows(fixtures, {
      start: '2026-02-01', end: '2026-02-28', query: 'pellets', type: 'expense', category: 'Feed', rabbitId: 'oak',
    });
    expect(filtered.map((item) => item.id)).toEqual(['match', 'match-end']);
    expect(ledgerTotals(filtered)).toEqual({ incomeCents: 0, expenseCents: 2210, netCents: -2210 });
    expect(ledgerTotals([row('pay', { type: 'income', amountCents: 1500 }), fixtures[0]]))
      .toEqual({ incomeCents: 1500, expenseCents: 1105, netCents: 395 });
    expect(filterLedgerRows([...fixtures, row('unlinked', { rabbitId: null })], { ...NO_LEDGER_FILTERS, rabbitId: 'unlinked' })
      .map((item) => item.id)).toEqual(['unlinked']);
  });

  it('writes only selected rows, escapes CSV punctuation, and does not export executable spreadsheet formulas', () => {
    const filtered = filterLedgerRows([
      row('keep', { description: '  =unsafe("test")' }),
      row('exclude', { description: 'do not export', date: '2026-03-01' }),
      row('keep-2', { description: 'Second, with "quotes"' }),
    ], { ...NO_LEDGER_FILTERS, end: '2026-02-28' });
    expect(ledgerCsv(filtered, 'CAD')).toBe(
      'Date,Type,Category,Description,Animal,Litter,Contact,Amount,Currency\r\n' +
      `"2026-02-01","expense","Feed","'  =unsafe(""test"")","Oak","","",11.05,"CAD"\r\n` +
      '"2026-02-01","expense","Feed","Second, with ""quotes""","Oak","","",11.05,"CAD"\r\n',
    );
  });
});

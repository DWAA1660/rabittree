import type { Transaction } from '@rabbittree/shared';
import { describe, expect, test } from 'vitest';
import { breederProfitability } from './breederProfitability';
import { filterLedgerRows, ledgerTotals, NO_LEDGER_FILTERS } from './ledgerReport';

const row = (date: string, type: Transaction['type'], amountCents: number, animal?: string) => ({
  date, type, amountCents, rabbitId: animal ?? null, rabbitName: animal ? `Animal ${animal}` : '',
} as Transaction);

describe('breeder profitability', () => {
  const transactions = [
    row('2027-04-30', 'income', 99900, 'A'),
    row('2027-05-01', 'income', 2500, 'A'),
    row('2027-05-12', 'expense', 725, 'A'),
    row('2027-05-18', 'income', 300),
    row('2027-05-31', 'expense', 450),
    row('2027-06-01', 'expense', 900, 'B'),
  ];

  test('includes both date boundaries and reconciles assigned and unassigned rows to the same ledger period', () => {
    const period = { start: '2027-05-01', end: '2027-05-31' };
    const report = breederProfitability(transactions, period);
    expect(report.count).toBe(4);
    expect(report.rows).toEqual([
      { animalId: 'A', animalName: 'Animal A', incomeCents: 2500, expenseCents: 725, netCents: 1775 },
      { animalId: null, animalName: null, incomeCents: 300, expenseCents: 450, netCents: -150 },
    ]);
    expect(report.totals).toEqual(ledgerTotals(filterLedgerRows(transactions, { ...NO_LEDGER_FILTERS, ...period })));
    expect(report.totals).toEqual({ incomeCents: 2800, expenseCents: 1175, netCents: 1625 });
  });

  test('supports open-ended and zero-result periods without inventing an unassigned row', () => {
    expect(breederProfitability(transactions, { start: '2027-06-01', end: '' }).rows.map(row => row.animalId)).toEqual(['B']);
    expect(breederProfitability(transactions, { start: '', end: '2027-04-01' })).toEqual({
      rows: [], totals: { incomeCents: 0, expenseCents: 0, netCents: 0 }, count: 0,
    });
  });
});

import { describe, expect, test } from 'vitest';
import { ledgerAmountInput, parseLedgerAmount } from './ledgerAmount';

describe('ledger decimal amount input', () => {
  test.each([
    ['0.29', 29], ['1.01', 101], ['.5', 50], ['2,5', 250], ['001.', 100],
    ['12345678901.29', 1234567890129], ['90071992547409.91', Number.MAX_SAFE_INTEGER],
  ])('parses %s into exact integer cents', (input, cents) => {
    expect(parseLedgerAmount(input)).toBe(cents);
    expect(parseLedgerAmount(ledgerAmountInput(cents))).toBe(cents);
  });

  test.each([
    '0.005', '1.005', '1.230', '90071992547409.92', '99999999999999999999999999',
    '1e2', '1,234.56', '0.00', '-2', '.', ',', '',
  ])('rejects invalid or inexact amount %s instead of rounding', (input) => {
    expect(parseLedgerAmount(input)).toBeNull();
  });
});

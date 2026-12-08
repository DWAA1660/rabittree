import { expect, it } from 'vitest';
import { cageSanitation } from './cageSanitation.js';

it('compares calendar dates across month rollover without timezone conversion', () => {
  expect(cageSanitation('2026-02-27', 2, '2026-03-01')).toEqual({ status: 'due', due: '2026-03-01' });
  expect(cageSanitation('2026-02-27', 2, '2026-03-02').status).toBe('overdue');
  expect(cageSanitation('2026-02-27', 2, '2026-02-28').status).toBe('upcoming');
  expect(cageSanitation(null, 14, '2026-03-01')).toEqual({ status: 'unlogged', due: null });
});

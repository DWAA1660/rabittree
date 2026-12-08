import { describe, expect, it } from 'vitest';
import { handoffPayment, parseHandoffCents } from './handoffPayments.js';

describe('handoff payments', () => {
  it('converts decimal money without rounding bad or too precise input', () => {
    expect(parseHandoffCents('23.17')).toBe(2317);
    expect(parseHandoffCents('.05')).toBe(5);
    expect(parseHandoffCents('')).toBe(0);
    for (const invalid of ['-1', '1.005', '1e3', 'Infinity', '9007199254740992']) {
      expect(parseHandoffCents(invalid)).toBeNaN();
    }
  });

  it('separates remaining balance and explicitly accepted credit', () => {
    expect(handoffPayment(1500, 0)).toMatchObject({ balanceCents: 1500, creditCents: 0 });
    expect(handoffPayment(1500, 1500)).toMatchObject({ balanceCents: 0, creditCents: 0 });
    expect(handoffPayment(1500, 2000)).toMatchObject({ balanceCents: 0, creditCents: 500, creditError: expect.stringContaining('exceeds') });
    expect(handoffPayment(1500, 2000, true)).toMatchObject({ balanceCents: 0, creditCents: 500, creditError: '' });
  });
});

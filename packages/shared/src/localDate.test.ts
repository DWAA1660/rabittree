import { describe, expect, it } from 'vitest';
import { localDateKey } from './localDate.js';

describe('localDateKey', () => {
  it('keeps local evening on the current day after UTC midnight', () => {
    const date = new Date('2026-12-08T03:30:00Z');
    expect(localDateKey(date, 'America/Denver')).toBe('2026-12-07');
    expect(localDateKey(date, 'Pacific/Auckland')).toBe('2026-12-08');
  });

  it('honors timezone offsets on both sides of a DST transition', () => {
    const before = new Date('2026-03-08T06:30:00Z');
    const after = new Date('2026-03-09T06:30:00Z');
    expect(localDateKey(before, 'America/Denver')).toBe('2026-03-07');
    expect(localDateKey(after, 'America/Denver')).toBe('2026-03-09');
  });

  it('matches the calendar fields of the viewer without a timezone override', () => {
    const local = new Date(2026, 0, 2, 23, 45);
    expect(localDateKey(local)).toBe('2026-01-02');
  });
});

import { describe, expect, it } from 'vitest';
import { batchWeightDraftKey, batchWeightUnit, parseBatchWeight, readBatchWeightDraft, writeBatchWeightDraft } from './batchWeights';

describe('pen-side batch weighing', () => {
  it('uses one unit for the whole batch and keeps decimal precision', () => {
    expect(batchWeightUnit('lbs_oz')).toBe('oz');
    expect(batchWeightUnit('kg')).toBe('kg');
    expect(parseBatchWeight('1,5', 'oz')).toBeCloseTo(42.5242846875, 10);
    expect(parseBatchWeight('.125', 'kg')).toBe(125);
    expect(parseBatchWeight('2.5', 'g')).toBe(2.5);
    expect(parseBatchWeight('1', 'lbs')).toBeCloseTo(453.59237, 8);
    for (const value of ['', '0', '-2', '7 oz', '1e3', '4,4,2']) expect(parseBatchWeight(value, 'oz')).toBeNull();
  });

  it('restores partial entries and active kit only for the matching account and litter', () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); } };
    const empty = { unit: 'oz' as const, date: '2027-01-01', activeKitId: 'kit_1', values: {} };
    const draft = { unit: 'g' as const, date: '2027-01-07', activeKitId: 'kit_2', values: { kit_1: '12.3', kit_2: '5.' } };
    const key = batchWeightDraftKey('account-a', 'litter-a');
    expect(writeBatchWeightDraft(storage, key, draft)).toBe(true);
    expect(readBatchWeightDraft(storage, key, empty)).toEqual(draft);
    expect(readBatchWeightDraft(storage, batchWeightDraftKey('account-b', 'litter-a'), empty)).toEqual(empty);
    expect(readBatchWeightDraft(storage, batchWeightDraftKey('account-a', 'litter-b'), empty)).toEqual(empty);
    expect(writeBatchWeightDraft(storage, key, null)).toBe(true);
    expect(readBatchWeightDraft(storage, key, empty)).toEqual(empty);
  });
});

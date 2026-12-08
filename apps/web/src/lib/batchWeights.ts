import { lbsOzToGramsExact, type WeightUnit } from '@rabbittree/shared';

export type BatchWeightUnit = Exclude<WeightUnit, 'lbs_oz'>;
export const BATCH_WEIGHT_UNITS: Array<{ id: BatchWeightUnit; label: string }> = [
  { id: 'oz', label: 'Ounces (oz)' }, { id: 'g', label: 'Grams (g)' },
  { id: 'lbs', label: 'Pounds (lb)' }, { id: 'kg', label: 'Kilograms (kg)' },
];
export interface BatchWeightDraft {
  unit: BatchWeightUnit;
  date: string;
  values: Record<string, string>;
  activeKitId: string;
}

export function batchWeightUnit(unit?: WeightUnit): BatchWeightUnit {
  return unit && unit !== 'lbs_oz' ? unit : 'oz';
}

export function parseBatchWeight(value: string, unit: BatchWeightUnit): number | null {
  const raw = value.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) return null;
  const weight = Number(raw);
  const grams = unit === 'g' ? weight : unit === 'kg' ? weight * 1000
    : unit === 'lbs' ? lbsOzToGramsExact(weight) : lbsOzToGramsExact(0, weight);
  return Number.isFinite(grams) && grams > 0 ? grams : null;
}

export function batchWeightDraftKey(account: string, litterId: string): string {
  return 'rabbittree:batch-weights:v1:' + JSON.stringify([account, litterId]);
}

export function readBatchWeightDraft(
  storage: Pick<Storage, 'getItem'>, key: string, fallback: BatchWeightDraft,
): BatchWeightDraft {
  try {
    const stored = JSON.parse(storage.getItem(key) ?? 'null') as Partial<BatchWeightDraft> | null;
    if (!stored || !BATCH_WEIGHT_UNITS.some(({ id }) => id === stored.unit)) return fallback;
    const values = Object.fromEntries(Object.entries(stored.values ?? {})
      .filter(([id, value]) => /^[\w-]+$/.test(id) && typeof value === 'string' && value.length <= 20));
    return {
      unit: stored.unit!,
      date: typeof stored.date === 'string' ? stored.date : fallback.date,
      activeKitId: typeof stored.activeKitId === 'string' ? stored.activeKitId : fallback.activeKitId,
      values,
    };
  } catch {
    return fallback;
  }
}

export function writeBatchWeightDraft(
  storage: Pick<Storage, 'setItem' | 'removeItem'>, key: string, draft: BatchWeightDraft | null,
): boolean {
  try {
    if (draft) storage.setItem(key, JSON.stringify(draft));
    else storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

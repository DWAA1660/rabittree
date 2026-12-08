export const DEFAULT_SANITATION_INTERVAL_DAYS = 14;

export function isSanitationInterval(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 365;
}

export function isSanitationDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function cageSanitation(last: string | null, interval: number, today: string) {
  const cleanDay = last?.slice(0, 10);
  if (!isSanitationDate(cleanDay)) return { status: 'unlogged', due: null } as const;
  const date = new Date(cleanDay + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + (isSanitationInterval(interval) ? interval : DEFAULT_SANITATION_INTERVAL_DAYS));
  const due = date.toISOString().slice(0, 10);
  return { due, status: due < today ? 'overdue' : due === today ? 'due' : 'upcoming' } as const;
}

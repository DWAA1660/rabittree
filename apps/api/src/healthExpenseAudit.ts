import { z } from 'zod';

const expenseState = z.object({ amountCents: z.number().finite(), date: z.string(), description: z.string() });
const expenseHistoryEntry = z.object({ changedAt: z.string(), before: expenseState, after: expenseState });

export function readExpenseHistory(raw: string) {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.flatMap((entry) => {
        const result = expenseHistoryEntry.safeParse(entry);
        return result.success ? [result.data] : [];
      });
    }
  } catch {
    // Invalid historic data should not make the ledger unavailable.
  }
  return [];
}

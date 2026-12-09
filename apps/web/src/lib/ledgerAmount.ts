/** Parse a user-entered decimal without multiplying a floating-point amount by 100. */
export function parseLedgerAmount(input: string): number | null {
  const match = /^(?:(\d+)(?:[.,](\d{0,2}))?|[.,](\d{1,2}))$/.exec(input.trim());
  if (!match) return null;
  const [, major = '0', fraction, fractionOnly] = match;
  const cents = Number(major + (fraction ?? fractionOnly ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

/** Preserve exact cents when putting an existing entry back into an editable input. */
export function ledgerAmountInput(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents <= 0) return '';
  const digits = String(cents).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

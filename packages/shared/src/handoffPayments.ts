export function parseHandoffCents(raw: string): number {
  const amount = raw.trim();
  if (!amount) return 0;
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(amount)) return NaN;
  const [whole, fraction = ''] = amount.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : NaN;
}

export function handoffPayment(priceCents: number, depositCents: number, allowCredit = false) {
  const priceError = !Number.isSafeInteger(priceCents) || priceCents < 0
    ? 'Enter a non-negative price with no more than two decimal places.' : '';
  const depositError = !Number.isSafeInteger(depositCents) || depositCents < 0
    ? 'Enter a non-negative deposit with no more than two decimal places.' : '';
  const amountsValid = !priceError && !depositError;
  const creditCents = amountsValid ? Math.max(depositCents - priceCents, 0) : 0;
  const balanceCents = amountsValid ? Math.max(priceCents - depositCents, 0) : 0;
  const creditError = creditCents && !allowCredit ? 'The deposit exceeds the price. Correct the amount or confirm the difference as credit.' : '';
  return { priceError, depositError, creditError, creditCents, balanceCents };
}

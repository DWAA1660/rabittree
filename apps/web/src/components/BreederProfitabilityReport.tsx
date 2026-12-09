import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { formatCurrency, type Transaction } from '@rabbittree/shared';
import { breederProfitability, type ProfitabilityPeriod } from '../lib/breederProfitability';

const ALL_DATES: ProfitabilityPeriod = { start: '', end: '' };

export function BreederProfitabilityReport({ transactions, currency, period, setPeriod, openLedger, available }: {
  transactions: Transaction[];
  currency: string;
  period: ProfitabilityPeriod;
  setPeriod: (period: ProfitabilityPeriod) => void;
  openLedger: () => void;
  available: boolean;
}) {
  const invalid = Boolean(period.start && period.end && period.start > period.end);
  const report = useMemo(() => breederProfitability(transactions, period), [transactions, period]);
  const currencyText = (cents: number) => formatCurrency(cents, currency);

  return (
    <section aria-labelledby="breeder-profitability-title" className="space-y-4 rounded-2xl border border-[#E5E2D8] bg-white p-5">
      <h2 id="breeder-profitability-title" className="font-bold text-base">Per-Breeder Profitability Breakdown</h2>
      <p className="text-sm text-stone-600">
        Dates are inclusive. Unassigned amounts have no animal linked; they still count in the period total.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-stone-700">
          Profitability start date
          <input type="date" value={period.start} aria-invalid={invalid} aria-describedby={invalid ? 'profitability-date-error' : undefined}
            onChange={(event) => setPeriod({ ...period, start: event.target.value })}
            className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm" />
        </label>
        <label className="text-xs font-semibold text-stone-700">
          Profitability end date
          <input type="date" value={period.end} aria-invalid={invalid} aria-describedby={invalid ? 'profitability-date-error' : undefined}
            onChange={(event) => setPeriod({ ...period, end: event.target.value })}
            className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm" />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="workspace-button" onClick={() => setPeriod(ALL_DATES)}>Clear profitability dates</button>
        <button type="button" className="workspace-button" disabled={invalid || !available} onClick={openLedger}>Compare in ledger (dates only)</button>
      </div>
      {invalid && <p id="profitability-date-error" role="alert" className="text-sm text-rose-800">Start date cannot be after end date.</p>}
      {!invalid && available && report.count === 0 && <p role="status" className="text-sm text-stone-600">No transactions in this period.</p>}
      {!invalid && available && report.count > 0 && (
        <div role="region" aria-label="Profitability amounts" tabIndex={0} className="overflow-x-auto rounded-lg border border-stone-200">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">Income, expenses and net by animal</caption>
            <thead className="bg-stone-50 text-stone-700">
              <tr>
                <th scope="col" className="px-2.5 py-2 text-left">Animal</th>
                <th scope="col" className="px-2.5 py-2 text-right">Income</th>
                <th scope="col" className="px-2.5 py-2 text-right">Expenses</th>
                <th scope="col" className="px-2.5 py-2 text-right">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {report.rows.map(({ animalId, animalName, incomeCents, expenseCents, netCents }) => (
                <tr key={animalId ?? 'unassigned'}>
                  <th scope="row" className="px-2.5 py-2 text-left font-medium">
                    {animalId && animalName ? <Link className="text-[#1B4332] underline" to={`/rabbits/${animalId}`}>{animalName}</Link> :
                      animalId ? 'Unavailable animal' : 'Unassigned'}
                  </th>
                  <td className="whitespace-nowrap px-2.5 py-2 text-right">{currencyText(incomeCents)}</td>
                  <td className="whitespace-nowrap px-2.5 py-2 text-right">{currencyText(expenseCents)}</td>
                  <td className="whitespace-nowrap px-2.5 py-2 text-right">{currencyText(netCents)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-stone-200 bg-stone-50 font-semibold">
              <tr>
                <th scope="row" className="px-2.5 py-2 text-left">Period total</th>
                <td className="whitespace-nowrap px-2.5 py-2 text-right">{currencyText(report.totals.incomeCents)}</td>
                <td className="whitespace-nowrap px-2.5 py-2 text-right">{currencyText(report.totals.expenseCents)}</td>
                <td className="whitespace-nowrap px-2.5 py-2 text-right">{currencyText(report.totals.netCents)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

import { usePrintPage } from '../lib/printPage';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Printer, Trophy } from 'lucide-react';
import { addDays, formatCurrency, formatWeight, localDateKey } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

type ReportPeriod = { start: string; end: string };

interface ProductionReport {
  period?: { start: string | null; end: string | null };
  overview: {
    totalLitters: number;
    totalKitsBornAlive: number;
    totalKitsBornDead: number;
    avgLitterSize: number;
  };
  breederLeaderboard: Array<{
    rabbitId: string;
    name: string;
    tattoo: string;
    sex: string;
    breed: string;
    status: string;
    totalLitters: number;
    kindledLitters: number;
    totalBornAlive: number;
    totalBornDead: number;
    avgBornAlive: number;
    survivalPercent: number | null;
    avgKitWeightGrams: number | null;
    netCents: number;
  }>;
  harvest: {
    butcheredCount: number;
    weighedHarvestCount: number;
    totalLiveGrams: number;
    totalDressedGrams: number;
    avgDressOutPercent: number | null;
  };
  herdByBreed: Array<{ breed: string; active: number; bucks: number; does: number; forSale: number }>;
}

export function ReportsPage() {
  const { openPrint, printing, printError, printStatus } = usePrintPage('RabbitTree barn report');
  const { settings } = useAuth();
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error' } | { status: 'ready'; report: ProductionReport }>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [period, setPeriod] = useState<ReportPeriod>({ start: '', end: '' });
  const [draft, setDraft] = useState(period);
  const [rangeError, setRangeError] = useState('');
  const today = localDateKey(undefined, settings?.timeZone ?? undefined);

  function applyPeriod(next: ReportPeriod) {
    if (next.start && next.end && next.start > next.end) {
      setRangeError('The start date must come before or match the end date.');
      return;
    }
    setRangeError('');
    setDraft(next);
    setPeriod(next);
    setState({ status: 'loading' });
  }
  const [sexFilter, setSexFilter] = useState<'all' | 'doe' | 'buck'>('all');

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (period.start) params.set('start', period.start);
    if (period.end) params.set('end', period.end);
    void apiFetch<ProductionReport>(`/reports/production${params.size ? `?${params}` : ''}`, { signal: controller.signal })
      .then((report) => {
        if (!report?.overview || !report.harvest || !Array.isArray(report.breederLeaderboard) || !Array.isArray(report.herdByBreed)) {
          throw new Error('Invalid production report.');
        }
        if (!cancelled) setState({ status: 'ready', report });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error' });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [attempt, period]);

  const report = state.status === 'ready' ? state.report : null;
  const activePeriod = report?.period ?? period;
  const periodLabel = activePeriod.start && activePeriod.end
    ? `${activePeriod.start} through ${activePeriod.end}`
    : activePeriod.start ? `From ${activePeriod.start}` : activePeriod.end ? `Through ${activePeriod.end}` : 'All dates';
  const leaders = report?.breederLeaderboard.filter((b) => sexFilter === 'all' || b.sex === sexFilter) ?? [];
  const noProduction = report && !report.overview.totalLitters && !report.breederLeaderboard.length;

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Production Reports</h1>
          <p className="text-sm text-stone-600">
            Breeder performance rankings, kit survival metrics, meat dress-out yield, and printable barn summary.
          </p>
        </div>
        <button
          type="button"
          disabled={!report || printing}
          onClick={() => void openPrint()}
          className="disabled:opacity-50 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer self-start"
        >
          <Printer className="w-4 h-4" /> Print Barn Report
        </button>
      </div>

      {printError && <p role="alert" className="no-print text-sm text-red-700">{printError}</p>}
      {printStatus && <p role="status" className="no-print text-sm text-stone-600">{printStatus}</p>}

      <form onSubmit={(event) => { event.preventDefault(); applyPeriod({ ...draft }); }} className="no-print rounded-2xl border border-stone-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="mr-2 text-sm">Reporting period</strong>
          <button type="button" className="workspace-button" onClick={() => applyPeriod({ start: '', end: '' })}>All dates</button>
          <button type="button" className="workspace-button" onClick={() => applyPeriod({ start: addDays(today, -29), end: today })}>Last 30 days</button>
          <button type="button" className="workspace-button" onClick={() => applyPeriod({ start: `${today.slice(0, 4)}-01-01`, end: today })}>This year</button>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium">Start date
            <input type="date" value={draft.start} aria-invalid={Boolean(rangeError)} aria-describedby={rangeError ? 'report-range-error' : undefined}
              onChange={(event) => { setDraft({ ...draft, start: event.target.value }); setRangeError(''); }} className="block rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <label className="text-sm font-medium">End date
            <input type="date" value={draft.end} aria-invalid={Boolean(rangeError)} aria-describedby={rangeError ? 'report-range-error' : undefined}
              onChange={(event) => { setDraft({ ...draft, end: event.target.value }); setRangeError(''); }} className="block rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <button type="submit" className="workspace-button">Apply dates</button>
        </div>
        {rangeError && <p id="report-range-error" role="alert" className="text-sm text-red-700">{rangeError}</p>}
      </form>
      <p className="no-print text-sm font-semibold">Active range: {periodLabel}</p>
      {state.status === 'loading' && <p role="status" className="text-sm text-stone-600">Generating rabbitry production report…</p>}
      {state.status === 'error' && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-red-700">Could not load the production report. Check your connection and try again.</p>
          <button type="button" className="workspace-button" onClick={() => { setState({ status: 'loading' }); setAttempt((value) => value + 1); }}>Retry report</button>
        </div>
      )}
      {report && <>
      {/* Print Header */}
      <div className="hidden print:block border-b-2 border-[#1B4332] pb-2">
        <div className="text-xl font-bold">{settings?.name} — Production &amp; Harvest Summary Report</div>
        <div className="text-xs text-stone-600">Reporting period: {periodLabel} • Generated {today}</div>
      </div>

      {noProduction && <p className="text-sm text-stone-600">No production records in this period. <Link to="/rabbits" className="underline">Open herd</Link></p>}
      <p className="text-xs text-stone-600">Litters are grouped by kindling date, or breeding date if not kindled. Harvest, survival, and weight use the latest results for those litters. Net ROI uses transactions dated in the period.</p>

      {/* Top Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0 [overflow-wrap:anywhere]">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500">Total Litters</div>
          <div className="text-xl sm:text-2xl font-bold text-[#1C241E] mt-1">{report.overview.totalLitters}</div>
          <div className="text-[11px] sm:text-xs text-stone-500 mt-0.5">Avg {report.overview.avgLitterSize} alive / litter</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0 [overflow-wrap:anywhere]">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500">Total Kits Born</div>
          <div className="text-xl sm:text-2xl font-bold text-[#1C241E] mt-1">{report.overview.totalKitsBornAlive}</div>
          <div className="text-[11px] sm:text-xs text-stone-500 mt-0.5">{report.overview.totalKitsBornDead} stillborn</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0 [overflow-wrap:anywhere]">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500">Meat Harvested</div>
          <div className="text-xl sm:text-2xl font-bold text-[#1B4332] mt-1">
            {report.harvest.totalDressedGrams > 0
              ? formatWeight(report.harvest.totalDressedGrams, settings?.weightUnit)
              : `${report.harvest.butcheredCount} fryers`}
          </div>
          <div className="text-[11px] sm:text-xs text-stone-500 mt-0.5">
            {report.harvest.butcheredCount} processed ({report.harvest.weighedHarvestCount} weighed)
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0 [overflow-wrap:anywhere]">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500">Avg Dress-Out %</div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-700 mt-1">
            {report.harvest.avgDressOutPercent !== null ? `${report.harvest.avgDressOutPercent}%` : '—'}
          </div>
          <div className="text-[11px] sm:text-xs text-stone-500 mt-0.5">Target: 55%–62%</div>
        </div>
      </div>

      {/* Breeder Production Leaderboard */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 max-w-full items-center gap-2 font-bold text-base text-[#1C241E]">
            <Trophy className="w-4 h-4 shrink-0 text-amber-600" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">Doe &amp; Buck Production Leaderboard</span>
          </div>
          <div role="group" aria-label="Filter breeder leaderboard" className="no-print inline-flex min-w-0 max-w-full flex-wrap bg-stone-100 rounded-xl p-0.5 text-xs font-bold">
            {(['all', 'doe', 'buck'] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={sexFilter === s}
                onClick={() => setSexFilter(s)}
                className={`min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere] px-3 py-1 rounded-lg capitalize cursor-pointer ${
                  sexFilter === s ? 'bg-white text-[#1B4332] shadow-2xs' : 'text-stone-600'
                }`}
              >
                {s === 'all' ? 'All Breeders' : `${s}s`}
              </button>
            ))}
          </div>
        </div>

        {leaders.length === 0 ? (
          <p className="text-sm text-stone-500 py-6 text-center">
            Record litters and link transactions to rabbits to see breeder performance comparisons here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-stone-500 border-b border-stone-200">
                <tr>
                  <th className="py-2 pr-3">Breeder</th>
                  <th className="py-2 pr-3">Breed</th>
                  <th className="py-2 pr-3 text-right">Litters</th>
                  <th className="py-2 pr-3 text-right">Born Alive</th>
                  <th className="py-2 pr-3 text-right">Avg / Litter</th>
                  <th className="py-2 pr-3 text-right">Survival %</th>
                  <th className="py-2 pr-3 text-right">Avg Kit Wt</th>
                  <th className="py-2 text-right">Net ROI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {leaders.map((b) => (
                  <tr key={b.rabbitId} className="hover:bg-stone-50">
                    <td className="py-3 pr-3 font-semibold">
                      <Link to={`/rabbits/${b.rabbitId}`} className="text-[#1B4332] hover:underline">
                        {b.name}
                      </Link>
                      {b.tattoo && <span className="ml-1.5 text-[11px] font-mono text-stone-400">#{b.tattoo}</span>}
                    </td>
                    <td className="py-3 pr-3 text-xs text-stone-600">{b.breed || '—'}</td>
                    <td className="py-3 pr-3 text-right font-medium">{b.totalLitters}</td>
                    <td className="py-3 pr-3 text-right font-bold">{b.totalBornAlive}</td>
                    <td className="py-3 pr-3 text-right">{b.avgBornAlive}</td>
                    <td className="py-3 pr-3 text-right font-semibold">
                      {b.survivalPercent !== null ? (
                        <span className={b.survivalPercent >= 85 ? 'text-emerald-700' : 'text-amber-700'}>
                          {b.survivalPercent}%
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 pr-3 text-right text-xs">
                      {formatWeight(b.avgKitWeightGrams, settings?.weightUnit)}
                    </td>
                    <td className={`py-3 text-right font-bold ${b.netCents >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {formatCurrency(b.netCents, settings?.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Herd Composition by Breed */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3">
        <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
          <BarChart3 className="w-4 h-4 text-[#1B4332]" /> Current Herd Composition by Breed (not date-filtered)
        </div>
        {report.herdByBreed.length === 0 ? (
          <p className="text-sm text-stone-500">No active rabbits in herd yet.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {report.herdByBreed.map((h) => (
              <div key={h.breed} className="p-3.5 min-w-0 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between gap-3">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <div className="font-bold text-sm text-[#1C241E]">{h.breed}</div>
                  <div className="text-xs text-stone-500">
                    {h.bucks} Bucks • {h.does} Does • {h.forSale} For Sale
                  </div>
                </div>
                <span className="shrink-0 text-xl font-extrabold tabular-nums text-[#1B4332]">{h.active}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      </>}
    </div>
  );
}

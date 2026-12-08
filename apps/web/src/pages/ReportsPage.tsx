import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Printer, Trophy } from 'lucide-react';
import { formatCurrency, formatWeight, localDateKey } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface ProductionReport {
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
  const { settings } = useAuth();
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error' } | { status: 'ready'; report: ProductionReport }>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [sexFilter, setSexFilter] = useState<'all' | 'doe' | 'buck'>('all');

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    void apiFetch<ProductionReport>('/reports/production', { signal: controller.signal })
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
  }, [attempt]);

  if (state.status === 'loading') {
    return <div role="status" className="py-12 text-center text-sm text-stone-500">Generating rabbitry production report…</div>;
  }
  if (state.status === 'error') {
    return (
      <div className="py-12 text-center space-y-3">
        <h1 className="text-2xl font-bold">Production Reports</h1>
        <p role="alert" className="text-sm text-stone-600">Could not load the production report. Check your connection and try again.</p>
        <button type="button" className="workspace-button" onClick={() => {
          setState({ status: 'loading' });
          setAttempt((value) => value + 1);
        }}>Retry report</button>
      </div>
    );
  }
  const { report } = state;
  if (!report.overview.totalLitters && !report.harvest.butcheredCount && !report.herdByBreed.length && !report.breederLeaderboard.length) {
    return (
      <div className="py-12 text-center space-y-3">
        <h1 className="text-2xl font-bold">Production Reports</h1>
        <p className="text-sm text-stone-600">There is no herd or production data to report yet.</p>
        <Link to="/rabbits" className="workspace-button">Open herd</Link>
      </div>
    );
  }

  const leaders = report.breederLeaderboard.filter((b) => sexFilter === 'all' || b.sex === sexFilter);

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
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer self-start"
        >
          <Printer className="w-4 h-4" /> Print Barn Report
        </button>
      </div>

      {/* Print Header */}
      <div className="hidden print:block border-b-2 border-[#1B4332] pb-2">
        <div className="text-xl font-bold">{settings?.name} — Production &amp; Harvest Summary Report</div>
        <div className="text-xs text-stone-600">Generated {localDateKey(undefined, settings?.timeZone ?? undefined)}</div>
      </div>

      {/* Top Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500 truncate">Total Litters</div>
          <div className="text-xl sm:text-2xl font-bold text-[#1C241E] mt-1">{report.overview.totalLitters}</div>
          <div className="text-[11px] sm:text-xs text-stone-500 mt-0.5 truncate">Avg {report.overview.avgLitterSize} alive / litter</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500 truncate">Total Kits Born</div>
          <div className="text-xl sm:text-2xl font-bold text-[#1C241E] mt-1">{report.overview.totalKitsBornAlive}</div>
          <div className="text-[11px] sm:text-xs text-stone-500 mt-0.5 truncate">{report.overview.totalKitsBornDead} stillborn</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500 truncate">Meat Harvested</div>
          <div className="text-xl sm:text-2xl font-bold text-[#1B4332] mt-1 truncate">
            {report.harvest.totalDressedGrams > 0
              ? formatWeight(report.harvest.totalDressedGrams, settings?.weightUnit)
              : `${report.harvest.butcheredCount} fryers`}
          </div>
          <div className="text-[11px] sm:text-xs text-stone-500 mt-0.5 truncate">
            {report.harvest.butcheredCount} processed ({report.harvest.weighedHarvestCount} weighed)
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500 truncate">Avg Dress-Out %</div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-700 mt-1">
            {report.harvest.avgDressOutPercent !== null ? `${report.harvest.avgDressOutPercent}%` : '—'}
          </div>
          <div className="text-[11px] sm:text-xs text-stone-500 mt-0.5 truncate">Target: 55%–62%</div>
        </div>
      </div>

      {/* Breeder Production Leaderboard */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
            <Trophy className="w-4 h-4 text-amber-600" /> Doe &amp; Buck Production Leaderboard
          </div>
          <div className="no-print inline-flex bg-stone-100 rounded-xl p-0.5 text-xs font-bold">
            {(['all', 'doe', 'buck'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setSexFilter(s)}
                className={`px-3 py-1 rounded-lg capitalize cursor-pointer ${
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
          <BarChart3 className="w-4 h-4 text-[#1B4332]" /> Active Herd Composition by Breed
        </div>
        {report.herdByBreed.length === 0 ? (
          <p className="text-sm text-stone-500">No active rabbits in herd yet.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {report.herdByBreed.map((h) => (
              <div key={h.breed} className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between">
                <div>
                  <div className="font-bold text-sm text-[#1C241E]">{h.breed}</div>
                  <div className="text-xs text-stone-500">
                    {h.bucks} Bucks • {h.does} Does • {h.forSale} For Sale
                  </div>
                </div>
                <span className="text-xl font-extrabold text-[#1B4332]">{h.active}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

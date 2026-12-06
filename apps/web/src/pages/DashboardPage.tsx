import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Baby,
  CalendarCheck,
  CheckCircle2,
  Circle,
  DollarSign,
  GitFork,
  Grid,
  Plus,
  QrCode,
  Rabbit as RabbitIcon,
  ScanLine,
  Truck,
} from 'lucide-react';
import { formatCurrency, type Litter, type Task } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface DashboardData {
  kpis: {
    activeRabbits: number;
    activeBucks: number;
    activeDoes: number;
    forSaleCount: number;
    activeLitters: number;
    growingKits: number;
    overdueTasks: number;
    dueTodayTasks: number;
    totalLegs: number;
    totalIncomeCents: number;
    totalExpenseCents: number;
    monthIncomeCents: number;
    monthExpenseCents: number;
  };
  upcomingTasks: Task[];
  activeLitters: Litter[];
  withdrawalAlerts: Array<{
    id: string;
    rabbitId: string;
    rabbitName: string;
    rabbitTattoo: string;
    medication: string;
    clearDate: string;
  }>;
}

export function DashboardPage() {
  const { settings } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      const res = await apiFetch<DashboardData>('/dashboard');
      setData(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function completeTask(taskId: string) {
    await apiFetch(`/tasks/${taskId}`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'completed' }),
    });
    load();
  }

  const today = new Date().toISOString().slice(0, 10);

  if (loading || !data) {
    return <div className="py-12 text-center text-stone-500 text-sm">Loading your barn...</div>;
  }

  const { kpis } = data;
  const netMonth = kpis.monthIncomeCents - kpis.monthExpenseCents;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[#1C241E] tracking-tight truncate">
            {settings?.name || 'My Barn'}
          </h1>
          <p className="text-xs sm:text-sm text-stone-600">
            Daily barn overview, litters &amp; kits, schedules, and financial pulse.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
          <Link
            to="/rabbits?new=1"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4 shrink-0" /> Add Rabbit
          </Link>
          <Link
            to="/litters"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#EDF6F0] hover:bg-[#D8F3DC] border border-[#B7E4C7] text-[#1B4332] text-xs sm:text-sm font-bold"
          >
            <Baby className="w-4 h-4 shrink-0" /> Litters ({kpis.activeLitters})
          </Link>
          <Link
            to="/litters?new=1"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-stone-50 border border-[#E5E2D8] text-[#1C241E] text-xs sm:text-sm font-semibold"
          >
            <Baby className="w-4 h-4 text-[#1B4332] shrink-0" /> Breed Pair
          </Link>
          <Link
            to="/ocr-import"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-stone-50 border border-[#E5E2D8] text-[#1C241E] text-xs sm:text-sm font-semibold"
          >
            <ScanLine className="w-4 h-4 text-[#1B4332] shrink-0" /> OCR / PDF
          </Link>
          <Link
            to="/deliveries"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-stone-50 border border-[#E5E2D8] text-[#1C241E] text-xs sm:text-sm font-semibold"
          >
            <Truck className="w-4 h-4 text-[#1B4332] shrink-0" /> Routes
          </Link>
          <Link
            to="/barn"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-stone-50 border border-[#E5E2D8] text-[#1C241E] text-xs sm:text-sm font-semibold"
          >
            <Grid className="w-4 h-4 text-[#1B4332] shrink-0" /> Cages &amp; Feed
          </Link>
          <Link
            to="/cage-cards"
            className="hidden sm:inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-stone-50 border border-[#E5E2D8] text-[#1C241E] text-xs sm:text-sm font-semibold"
          >
            <QrCode className="w-4 h-4 text-[#1B4332] shrink-0" /> Scan / Cards
          </Link>
        </div>
      </div>

      {/* Meat Withdrawal Alerts */}
      {data.withdrawalAlerts.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-semibold text-amber-900">Active Medication Withdrawal Alerts</div>
            <div className="mt-1 space-y-1 text-amber-800">
              {data.withdrawalAlerts.map((a) => (
                <div key={a.id}>
                  <Link to={`/rabbits/${a.rabbitId}`} className="font-semibold underline">
                    {a.rabbitName} ({a.rabbitTattoo || 'No tattoo'})
                  </Link>{' '}
                  — {a.medication} (clear after <strong>{a.clearDate}</strong>)
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Link to="/rabbits" className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 hover:border-[#1B4332] transition min-w-0">
          <div className="flex items-center justify-between text-stone-500 text-[11px] sm:text-xs font-semibold uppercase tracking-wide gap-1">
            <span className="truncate">Active Herd</span>
            <RabbitIcon className="w-4 h-4 text-[#1B4332] shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-bold text-[#1C241E]">{kpis.activeRabbits}</div>
          <div className="mt-1 text-[11px] sm:text-xs text-stone-500 truncate">
            {kpis.activeBucks}B • {kpis.activeDoes}D • {kpis.forSaleCount} Sale
          </div>
        </Link>

        <Link to="/litters" className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 hover:border-[#1B4332] transition min-w-0">
          <div className="flex items-center justify-between text-stone-500 text-[11px] sm:text-xs font-semibold uppercase tracking-wide gap-1">
            <span className="truncate">Litters &amp; Kits</span>
            <Baby className="w-4 h-4 text-[#1B4332] shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-bold text-[#1C241E]">{kpis.activeLitters}</div>
          <div className="mt-1 text-[11px] sm:text-xs text-stone-500 truncate">{kpis.growingKits} kits growing</div>
        </Link>

        <Link to="/tasks" className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 hover:border-[#1B4332] transition min-w-0">
          <div className="flex items-center justify-between text-stone-500 text-[11px] sm:text-xs font-semibold uppercase tracking-wide gap-1">
            <span className="truncate">Barn Tasks</span>
            <CalendarCheck className="w-4 h-4 text-[#1B4332] shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-bold text-[#1C241E]">
            {kpis.overdueTasks + kpis.dueTodayTasks}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-stone-500 truncate">
            {kpis.overdueTasks > 0 ? (
              <span className="text-red-600 font-semibold">{kpis.overdueTasks} overdue</span>
            ) : (
              '0 overdue'
            )}{' '}
            • {kpis.dueTodayTasks} today
          </div>
        </Link>

        <Link to="/finances" className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 hover:border-[#1B4332] transition min-w-0">
          <div className="flex items-center justify-between text-stone-500 text-[11px] sm:text-xs font-semibold uppercase tracking-wide gap-1">
            <span className="truncate">Net Profit</span>
            <DollarSign className="w-4 h-4 text-[#1B4332] shrink-0" />
          </div>
          <div
            className={`mt-1.5 text-xl sm:text-3xl font-bold truncate ${
              kpis.totalIncomeCents - kpis.totalExpenseCents >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatCurrency(kpis.totalIncomeCents - kpis.totalExpenseCents, settings?.currency)}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-stone-500 truncate">
            Month: {formatCurrency(netMonth, settings?.currency)}
          </div>
        </Link>
      </div>

      {/* Main 2-column Grid */}
      <div className="grid lg:grid-cols-5 gap-6">
        {/* Upcoming Tasks */}
        <section className="lg:col-span-3 bg-white rounded-2xl border border-[#E5E2D8] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-base text-[#1C241E]">Upcoming Barn Schedule (Next 14 Days)</h2>
            <Link to="/tasks" className="text-xs font-semibold text-[#1B4332] hover:underline">
              View all →
            </Link>
          </div>
          {data.upcomingTasks.length === 0 ? (
            <div className="py-8 text-center text-stone-500 text-sm">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              All caught up! No pending chores in the next 14 days.
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {data.upcomingTasks.map((t) => {
                const isOverdue = t.dueDate < today;
                const isToday = t.dueDate === today;
                return (
                  <div key={t.id} className="py-3 flex items-start gap-3">
                    <button
                      onClick={() => completeTask(t.id)}
                      className="mt-0.5 text-stone-400 hover:text-emerald-600 cursor-pointer"
                      title="Mark complete"
                    >
                      <Circle className="w-5 h-5" />
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-[#1C241E]">{t.title}</div>
                      {t.notes && <div className="text-xs text-stone-500 mt-0.5 truncate">{t.notes}</div>}
                    </div>
                    <span
                      className={`shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full ${
                        isOverdue
                          ? 'bg-red-100 text-red-700'
                          : isToday
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-stone-100 text-stone-600'
                      }`}
                    >
                      {isToday ? 'Today' : t.dueDate}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Active Litters & Quick Tools */}
        <section className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold text-base text-[#1C241E]">Active Litters</h2>
              <Link to="/litters" className="text-xs font-semibold text-[#1B4332] hover:underline">
                Manage →
              </Link>
            </div>
            {data.activeLitters.length === 0 ? (
              <p className="text-sm text-stone-500 py-4 text-center">No active breedings or litters yet.</p>
            ) : (
              <div className="space-y-3">
                {data.activeLitters.map((l) => (
                  <Link
                    key={l.id}
                    to={`/litters/${l.id}`}
                    className="block p-3 rounded-xl border border-stone-200 hover:border-[#1B4332] transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm text-[#1C241E]">
                        {l.code} • {l.breed || 'Litter'}
                      </span>
                      <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-[#D8F3DC] text-[#1B4332]">
                        {l.status}
                      </span>
                    </div>
                    <div className="text-xs text-stone-600 mt-1">
                      {l.sireNameSnapshot || 'Unknown Sire'} × {l.damNameSnapshot || 'Unknown Dam'}
                    </div>
                    <div className="text-xs text-stone-500 mt-1 flex items-center justify-between">
                      <span>
                        {l.kindleDate ? `Kindled ${l.kindleDate}` : `Due ${l.expectedDueDate || '—'}`}
                      </span>
                      <span>
                        {l.kindleDate ? `${l.aliveCount ?? l.bornAlive} kits` : `Cage ${l.cage || '—'}`}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#1B4332] text-white rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 font-bold text-sm">
              <Award className="w-4 h-4 text-[#D8F3DC]" />
              <span>ARBA Show & Genetics Tools</span>
            </div>
            <p className="text-xs text-[#D8F3DC]/90 leading-relaxed">
              You have <strong>{kpis.totalLegs}</strong> ARBA legs logged. Run a test mating to check Wright&apos;s COI % and coat color Punnett probabilities before pairing.
            </p>
            <div className="flex gap-2 pt-1">
              <Link
                to="/pedigrees"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D8F3DC] text-[#1B4332] text-xs font-bold"
              >
                <GitFork className="w-3.5 h-3.5" /> Test-Mate Lab
              </Link>
              <Link
                to="/shows"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 text-white text-xs font-semibold"
              >
                <Award className="w-3.5 h-3.5" /> Leg Tracker
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

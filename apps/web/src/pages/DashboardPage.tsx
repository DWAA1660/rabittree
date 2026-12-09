import { localDateKey } from '@rabbittree/shared';
import React, { useEffect, useRef, useState } from 'react';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, ArrowUpRight, Award, Baby, CalendarDays,
  CheckCircle2, Circle, ClipboardList, DollarSign, GitFork, Grid, Plus,
  QrCode, Rabbit, Route, ScanLine,
} from 'lucide-react';
import { formatCurrency, getSpeciesTerms, type Litter, type Task } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTaskFocusRefresh } from '../lib/useTaskFocusRefresh';
import { CompleteTaskModal, getTaskCompletionKind } from '../components/CompleteTaskModal';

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

const quickLinks = [
  { to: '/deliveries', label: 'Transport', detail: 'Schedule a handoff or find a route', icon: Route, color: 'sage' },
  { to: '/pedigrees', label: 'Pedigrees & Genetics', detail: 'Trace ancestry or test a pairing', icon: GitFork, color: 'violet' },
  { to: '/barn', label: 'Cages & Feed', detail: 'Manage housing and supplies', icon: Grid, color: 'wheat' },
  { to: '/ocr-import', label: 'Import Pedigrees', detail: 'Scan a photo or PDF', icon: ScanLine, color: 'blue' },
  { to: '/cage-cards', label: 'Cage Cards & QR', detail: 'Scan a code or print cards', icon: QrCode, color: 'sage' },
];

function shortDate(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function DashboardPage() {
  const { settings } = useAuth();
  const [overview, setOverview] = useState<{ key: string; data?: DashboardData; error?: string; loading: boolean } | null>(null);
  const [, refreshClock] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const overviewRequest = useRef<AbortController | null>(null);
  const [taskError, setTaskError] = useState('');
  const [pendingTask, setPendingTask] = useState<string | null>(null);
  const [completingTask, setCompletingTask] = useState<Task | null>(null);
  const now = new Date();
  const timeZone = settings?.timeZone ?? undefined;
  const today = localDateKey(now, timeZone);
  const overviewKey = JSON.stringify([today, timeZone]);
  const data = overview?.key === overviewKey ? overview.data : undefined;
  const loading = overview?.key === overviewKey ? overview.loading : true;
  const error = taskError || (overview?.key === overviewKey ? overview.error : '');
  const terms = getSpeciesTerms(settings?.speciesMode);

  function refreshOverview() {
    overviewRequest.current?.abort();
    setTaskError('');
    setRefresh((value) => value + 1);
  }

  useTaskFocusRefresh(refreshOverview);

  useEffect(() => {
    let minuteTimer: number | undefined;
    let nativeHandle: PluginListenerHandle | undefined;
    let disposed = false;

    function syncClock() {
      if (disposed) return;
      window.clearTimeout(minuteTimer);
      if (document.hidden) return;
      refreshClock((value) => value + 1);
      // Modern workspace time zones roll over on a minute boundary. Realign
      // from the wall clock every tick instead of counting elapsed callbacks.
      minuteTimer = window.setTimeout(syncClock, 60_000 - (Date.now() % 60_000));
    }

    syncClock();
    document.addEventListener('visibilitychange', syncClock);
    window.addEventListener('focus', syncClock);
    window.addEventListener('pageshow', syncClock);
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('App')) {
      nativeHandle = Capacitor.addListener?.('App', 'appStateChange', (state) => {
        if (state?.isActive) syncClock();
      });
    }

    return () => {
      disposed = true;
      window.clearTimeout(minuteTimer);
      document.removeEventListener('visibilitychange', syncClock);
      window.removeEventListener('focus', syncClock);
      window.removeEventListener('pageshow', syncClock);
      if (nativeHandle) void nativeHandle.remove().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const request = new AbortController();
    overviewRequest.current = request;
    setOverview((previous) => ({
      key: overviewKey,
      data: previous?.key === overviewKey ? previous.data : undefined,
      loading: true,
    }));
    // The API reads the header; the query also separates the existing offline
    // response cache by day so yesterday's KPIs cannot be reused as today's.
    void apiFetch<DashboardData>(`/dashboard?day=${encodeURIComponent(today)}`, {
      headers: { 'X-RabbitTree-Local-Date': today },
      signal: request.signal,
    }).then((data) => {
      if (!request.signal.aborted) setOverview({ key: overviewKey, data, loading: false });
    }).catch((error: unknown) => {
      if (!request.signal.aborted) {
        setOverview((previous) => ({
          key: overviewKey,
          data: previous?.key === overviewKey ? previous.data : undefined,
          error: error instanceof Error ? error.message : 'Could not load your overview.',
          loading: false,
        }));
      }
    });
    return () => {
      request.abort();
      if (overviewRequest.current === request) overviewRequest.current = null;
    };
  }, [overviewKey, today, refresh]);

  async function completeTask(task: Task) {
    if (getTaskCompletionKind(task) !== null) {
      setCompletingTask(task);
      return;
    }
    setTaskError('');
    setPendingTask(task.id);
    try {
      await apiFetch(`/tasks/${task.id}`, { method: 'PUT', body: JSON.stringify({ status: 'completed' }) });
      refreshOverview();
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : 'Could not complete this task.');
    } finally {
      setPendingTask(null);
    }
  }

  const kpis = data?.kpis;
  const net = kpis ? kpis.totalIncomeCents - kpis.totalExpenseCents : 0;
  const netMonth = kpis ? kpis.monthIncomeCents - kpis.monthExpenseCents : 0;
  const stats = kpis ? [
    { to: '/rabbits?dashboard=active-herd', label: 'Active herd', value: kpis.activeRabbits, detail: kpis.forSaleCount ? `${kpis.forSaleCount} listed for sale` : `${kpis.activeBucks} male · ${kpis.activeDoes} female`, icon: Rabbit, color: 'sage' },
    { to: '/litters?status=active', label: 'Active litters', value: kpis.activeLitters, detail: `${kpis.growingKits} growing ${kpis.growingKits === 1 ? terms.offspringSingular.toLowerCase() : terms.offspringPlural.toLowerCase()}`, icon: Baby, color: 'wheat' },
    { to: '/tasks?dashboard=due', label: 'Tasks due', value: kpis.overdueTasks + kpis.dueTodayTasks, detail: `${kpis.dueTodayTasks} today · ${kpis.overdueTasks} overdue`, icon: ClipboardList, color: 'violet' },
    { to: '/finances?dashboard=month&start=' + today.slice(0, 7) + '-01', label: 'Net income this month', value: formatCurrency(netMonth, settings?.currency), detail: `${formatCurrency(net, settings?.currency)} all time`, icon: DollarSign, color: 'blue' },
  ] : [];

  return (
    <div className="overview">
      <div className="overview-heading">
        <h1 className="overview-title">{terms.programLabel} overview</h1>
        <time dateTime={today} className="overview-date">
          <CalendarDays size={16} /> {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone })}
        </time>
      </div>

      <section className="rabbit-hero overview-hero">
        <div className="rabbit-hero-copy">
          <h2>{settings?.name || `My ${terms.programLabel}`}</h2>
          <p>Manage your herd, plan your next litter, and keep up with the barn.</p>
          <div className="overview-actions">
            <Link to="/rabbits?new=1" className="workspace-button hero-primary"><Plus size={17} /> Add {terms.animalSingular.toLowerCase()}</Link>
            <Link to="/litters?new=1" className="workspace-button hero-secondary"><Baby size={17} /> Record breeding</Link>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 text-red-900 px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2" role="alert">
          {error}
          <button type="button" className="workspace-button" onClick={refreshOverview}>Refresh overview</button>
        </div>
      )}
      {loading && <p className="py-6 text-sm text-stone-600" role="status">Loading your overview…</p>}

      {data && kpis && (
        <>
          {data.withdrawalAlerts.length > 0 && (
            <section className="rounded-xl bg-amber-50 border border-amber-200 p-4 flex gap-3" aria-labelledby="withdrawal-heading">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
              <div className="text-sm">
                <h2 id="withdrawal-heading" className="font-semibold text-amber-900">Medication withdrawal alerts</h2>
                <ul className="mt-1 space-y-1 text-amber-900">
                  {data.withdrawalAlerts.map((alert) => (
                    <li key={alert.id}>
                      <Link to={`/rabbits/${alert.rabbitId}`} className="font-semibold underline">{alert.rabbitName}{alert.rabbitTattoo && ` (${alert.rabbitTattoo})`}</Link>
                      {' · '}{alert.medication} · Clears after {shortDate(alert.clearDate)}
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          <section aria-label="Rabbitry statistics" className="overview-stat-grid">
            {stats.map(({ to, label, value, detail, icon: Icon, color }) => (
              <Link key={to} to={to} className="overview-stat">
                <div className="overview-stat-top"><span className={`overview-icon ${color}`}><Icon size={19} /></span><ArrowUpRight size={17} /></div>
                <div className="overview-stat-label">{label}</div>
                <div className="overview-stat-value">{value}</div>
                <div className="overview-stat-detail">{detail}</div>
              </Link>
            ))}
          </section>

          <div className="overview-detail-grid">
            <div className="overview-stack">
              <section className="overview-panel" aria-labelledby="schedule-heading">
                <div className="overview-panel-heading">
                  <div><h2 id="schedule-heading">Barn schedule</h2><p>Overdue and coming up in the next 14 days</p></div>
                  <Link to="/tasks" className="overview-text-link">All tasks <ArrowRight size={15} /></Link>
                </div>
                {data.upcomingTasks.length === 0 ? (
                  <div className="overview-empty"><CheckCircle2 size={24} /><p>You're caught up. No tasks due in the next 14 days.</p></div>
                ) : (
                  <ul className="overview-rows">
                    {data.upcomingTasks.map((task) => (
                      <li key={task.id} className="overview-task">
                        <button type="button" className="overview-task-check" disabled={pendingTask !== null}
                          aria-label={`Complete ${task.title}`} onClick={() => void completeTask(task)}><Circle size={21} /></button>
                        <div className="min-w-0">
                          <div className="overview-row-title">{task.title}</div>
                          {task.notes && <div className="overview-row-detail truncate" title={task.notes}>{task.notes}</div>}
                          {(task.litterId || task.rabbitId) && (
                            <Link className="overview-record-link" to={task.litterId ? `/litters/${task.litterId}` : `/rabbits/${task.rabbitId}`}>
                              {task.litterId ? task.litterCode || 'View litter' : task.rabbitName || 'View animal'}
                            </Link>
                          )}
                        </div>
                        <time dateTime={task.dueDate} className={`overview-tag ${task.dueDate < today ? 'overdue' : task.dueDate === today ? 'due-today' : ''}`}>
                          {task.dueDate === today ? 'Today' : shortDate(task.dueDate)}
                        </time>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="overview-panel" aria-labelledby="litter-heading">
                <div className="overview-panel-heading">
                  <div><h2 id="litter-heading">Active litters</h2><p>Pairings, due dates, and new arrivals</p></div>
                  <Link to="/litters" className="overview-text-link">All litters <ArrowRight size={15} /></Link>
                </div>
                {data.activeLitters.length === 0 ? (
                  <div className="overview-empty"><Baby size={24} /><p>Record a breeding to start tracking a litter.</p></div>
                ) : (
                  <ul className="overview-rows">
                    {data.activeLitters.map((litter) => (
                      <li key={litter.id}>
                        <Link to={`/litters/${litter.id}`} className="overview-litter">
                          <span className="overview-icon wheat"><Baby size={18} /></span>
                          <div className="min-w-0">
                            <div className="overview-row-title">{litter.code}{litter.breed && ` · ${litter.breed}`}</div>
                            <div className="overview-row-detail">{litter.sireNameSnapshot || 'Unknown sire'} × {litter.damNameSnapshot || 'Unknown dam'}</div>
                          </div>
                          <span className="overview-tag">
                            {litter.kindleDate ? `${litter.aliveCount ?? litter.bornAlive} alive` : litter.expectedDueDate ? `Due ${shortDate(litter.expectedDueDate)}` : litter.status}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <section className="overview-panel overview-tools" aria-labelledby="tools-heading">
              <div className="overview-panel-heading"><h2 id="tools-heading">Quick tools</h2></div>
              <ul className="overview-rows">
                {[...quickLinks, { to: '/shows', label: 'Shows & Legs', detail: `${kpis.totalLegs} ARBA ${kpis.totalLegs === 1 ? 'leg' : 'legs'} logged`, icon: Award, color: 'wheat' }].map(({ to, label, detail, icon: Icon, color }) => (
                  <li key={to}>
                    <Link to={to} className="overview-tool">
                      <span className={`overview-icon ${color}`}><Icon size={18} /></span>
                      <div className="min-w-0"><div className="overview-row-title">{label}</div><div className="overview-row-detail">{detail}</div></div>
                      <ArrowRight size={16} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}

      {completingTask && (
        <CompleteTaskModal
          task={completingTask}
          onClose={() => setCompletingTask(null)}
          onCompleted={() => {
            setCompletingTask(null);
            refreshOverview();
          }}
        />
      )}
    </div>
  );
}

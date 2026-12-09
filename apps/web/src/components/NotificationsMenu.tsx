import React, { useEffect, useId, useRef, useState } from 'react';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRightLeft,
  Bell,
  CheckCheck,
  Inbox,
  MessageSquare,
  Truck,
} from 'lucide-react';
import { formatCurrency, type NotificationItem, type NotificationsPayload } from '@rabbittree/shared';
import { createNotificationPoll } from '../lib/notificationPoll';
import { createNotificationRefresh } from '../lib/notificationRefresh';
import { useAuth } from '../context/AuthContext';
import { apiFetch, apiUrl } from '../lib/api';

const REFRESH_EVENT = 'rabbittree:notifications-refresh';
const KINDS = [
  ['all', 'All types'], ['message', 'Messages'], ['inquiry', 'Inquiries'],
  ['transfer', 'Transfers'], ['reservation', 'Route events'],
] as const;
type NotificationKindFilter = (typeof KINDS)[number][0];

export function triggerNotificationsRefresh(): void {
  window.dispatchEvent(new CustomEvent(REFRESH_EVENT));
}

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return iso.slice(0, 10);
}

interface NotificationsMenuProps {
  onCountChange?: (count: number) => void;
  onCountsChange?: (counts: { total: number; messages: number }) => void;
}

export function NotificationsMenu(props: NotificationsMenuProps) {
  const { user } = useAuth();
  return user ? <AccountNotificationsMenu key={user.id} {...props} /> : null;
}

function AccountNotificationsMenu({ onCountChange, onCountsChange }: NotificationsMenuProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<NotificationsPayload>({
    unreadCount: 0,
    dmUnreadCount: 0,
    inquiryUnreadCount: 0,
    transferPendingCount: 0,
    reservationPendingCount: 0,
    items: [],
  });
  const [online, setOnline] = useState(() => navigator.onLine);
  const [lastRefresh, setLastRefresh] = useState<number | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const typeFilterId = useId();
  const [kindFilter, setKindFilter] = useState<NotificationKindFilter>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const filtered = kindFilter !== 'all' || unreadOnly;
  const shown = data.items.filter((item) =>
    (kindFilter === 'all' || item.kind === kindFilter) && (!unreadOnly || item.unread));
  const [markingAll, setMarkingAll] = useState(false);
  const [markAllError, setMarkAllError] = useState('');
  const pendingMarkAll = useRef<{ readThrough: string; acknowledged: boolean } | null>(null);
  const mutation = useRef<AbortController | null>(null);
  const active = useRef(true);
  const selectedTimer = useRef<number | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCounts = useRef({ onCountChange, onCountsChange });
  onCounts.current = { onCountChange, onCountsChange };
  const notePollSuccess = useRef<(() => void) | null>(null);
  const feedRef = useRef<ReturnType<typeof createNotificationRefresh<NotificationsPayload>> | null>(null);
  if (!feedRef.current) {
    feedRef.current = createNotificationRefresh(
      async (signal) => {
        try {
          const res = await apiFetch<NotificationsPayload>('/notifications', { signal, cache: 'no-store', offlineCache: false });
          if (!res || !Array.isArray(res.items) || !Number.isFinite(res.unreadCount)) throw new Error('Invalid notification snapshot');
          return res;
        } catch (error) {
          if (!signal.aborted) setRefreshFailed(true);
          throw error;
        }
      },
      (res) => {
        setLastRefresh(Date.now());
        setRefreshFailed(false);
        notePollSuccess.current?.();
        setData(res);
        onCounts.current.onCountChange?.(res.unreadCount);
        onCounts.current.onCountsChange?.({ total: res.unreadCount, messages: (res.dmUnreadCount || 0) + (res.inquiryUnreadCount || 0) });
      },
    );
  }
  const feed = feedRef.current;
  function fetchNotifications() {
    if (!navigator.onLine || !active.current || document.visibilityState === 'hidden' || pendingMarkAll.current) return;
    void feed.refresh();
  }

  useEffect(() => {
    active.current = true;
    let nativeHandle: PluginListenerHandle | undefined;
    const canPoll = () => active.current && document.visibilityState !== 'hidden' && navigator.onLine;
    const poll = createNotificationPoll(async () => {
      if (!canPoll() || pendingMarkAll.current) return undefined;
      return feed.refresh();
    });
    notePollSuccess.current = poll.noteSuccess;
    function updatePolling() {
      setOnline(navigator.onLine);
      if (!canPoll()) {
        poll.pause();
        feed.cancel();
        return;
      }
      if (pendingMarkAll.current) void handleMarkAllRead();
      poll.resume();
    }
    function onForeground() {
      if (canPoll()) updatePolling();
    }
    updatePolling();
    document.addEventListener('visibilitychange', updatePolling);
    window.addEventListener('focus', onForeground);
    window.addEventListener('pageshow', onForeground);
    window.addEventListener('online', updatePolling);
    window.addEventListener('offline', updatePolling);
    window.addEventListener(REFRESH_EVENT, fetchNotifications);
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('App')) {
      // Reuse the native App plugin's lifecycle events without competing for its registration.
      nativeHandle = Capacitor.addListener?.('App', 'appStateChange', (state) => {
        if (typeof state?.isActive !== 'boolean') return;
        active.current = state.isActive;
        updatePolling();
      });
    }
    return () => {
      active.current = false;
      notePollSuccess.current = null;
      poll.pause();
      window.clearTimeout(selectedTimer.current);
      feed.cancel();
      mutation.current?.abort();
      mutation.current = null;
      document.removeEventListener('visibilitychange', updatePolling);
      window.removeEventListener('focus', onForeground);
      window.removeEventListener('pageshow', onForeground);
      window.removeEventListener('online', updatePolling);
      window.removeEventListener('offline', updatePolling);
      window.removeEventListener(REFRESH_EVENT, fetchNotifications);
      if (nativeHandle) void nativeHandle.remove().catch(() => {});
    };
  }, [feed]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        containerRef.current?.querySelector('button')?.focus();
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleEscape);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  async function handleMarkAllRead(snapshot?: string) {
    if (mutation.current) return;
    const pending = pendingMarkAll.current ?? (snapshot ? { readThrough: snapshot, acknowledged: false } : null);
    if (!pending) {
      setMarkAllError('Refresh your notifications, then try marking them read again.');
      return;
    }
    pendingMarkAll.current = pending;
    feed.cancel();
    if (!navigator.onLine) {
      setMarkAllError('You’re offline. RabbitTree will retry these same notifications when you reconnect.');
      return;
    }
    const controller = new AbortController();
    mutation.current = controller;
    setMarkAllError('');
    setMarkingAll(true);
    try {
      if (!pending.acknowledged) {
        const result = await apiFetch<{ ok?: boolean }>('/notifications/read-all', {
          method: 'POST', signal: controller.signal, body: JSON.stringify({ readThrough: pending.readThrough }),
        });
        if (controller.signal.aborted) return;
        if (result?.ok !== true) throw new Error();
        pending.acknowledged = true;
      }
      if (!active.current || document.visibilityState === 'hidden') return;
      if (!await feed.refresh({ replace: true })) throw new Error();
      if (!controller.signal.aborted) pendingMarkAll.current = null;
    } catch {
      if (!controller.signal.aborted) setMarkAllError(pending.acknowledged
        ? 'Marked read, but the badge couldn’t refresh. Try refreshing again.'
        : 'RabbitTree could not confirm these notifications were marked read. Try again.');
    } finally {
      if (mutation.current === controller) {
        mutation.current = null;
        setMarkingAll(false);
      }
    }
  }

  function handleSelectItem(item: NotificationItem) {
    setOpen(false);
    navigate(item.actionUrl);
    // Refresh unread count shortly after opening the target conversation
    window.clearTimeout(selectedTimer.current);
    selectedTimer.current = window.setTimeout(fetchNotifications, 600);
  }

  function renderIcon(item: NotificationItem) {
    if (item.avatarUrl) {
      return (
        <img
          src={apiUrl(item.avatarUrl)}
          alt={item.title}
          className="w-9 h-9 rounded-full object-cover border border-stone-200 shrink-0"
        />
      );
    }
    const base = 'w-9 h-9 rounded-full flex items-center justify-center shrink-0';
    if (item.kind === 'transfer') {
      return (
        <div className={`${base} bg-amber-100 text-amber-800`}>
          <ArrowRightLeft className="w-4 h-4" />
        </div>
      );
    }
    if (item.kind === 'reservation') {
      return (
        <div className={`${base} bg-blue-100 text-blue-800`}>
          <Truck className="w-4 h-4" />
        </div>
      );
    }
    if (item.kind === 'inquiry') {
      return (
        <div className={`${base} bg-purple-100 text-purple-800`}>
          <Inbox className="w-4 h-4" />
        </div>
      );
    }
    return (
      <div className={`${base} bg-[#EDF6F0] text-[#1B4332]`}>
        <MessageSquare className="w-4 h-4" />
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen(!open);
          if (!open) fetchNotifications();
        }}
        className="workspace-icon-button"
        aria-label={data.unreadCount ? `Notifications, ${data.unreadCount} new` : 'Notifications'}
        aria-expanded={open}
        title="Notifications"
      >
        <Bell size={19} />
        {data.unreadCount > 0 && <span className="workspace-unread-dot" />}
      </button>

      {open && (
        <div className="workspace-notifications z-50 bg-white rounded-2xl border border-[#E5E2D8] shadow-xl overflow-hidden text-[#1C241E]">
          <div className="px-4 py-3 bg-[#FAF9F5] border-b border-stone-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#1B4332]" />
              <span className="font-bold text-sm text-[#1C241E]">Notifications</span>
              {data.unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-extrabold">
                  {data.unreadCount} new
                </span>
              )}
            </div>
            {(data.dmUnreadCount > 0 || data.inquiryUnreadCount > 0) && (
              <button
                type="button"
                disabled={markingAll}
                onClick={() => void handleMarkAllRead(data.readThrough)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1B4332] hover:underline cursor-pointer disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5" /> {markingAll ? 'Updating…' : markAllError ? 'Retry mark all read' : 'Mark all read'}
              </button>
            )}
          </div>

          {markAllError && <p role="alert" className="px-4 py-2 text-xs text-rose-800">{markAllError}</p>}
          {(!online || refreshFailed) && (
            <div className="px-4 py-2 text-xs text-stone-700">
              <p role="status">{!online ? 'You’re offline. Notifications will refresh when you reconnect.'
                : 'Could not refresh notifications.'}{lastRefresh !== null && <> Last updated at <time dateTime={new Date(lastRefresh).toISOString()}>{new Date(lastRefresh).toLocaleTimeString()}</time>.</>}</p>
              {online && !markAllError && <button type="button" onClick={fetchNotifications} className="mt-1 font-semibold underline">Retry notifications</button>}
            </div>
          )}
          {lastRefresh !== null && (
            <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 border-y border-stone-200 text-xs">
              <legend className="sr-only">Filter notification history</legend>
              <div className="flex items-center gap-1">
                <label htmlFor={typeFilterId}>Type</label>
                <select id={typeFilterId} value={kindFilter} onChange={(e) => setKindFilter(e.target.value as NotificationKindFilter)}
                  className="rounded border border-stone-300 px-1 py-1">
                  {KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} /> Unread only
              </label>
              <button type="button" aria-disabled={!filtered} onClick={() => { setKindFilter('all'); setUnreadOnly(false); }}
                className="font-semibold underline aria-disabled:text-stone-500">Clear filters</button>
              {filtered && <span role="status" className="w-full">{shown.length} of {data.items.length} loaded notifications · {shown.filter((item) => item.unread).length} unread shown</span>}
            </fieldset>
          )}
          <div className="max-h-[50vh] overflow-y-auto divide-y divide-stone-100">
            {lastRefresh === null ? (
              online && !refreshFailed && <p role="status" className="p-4 text-xs text-stone-700">Loading notifications…</p>
            ) : shown.length === 0 && filtered ? (
              <p className="p-4 text-xs text-stone-700">No loaded notifications match these filters.</p>
            ) : shown.length === 0 && (!online || refreshFailed) ? (
              <p className="p-4 text-xs text-stone-700">No notifications in the last update.</p>
            ) : shown.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <Bell className="w-8 h-8 text-stone-300 mx-auto" />
                <p className="text-xs font-semibold text-stone-600">You&apos;re all caught up!</p>
                <p className="text-[11px] text-stone-400">
                  New messages, rabbit listing inquiries, pedigree transfers, and route requests will appear here.
                </p>
              </div>
            ) : (
              shown.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectItem(item)}
                  className={`w-full text-left px-4 py-3 hover:bg-stone-50 transition flex items-start gap-3 cursor-pointer ${
                    item.unread ? 'bg-[#EDF6F0]/45' : ''
                  }`}
                >
                  {renderIcon(item)}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-[#1C241E] truncate flex items-center gap-1.5">
                        {item.unread && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
                        <span className="truncate">{item.title}</span>{item.unread && <span className="sr-only">Unread</span>}
                      </span>
                      <span className="text-[10px] text-stone-400 shrink-0">{timeAgo(item.createdAt)}</span>
                    </div>
                    <div className="text-[11px] font-semibold text-[#1B4332] truncate">{item.subtitle}</div>
                    <p className="text-xs text-stone-600 line-clamp-2 leading-snug">{item.body}</p>
                    {item.listing && (
                      <div className="mt-1.5 inline-flex items-center gap-2 px-2 py-1 rounded-lg bg-white border border-[#E5E2D8] max-w-full">
                        {item.listing.photoUrl ? (
                          <img
                            src={apiUrl(item.listing.photoUrl)}
                            alt={item.listing.name}
                            className="w-6 h-6 rounded object-cover shrink-0"
                          />
                        ) : (
                          <span className="text-sm shrink-0">{item.listing.species === 'cavy' ? '🐹' : '🐇'}</span>
                        )}
                        <span className="text-[11px] font-bold text-[#1C241E] truncate">
                          {item.listing.prefix ? `${item.listing.prefix} ` : ''}{item.listing.name}
                        </span>
                        {item.listing.priceCents !== null && (
                          <span className="text-[10px] font-extrabold text-emerald-700 shrink-0">
                            {formatCurrency(item.listing.priceCents, item.listing.currency)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="px-4 py-2.5 bg-stone-50 border-t border-stone-200 flex items-center justify-between text-xs">
            <Link
              to="/messages"
              onClick={() => setOpen(false)}
              className="font-bold text-[#1B4332] hover:underline inline-flex items-center gap-1"
            >
              <MessageSquare className="w-3.5 h-3.5" /> Open Messages Inbox →
            </Link>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-stone-500 hover:text-stone-700 font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

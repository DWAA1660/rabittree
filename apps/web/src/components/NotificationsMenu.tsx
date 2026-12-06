import React, { useEffect, useRef, useState } from 'react';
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
import { apiFetch, apiUrl } from '../lib/api';

const REFRESH_EVENT = 'rabbittree:notifications-refresh';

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
  variant?: 'desktop' | 'mobile';
  onCountChange?: (count: number) => void;
  onCountsChange?: (counts: { total: number; messages: number }) => void;
}

export function NotificationsMenu({ variant = 'desktop', onCountChange, onCountsChange }: NotificationsMenuProps) {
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
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  async function fetchNotifications() {
    if (!navigator.onLine) return;
    try {
      const res = await apiFetch<NotificationsPayload>('/notifications');
      setData(res);
      onCountChange?.(res.unreadCount);
      onCountsChange?.({
        total: res.unreadCount,
        messages: (res.dmUnreadCount || 0) + (res.inquiryUnreadCount || 0),
      });
    } catch {
      // Ignore transient offline errors
    }
  }

  useEffect(() => {
    fetchNotifications();
    const timer = window.setInterval(fetchNotifications, 10000);
    const onFocus = () => fetchNotifications();
    const onCustom = () => fetchNotifications();
    window.addEventListener('focus', onFocus);
    window.addEventListener(REFRESH_EVENT, onCustom);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener(REFRESH_EVENT, onCustom);
    };
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  async function handleMarkAllRead() {
    setMarkingAll(true);
    try {
      await apiFetch('/notifications/read-all', { method: 'POST' });
      await fetchNotifications();
      triggerNotificationsRefresh();
    } finally {
      setMarkingAll(false);
    }
  }

  function handleSelectItem(item: NotificationItem) {
    setOpen(false);
    navigate(item.actionUrl);
    // Refresh unread count shortly after opening the target conversation
    window.setTimeout(fetchNotifications, 600);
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

  const badgeText = data.unreadCount > 99 ? '99+' : String(data.unreadCount);

  return (
    <div ref={containerRef} className="relative">
      {variant === 'mobile' ? (
        <button
          type="button"
          onClick={() => {
            const next = !open;
            setOpen(next);
            if (next) fetchNotifications();
          }}
          className="relative p-2 rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer"
          aria-label="Notifications"
        >
          <Bell className="w-5 h-5" />
          {data.unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center shadow">
              {badgeText}
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            const next = !open;
            setOpen(next);
            if (next) fetchNotifications();
          }}
          className={`relative inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border shadow-2xs cursor-pointer transition ${
            data.unreadCount > 0
              ? 'bg-[#EDF6F0] border-[#B7E4C7] text-[#1B4332] hover:bg-[#D8F3DC]'
              : 'bg-white border-[#E5E2D8] text-stone-700 hover:border-[#1B4332] hover:text-[#1B4332]'
          }`}
          aria-label="Notifications"
        >
          <Bell className="w-3.5 h-3.5" />
          <span>Notifications</span>
          {data.unreadCount > 0 && (
            <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold inline-flex items-center justify-center">
              {badgeText}
            </span>
          )}
        </button>
      )}

      {open && (
        <div
          className={`z-50 mt-2 bg-white rounded-2xl border border-[#E5E2D8] shadow-xl overflow-hidden text-[#1C241E] ${
            variant === 'mobile'
              ? 'fixed right-3 left-3 top-14 max-w-md ml-auto'
              : 'absolute right-0 w-[380px] max-w-[92vw]'
          }`}
        >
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
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1B4332] hover:underline cursor-pointer disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[65vh] overflow-y-auto divide-y divide-stone-100">
            {data.items.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <Bell className="w-8 h-8 text-stone-300 mx-auto" />
                <p className="text-xs font-semibold text-stone-600">You&apos;re all caught up!</p>
                <p className="text-[11px] text-stone-400">
                  New messages, rabbit listing inquiries, pedigree transfers, and route requests will appear here.
                </p>
              </div>
            ) : (
              data.items.map((item) => (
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
                        <span className="truncate">{item.title}</span>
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

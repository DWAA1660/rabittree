import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, MapPin, MessageSquare, Send, Truck, X } from 'lucide-react';
import { formatCurrency, formatSexLabel, type DirectMessage, type Species, type Sex } from '@rabbittree/shared';
import { apiFetch, apiUrl } from '../lib/api';
import { followDialogViewport } from '../lib/dialogViewport';
import { triggerNotificationsRefresh } from './NotificationsMenu';

export interface MarketplaceMessageTarget {
  rabbitId: string;
  rabbitName: string;
  species?: Species;
  breed: string;
  variety: string;
  sex: Sex;
  priceCents: number | null;
  currency?: string;
  photoUrl?: string | null;
  sellerUserId: string;
  sellerName: string;
  sellerLocation?: string;
  availableRoutesCount?: number;
  initialMessage?: string;
}

interface MarketplaceMessageModalProps {
  target: MarketplaceMessageTarget;
  onClose: () => void;
  onSent?: (rabbitId: string, sellerUserId: string) => void;
}

export function MarketplaceMessageModal({ target, onClose, onSent }: MarketplaceMessageModalProps) {
  const defaultMsg = target.initialMessage || `Hi! Is ${target.rabbitName} still available?`;
  const [body, setBody] = useState(defaultMsg);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [queued, setQueued] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const headingId = useId();
  const messageId = useId();

  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    if (!modal.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      modal.showModal();
    }
    return followDialogViewport(modal);
  }, []);

  function dismiss() {
    dialog.current?.close();
    onClose();
    if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
  }


  const quickChips = [
    `Hi! Is ${target.rabbitName} still available?`,
    `Could we arrange local pickup for ${target.rabbitName}?`,
    target.availableRoutesCount && target.availableRoutesCount > 0
      ? `Hi! I saw ${target.rabbitName} has delivery routes available — can we coordinate transport?`
      : `Are you planning any upcoming shows or delivery routes for ${target.rabbitName}?`,
    `Could you share more photos or pedigree info for ${target.rabbitName}?`,
  ];

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setSending(true);
    setError('');
    try {
      const result = await apiFetch<(DirectMessage & { offlineQueued?: false }) | { offlineQueued: true }>('/community/messages', {
        method: 'POST',
        body: JSON.stringify({
          recipientUserId: target.sellerUserId,
          rabbitId: target.rabbitId,
          body: body.trim(),
        }),
      });
      if (result.offlineQueued) {
        setQueued(true);
        return;
      }
      if (!result.id || result.rabbitId !== target.rabbitId || result.recipientUserId !== target.sellerUserId) {
        throw new Error('The server did not confirm this inquiry.');
      }
      setSent(true);
      onSent?.(target.rabbitId, target.sellerUserId);
      triggerNotificationsRefresh();
    } catch (err: any) {
      setError(err.message || 'Could not send message');
    } finally {
      setSending(false);
    }
  }

  const chatUrl = `/community?tab=messages&message=${encodeURIComponent(target.sellerUserId)}&rabbit=${encodeURIComponent(target.rabbitId)}`;

  return (
    <dialog
      ref={dialog}
      aria-labelledby={headingId}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      className="fixed inset-0 m-auto w-auto max-w-md overflow-x-hidden overflow-y-auto overscroll-contain scroll-pt-14 rounded-2xl border border-[#E5E2D8] bg-white shadow-xl backdrop:bg-black/50 [max-height:calc(100dvh_-_max(8px,env(safe-area-inset-top))_-_max(8px,env(safe-area-inset-bottom)))] data-[visible-viewport=true]:bottom-auto data-[visible-viewport=true]:top-[calc(var(--dialog-visible-top)_+_max(6px,env(safe-area-inset-top)))] data-[visible-viewport=true]:max-h-[calc(var(--dialog-visible-height)_-_max(6px,env(safe-area-inset-top))_-_8px)]"
      style={{ width: 'calc(100% - max(8px, env(safe-area-inset-left)) - max(8px, env(safe-area-inset-right)))' }}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-stone-200 bg-white px-3 py-1 sm:px-5">
        <h2 id={headingId} className="flex min-w-0 items-center gap-2 text-base font-bold text-[#1C241E] [overflow-wrap:anywhere]">
          <MessageSquare aria-hidden="true" className="size-4 shrink-0 text-[#1B4332]" /> Message {target.sellerName}
        </h2>
        <button
          type="button"
          autoFocus
          aria-label="Close message"
          onClick={dismiss}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-stone-600 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-[#1B4332]"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      <div className="space-y-4 p-3 sm:p-5">

        {/* Attached Rabbit Listing Card (Facebook Marketplace style!) */}
        <div className="rounded-2xl border border-[#B7E4C7] bg-[#EDF6F0]/55 p-3 flex items-center gap-3">
          <div className="w-16 h-16 rounded-xl bg-white border border-stone-200 overflow-hidden flex items-center justify-center shrink-0">
            {target.photoUrl ? (
              <img src={apiUrl(target.photoUrl)} alt={target.rabbitName} className="w-full h-full object-cover" />
            ) : (
              <span className="text-3xl">{target.species === 'cavy' ? '🐹' : '🐇'}</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-sm text-[#1C241E] truncate">{target.rabbitName}</div>
              <span className="text-xs font-extrabold text-[#1B4332] shrink-0">
                {target.priceCents !== null ? formatCurrency(target.priceCents, target.currency || 'USD') : 'Contact'}
              </span>
            </div>
            <div className="text-[11px] text-stone-600 truncate">
              {target.breed || 'Rabbit'} • {target.variety || 'Unspecified'} • {formatSexLabel(target.sex, target.species)}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-stone-500 mt-0.5">
              {target.sellerLocation && (
                <span className="inline-flex items-center gap-0.5">
                  <MapPin className="w-3 h-3" /> {target.sellerLocation}
                </span>
              )}
              {target.availableRoutesCount ? (
                <span className="inline-flex items-center gap-0.5 text-emerald-800 font-bold">
                  <Truck className="w-3 h-3" /> {target.availableRoutesCount} route{target.availableRoutesCount === 1 ? '' : 's'}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {queued ? (
          <div role="status" className="space-y-3 text-sm text-stone-700">
            <p>Your inquiry is queued offline. It won’t appear as a conversation until it reaches the server.</p>
            <button type="button" onClick={dismiss} className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold">
              Keep Browsing
            </button>
          </div>
        ) : sent ? (
          <div className="py-4 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <div>
              <div className="font-bold text-sm text-[#1C241E]">Message Sent!</div>
              <p className="text-xs text-stone-600 mt-1">
                Your message about <strong>{target.rabbitName}</strong> has been sent to {target.sellerName}.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={dismiss}
                className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                Keep Browsing
              </button>
              <Link
                to={chatUrl}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
              >
                <MessageSquare className="w-3.5 h-3.5" /> Open Chat Thread →
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSend} className="space-y-3">
            {error && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                {error}
              </div>
            )}

            {/* 1-Tap Quick Marketplace Replies */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wide text-stone-500">Quick Questions</div>
              <div className="flex flex-wrap gap-1.5">
                {quickChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setBody(chip)}
                    className={`text-left text-[11px] px-2.5 py-1 rounded-full border transition cursor-pointer ${
                      body === chip
                        ? 'bg-[#1B4332] text-white border-[#1B4332] font-semibold'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-[#1B4332]'
                    }`}
                  >
                    {chip.length > 52 ? `${chip.slice(0, 50)}…` : chip}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor={messageId} className="block text-xs font-semibold text-stone-700 mb-1">Your Message</label>
              <textarea
                id={messageId}
                required
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={`Write a message to ${target.sellerName}...`}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Link
                to={chatUrl}
                onClick={onClose}
                className="text-xs font-semibold text-[#1B4332] hover:underline"
              >
                Open full chat →
              </Link>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={dismiss}
                  className="px-3.5 py-2 rounded-xl border border-stone-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sending || !body.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" /> {sending ? 'Sending...' : 'Send Message'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}

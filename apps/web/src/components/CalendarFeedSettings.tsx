import { useEffect, useId, useRef, useState } from 'react';
import { Calendar, Copy } from 'lucide-react';
import type { RabbitrySettings } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { publicCalendarUrl } from '../lib/publicUrl';
import { useAuth } from '../context/AuthContext';

export function CalendarFeedSettings() {
  const { settings, setSettings } = useAuth();
  const token = settings?.calendarToken;
  const url = token ? publicCalendarUrl(token) : '';
  const [showUrl, setShowUrl] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (confirming && element && !element.open) {
      element.showModal();
      cancel.current?.focus();
    }
    return () => element?.close();
  }, [confirming]);

  function closeConfirmation() {
    if (inFlight.current) return;
    dialog.current?.close();
    setConfirming(false);
    trigger.current?.focus();
  }

  async function copy() {
    setError('');
    setNotice('');
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Calendar link copied.');
    } catch {
      setShowUrl(true);
      setError('Could not copy automatically. Copy the calendar URL from the field below.');
    }
  }

  async function refreshLink() {
    if (inFlight.current || !token) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const current = await apiFetch<RabbitrySettings>('/settings', { offlineCache: false, cache: 'no-store' });
      setSettings(previous => previous?.calendarToken === token ? { ...previous, calendarToken: current.calendarToken } : previous);
      setShowUrl(true);
      setError('');
      setNotice('Showing the current calendar link. Any calendars using a retired link must be updated.');
      inFlight.current = false;
      closeConfirmation();
    } catch {
      setError('Could not load the current link. Check your connection and try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function rotateLink() {
    if (!token || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { calendarToken } = await apiFetch<{ calendarToken: string }>('/settings/calendar-feed/rotate', {
        method: 'POST', body: JSON.stringify({ expectedToken: token }),
      });
      setSettings(previous => previous?.calendarToken === token ? { ...previous, calendarToken } : previous);
      setShowUrl(true);
      setNotice('Calendar link replaced. Remove the old feed and subscribe again wherever you used it.');
      inFlight.current = false;
      closeConfirmation();
    } catch (err) {
      setError((err instanceof Error ? err.message + ' ' : '') + 'Refresh the current link before trying again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (!url) return null;
  return (
    <section aria-label="Calendar feed" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_16rem] items-start gap-3">
          <Calendar aria-hidden="true" className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="min-w-0 text-xs [overflow-wrap:anywhere]">
            <h2 className="text-sm font-bold">External Calendar Sync (.ics Feed)</h2>
            <p className="mt-1">Subscribe by URL in Apple Calendar, Google Calendar, or Outlook to see your pending tasks. Anyone with this link can view the feed. Treat it as private.</p>
          </div>
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap gap-2 [overflow-wrap:anywhere]">
          <button type="button" onClick={() => void copy()} className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-xl bg-[#1B4332] px-3 py-2 text-xs font-semibold text-white">
            <Copy aria-hidden="true" className="w-3.5 h-3.5 shrink-0" /> <span className="min-w-0">Copy iCal URL</span>
          </button>
          <button type="button" onClick={() => setShowUrl(value => !value)} className="min-w-0 max-w-full rounded-xl border border-emerald-900 px-3 py-2 text-xs font-semibold">
            {showUrl ? 'Hide calendar URL' : 'Show calendar URL'}
          </button>
          <button ref={trigger} type="button" onClick={() => { setError(''); setConfirming(true); }}
            className="min-w-0 max-w-full rounded-xl border border-emerald-900 px-3 py-2 text-xs font-semibold">Replace calendar link</button>
        </div>
      </div>
      {notice && <p role="status" className="mt-2 text-sm">{notice}</p>}
      {!confirming && error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
      {showUrl && <label className="mt-2 flex flex-col gap-1 text-xs font-semibold">Current calendar URL
        <input value={url} readOnly spellCheck={false} onFocus={event => event.currentTarget.select()}
          className="min-w-0 w-full rounded-lg border border-emerald-900 bg-white p-2 text-sm" />
      </label>}
      {confirming && (
        <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
          onCancel={event => { event.preventDefault(); closeConfirmation(); }}
          className="m-auto w-[calc(100%-1.5rem)] max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-4 text-stone-800 shadow-xl backdrop:bg-black/50 sm:p-5">
          <h3 id={titleId} className="font-bold">Replace your calendar link?</h3>
          <p id={descriptionId} className="mt-2 text-sm">The old feed stops working immediately. Remove the old subscription and add the new URL in every calendar where you used it. This does not remove events that a calendar already imported.</p>
          {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <button ref={cancel} type="button" disabled={busy} onClick={closeConfirmation}
              className="rounded-lg border px-3 py-2 text-sm">Keep existing link</button>
            {error ? <button type="button" disabled={busy} onClick={() => void refreshLink()} className="rounded-lg bg-[#1B4332] px-3 py-2 text-sm text-white">
              {busy ? 'Refreshing…' : 'Refresh current link'}
            </button> : <button type="button" disabled={busy} onClick={() => void rotateLink()} className="rounded-lg bg-[#1B4332] px-3 py-2 text-sm text-white">
              {busy ? 'Replacing…' : 'Replace link'}
            </button>}
          </div>
        </dialog>
      )}
    </section>
  );
}

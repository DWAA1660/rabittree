import { useId, useRef, useState, type FormEvent } from 'react';
import type { RouteAnnouncement, RouteReservation } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';

interface RouteAnnouncementComposerProps {
  routeId: string;
  routeTitle: string;
  reservations: RouteReservation[];
  onPublished: (announcement: RouteAnnouncement) => void;
}

export function RouteAnnouncementComposer({ routeId, routeTitle, reservations, onPublished }: RouteAnnouncementComposerProps) {
  const [draft, setDraft] = useState('');
  const [review, setReview] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const inputId = useId();
  const recipientCount = new Set(reservations.filter((item) => item.status === 'pending' || item.status === 'approved')
    .map((item) => item.requesterUserId)).size;

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim() || inFlight.current) return;
    setError('');
    setResult('');
    setReview(draft.trim());
  }

  async function publish() {
    if (!review || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError('');
    try {
      if (attempt.current?.body !== review) {
        attempt.current = { body: review, key: crypto.randomUUID() };
      }
      const { announcement, notifiedRidersCount } = await apiFetch<{ announcement: RouteAnnouncement; notifiedRidersCount: number }>(
        `/deliveries/routes/${routeId}/announcements`,
        { method: 'POST', headers: { 'Idempotency-Key': attempt.current.key }, body: JSON.stringify({ body: review }) },
      );
      attempt.current = null;
      setDraft('');
      setReview(null);
      setResult(`Announcement sent to ${notifiedRidersCount} reserved rider${notifiedRidersCount === 1 ? '' : 's'}.`);
      onPublished(announcement);
    } catch {
      setError('Could not confirm the announcement. Your draft was kept. Retrying the same message will not send it twice.');
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <section aria-labelledby={`${inputId}-heading`} className="rounded-2xl border border-[#B7E4C7] bg-[#EDF6F0] p-4 text-sm">
      <h3 id={`${inputId}-heading`} className="font-bold text-[#1B4332]">Route announcement</h3>
      {review === null ? (
        <form onSubmit={preview} className="mt-2 space-y-2">
          <label htmlFor={inputId} className="block font-medium">Announcement text</label>
          <textarea id={inputId} rows={2} required maxLength={2000} value={draft} onChange={(event) => setDraft(event.target.value)}
            className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2" />
          <button type="submit" disabled={!draft.trim()} className="workspace-button">Preview announcement</button>
        </form>
      ) : (
        <div className="mt-2 space-y-2">
          <p><strong>Audience:</strong> Riders with a pending or approved reservation for {routeTitle} (currently {recipientCount}). The recipient list is checked again when sent.</p>
          <blockquote className="whitespace-pre-wrap break-words rounded-xl border border-stone-200 bg-white p-3">{review}</blockquote>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={sending} className="workspace-button" onClick={() => setReview(null)}>Edit draft</button>
            <button type="button" disabled={sending} className="workspace-button" onClick={() => void publish()}>{sending ? 'Sending…' : 'Send announcement'}</button>
          </div>
        </div>
      )}
      {sending && <p role="status" className="mt-2">Sending announcement…</p>}
      {error && <p role="alert" className="mt-2 text-red-800">{error}</p>}
      {result && <p role="status" className="mt-2 text-emerald-800">{result}</p>}
    </section>
  );
}

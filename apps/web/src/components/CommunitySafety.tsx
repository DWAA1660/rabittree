import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../lib/api';

interface Preference { userId: string; name: string; muted: boolean; blocked: boolean }
interface Review { id: string; subject: string; kind: string; reason: string; createdAt: string; details: string; evidence: string }
export type SafetyTarget = { kind: 'post' | 'conversation'; targetId: string; userId: string; name: string };

export function CommunitySafety({
  target, onClose, onChanged,
}: {
  target: SafetyTarget | 'manage'; onClose: () => void; onChanged: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const busyRef = useRef(false);
  const [people, setPeople] = useState<Preference[]>([]);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [canReview, setCanReview] = useState(false);
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const preference = target === 'manage' ? undefined : people.find((person) => person.userId === target.userId);
  const awaiting = busy || loading;

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  async function loadPreferences() {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ people: Preference[]; canReviewReports: boolean }>('/community/moderation', { offlineCache: false });
      setPeople(data.people);
      setCanReview(data.canReviewReports);
      setReady(true);
    } catch {
      setError('Could not load your safety preferences. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadPreferences(); }, []);

  async function change(action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not confirm the change. Try again.'); }
    finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function setPreference(person: Preference) {
    await change(async () => {
      const result = await apiFetch<{ ok: boolean }>(`/community/moderation/people/${encodeURIComponent(person.userId)}`, {
        method: 'PUT', body: JSON.stringify({ muted: person.muted, blocked: person.blocked }),
      });
      if (!result?.ok) throw new Error('Could not confirm the change.');
      setPeople((previous) => [
        ...previous.filter((item) => item.userId !== person.userId),
        ...(person.muted || person.blocked ? [person] : []),
      ]);
      setStatus('Safety preferences saved.');
      onChanged();
    });
  }

  async function report(event: React.FormEvent) {
    event.preventDefault();
    if (target === 'manage' || !reason) return;
    await change(async () => {
      const result = await apiFetch<{ ok: boolean }>('/community/reports', {
        method: 'POST', body: JSON.stringify({ kind: target.kind, targetId: target.targetId, reason, details }),
      });
      if (!result?.ok) throw new Error('Could not confirm the report.');
      setStatus('Report sent to the moderation queue. The other participant will not be notified.');
      setReason('');
      setDetails('');
    });
  }

  async function loadReports() {
    await change(async () => {
      const result = await apiFetch<Review[]>('/community/moderation/reports', { offlineCache: false });
      setReviews(result);
    });
  }

  return (
    <dialog ref={dialog} aria-labelledby="community-safety-title" onClose={onClose} className="m-auto w-[min(94vw,38rem)] rounded-2xl border border-stone-200 bg-white p-5 text-stone-900 backdrop:bg-black/40">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 id="community-safety-title" className="text-lg font-bold">{target === 'manage' ? 'Community safety' : `Safety controls for ${target.name}`}</h2>
        <button type="button" className="workspace-button" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <p className="mb-3 text-sm text-stone-700">
        Mute hides Community posts and message alerts without blocking messages.
        Block prevents new Community messages, follows, likes, and comments between these accounts. It does not stop anonymous contact or hide public profiles.
      </p>
      {loading && <p role="status" className="text-sm">Loading safety preferences…</p>}
      {error && <p role="alert" className="mb-3 text-sm text-rose-800">{error}</p>}
      {status && <p role="status" className="mb-3 text-sm text-emerald-800">{status}</p>}
      {!loading && !ready && <button type="button" className="workspace-button" onClick={() => void loadPreferences()}>Retry loading preferences</button>}
      {target === 'manage' ? (
        <>
          {ready && people.length === 0 && <p className="text-sm">No muted or blocked rabbitries.</p>}
          <ul className="space-y-2">
            {people.map((person) => (
              <li key={person.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 p-2 text-sm">
                <strong>{person.name}</strong>
                <span className="flex flex-wrap gap-2">
                  {person.muted && <button disabled={awaiting} type="button" className="workspace-button" onClick={() => void setPreference({ ...person, muted: false })}>Unmute</button>}
                  {person.blocked && <button disabled={awaiting} type="button" className="workspace-button" onClick={() => void setPreference({ ...person, blocked: false })}>Unblock</button>}
                </span>
              </li>
            ))}
          </ul>
          {canReview && (
            <section className="mt-4 border-t border-stone-200 pt-4" aria-label="Private moderation queue">
              <button disabled={awaiting} type="button" className="workspace-button" onClick={() => void loadReports()}>
                {reviews ? 'Refresh review queue' : 'Open review queue'}
              </button>
              {reviews?.length === 0 && <p className="mt-2 text-sm">No reports awaiting review.</p>}
              <ul className="mt-2 max-h-64 space-y-2 overflow-auto">
                {reviews?.map((item) => (
                  <li key={item.id} className="rounded-lg border border-stone-200 p-2 text-sm">
                    <strong>{item.subject} · {item.kind} · {item.reason}</strong>
                    <p>{new Date(item.createdAt).toLocaleString()}</p>
                    {item.evidence && <p className="whitespace-pre-wrap break-words">{item.evidence}</p>}
                    {item.details && <p className="whitespace-pre-wrap break-words">{item.details}</p>}
                    <button disabled={awaiting} type="button" className="workspace-button mt-2" onClick={() => void change(async () => {
                      const result = await apiFetch<{ ok: boolean }>(`/community/moderation/reports/${encodeURIComponent(item.id)}`, { method: 'PUT' });
                      if (!result?.ok) throw new Error('Could not update the report.');
                      setReviews((current) => current?.filter((report) => report.id !== item.id) ?? []);
                    })}>Mark reviewed</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <>
          {ready && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="workspace-button" disabled={awaiting} onClick={() => void setPreference({
                userId: target.userId, name: target.name, muted: !preference?.muted, blocked: !!preference?.blocked,
              })}>{preference?.muted ? 'Unmute' : 'Mute'}</button>
              <button type="button" className="workspace-button" disabled={awaiting} onClick={() => {
                if (!preference?.blocked && !window.confirm(`Block ${target.name} from contacting you in Community?`)) return;
                void setPreference({ userId: target.userId, name: target.name, muted: !!preference?.muted, blocked: !preference?.blocked });
              }}>{preference?.blocked ? 'Unblock' : 'Block'}</button>
            </div>
          )}
          <form className="mt-4 space-y-2 border-t border-stone-200 pt-4" onSubmit={report}>
            <h3 className="text-sm font-bold">Report {target.kind === 'post' ? 'this post' : 'this conversation'}</h3>
            <p className="text-sm">Only moderators can review the report. Private conversation history is not attached.</p>
            <label className="block text-sm">Reason
              <select className="workspace-button ml-2" value={reason} onChange={(e) => setReason(e.target.value)} required>
                <option value="">Choose one</option>
                <option value="harassment">Harassment</option>
                <option value="spam">Spam or scam</option>
                <option value="inappropriate">Inappropriate content</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="block text-sm">Details (optional)
              <textarea className="mt-1 block w-full rounded-lg border border-stone-300 p-2" rows={3} maxLength={1500} value={details} onChange={(e) => setDetails(e.target.value)} />
            </label>
            <button type="submit" className="workspace-button workspace-button-primary" disabled={busy || !reason}>{busy ? 'Working…' : 'Submit report'}</button>
          </form>
        </>
      )}
    </dialog>
  );
}

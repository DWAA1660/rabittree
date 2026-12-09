import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  apiFetch, discardOfflineWrite, getOfflineQueue, getOfflineSavedWrites, isSavingOfflineWrite,
  retryOfflineWrite, subscribeOfflineQueue, type OfflineQueuedWrite,
} from '../lib/api';
import { describeOfflineConflict, offlineConflictTarget, queuedConflictFields, readConflictRecord } from '../lib/offlineConflict';

function readOutbox() {
  return {
    pending: getOfflineQueue().map((write) => ({ ...write, saving: isSavingOfflineWrite(write.id) })),
    saved: getOfflineSavedWrites(),
  };
}

type ConflictReview = {
  id: string;
  current?: Record<string, unknown>;
  loading: boolean;
  unavailable: boolean;
};

function renderValue(value: unknown) {
  if (value === undefined) return 'Not available';
  if (value === null || value === '') return 'Empty';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export function OfflineOutbox() {
  const { isOffline, syncingQueue, syncOfflineQueue } = useAuth();
  const [{ pending, saved }, setOutbox] = useState(readOutbox);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState<ConflictReview | null>(null);
  const [reviewCopy, setReviewCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const reviewRequest = useRef<AbortController | null>(null);
  const activeReviewId = useRef<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const reviewedWrite = review ? pending.find((write) => write.id === review.id && write.conflict) : undefined;
  const visibleReview = Boolean(reviewedWrite);
  const target = reviewedWrite && offlineConflictTarget(reviewedWrite);
  const comparison = reviewedWrite && describeOfflineConflict(reviewedWrite, review?.current);
  const draft = reviewedWrite && queuedConflictFields(reviewedWrite);
  useEffect(() => subscribeOfflineQueue(() => setOutbox(readOutbox())), []);

  useEffect(() => () => { reviewRequest.current?.abort(); }, []);

  useEffect(() => {
    const modal = dialog.current;
    if (visibleReview && modal && !modal.open) modal.showModal();
    return () => modal?.close();
  }, [visibleReview]);

  async function reviewConflict(write: OfflineQueuedWrite) {
    reviewRequest.current?.abort();
    const request = new AbortController();
    reviewRequest.current = request;
    activeReviewId.current = write.id;
    setReviewCopy('idle');
    setConfirmDiscard(false);
    const target = offlineConflictTarget(write);
    setReview({ id: write.id, loading: Boolean(target), unavailable: false });
    if (!target) return;
    try {
      const response = await apiFetch<unknown>(target.readPath, {
        signal: request.signal, cache: 'no-store', offlineCache: false,
      });
      if (!request.signal.aborted && getOfflineQueue().some((item) => item.id === write.id && item.conflict)) {
        const current = readConflictRecord(target, response);
        setReview({ id: write.id, current, loading: false, unavailable: !current });
      }
    } catch {
      if (!request.signal.aborted) setReview({ id: write.id, loading: false, unavailable: true });
    }
  }

  function closeReview() {
    reviewRequest.current?.abort();
    activeReviewId.current = null;
    dialog.current?.close();
    setReview(null);
    setReviewCopy('idle');
    setConfirmDiscard(false);
  }

  async function copyDraft() {
    if (!reviewedWrite || !draft) return;
    const id = reviewedWrite.id;
    try {
      await navigator.clipboard.writeText(JSON.stringify(draft, null, 2));
      if (activeReviewId.current === id) setReviewCopy('copied');
    } catch {
      if (activeReviewId.current === id) setReviewCopy('manual');
    }
  }

  async function act(action: () => unknown) {
    setWorking(true);
    setError('');
    try { await action(); }
    catch { setError('Could not update the outbox. Check this device’s storage and try again.'); }
    finally { setWorking(false); }
  }

  if (!isOffline && !pending.length && !saved.length && !error) return null;
  const active = syncingQueue || working;
  return (
    <section className="no-print mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950" aria-label="Save status and offline outbox">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" aria-live="polite">
          {isOffline ? 'Offline. Showing records stored on this device. ' : ''}
          {pending.length ? `${pending.length} ${pending.length === 1 ? 'change' : 'changes'} awaiting server confirmation. ` : ''}
          {saved.length ? `${saved.length} recent ${saved.length === 1 ? 'change' : 'changes'} saved to the server.` : ''}
        </p>
        {!isOffline && pending.some((write) => !write.failure && !write.saving) && (
          <button type="button" className="workspace-button workspace-button-primary" disabled={active} onClick={() => void act(syncOfflineQueue)}>
            {active ? 'Saving…' : 'Sync now'}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {pending.length > 0 && (
        <ul className="mt-2 space-y-2">
          {pending.map((write) => (
            <li key={write.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>{write.label}</strong>{' · '}
                <span aria-live="polite">{write.saving ? 'Saving…' : write.conflict ? 'Conflict' : write.failure ? 'Failed' : 'Queued on this device'}</span>
                {write.failure && <span className="block">{write.failure}</span>}
              </span>
              <span className="flex flex-wrap gap-2">
                {write.conflict ? (
                  <button type="button" className="workspace-button" disabled={active || write.saving}
                    onClick={() => void reviewConflict(write)}>Review conflict</button>
                ) : (
                  <>
                    <button type="button" className="workspace-button" disabled={isOffline || active || write.saving}
                      onClick={() => void act(() => retryOfflineWrite(write.id))}>{write.failure ? 'Retry' : 'Sync'}</button>
                    <button type="button" className="workspace-button" disabled={active || write.saving} onClick={() => {
                      if (window.confirm(write.attempted
                        ? 'Stop retrying this change? It may already be saved on the server.'
                        : 'Cancel this unsaved change?')) void act(() => discardOfflineWrite(write.id));
                    }}>{write.attempted ? 'Stop retrying' : 'Cancel'}</button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <dialog ref={dialog} aria-labelledby="offline-conflict-title"
        onCancel={(event) => { event.preventDefault(); closeReview(); }}
        className="m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-white p-5 text-[#1C241E] shadow-xl backdrop:bg-black/50">
        {reviewedWrite && comparison && review && (
          <>
            <h2 id="offline-conflict-title" className="text-lg font-bold">Review offline conflict</h2>
            <p className="mt-2 break-words font-semibold">{comparison.heading || reviewedWrite.label}{target && !comparison.heading ? ` · ${target.id}` : ''}</p>
            <p className="mt-2 text-sm">Nothing will be reapplied automatically. Keep the queued draft and open the record to reapply only the edits you choose, or discard the draft.</p>
            {review.loading && <p role="status" className="mt-3">Checking current server values…</p>}
            {review.unavailable && <div role="alert" className="mt-3">
              Current server values are unavailable. Your draft is still here.{' '}
              <button type="button" className="min-h-10 underline" onClick={() => void reviewConflict(reviewedWrite)}>Check again</button>
            </div>}
            {!target && <p className="mt-2 text-sm">This operation did not identify an existing record that can be compared.</p>}
            {comparison.fields.length > 0 && (
              <dl className="mt-3 space-y-2">
                {comparison.fields.map((field) => (
                  <div key={field.key} className="rounded border border-stone-200 p-2 text-sm">
                    <dt className="break-words font-semibold">{field.key}{field.serverChanged ? ' · Changed on server' : ''}</dt>
                    <dd className="mt-1 whitespace-pre-wrap break-words">Server: {renderValue(field.actual)}</dd>
                    <dd className="mt-1 whitespace-pre-wrap break-words">Your edit: {renderValue(field.intended)}</dd>
                  </div>
                ))}
              </dl>
            )}
            {reviewCopy === 'copied' && <p role="status" className="mt-2">Draft copied. It is still in the outbox.</p>}
            {reviewCopy === 'manual' && (
              <label className="mt-2 block text-sm">Copy this draft manually
                <textarea readOnly className="mt-1 w-full rounded border p-2 text-xs" value={JSON.stringify(draft ?? {}, null, 2)}
                  onFocus={(event) => event.currentTarget.select()} />
              </label>
            )}
            {confirmDiscard ? (
              <div className="mt-3 rounded border border-amber-200 p-2">
                <p className="text-sm">Discard this queued draft? The server record will not change.</p>
                <button type="button" className="workspace-button mt-2" onClick={() => setConfirmDiscard(false)}>Keep draft</button>{' '}
                <button type="button" className="workspace-button mt-2" onClick={() => void act(() => {
                  discardOfflineWrite(reviewedWrite.id);
                  closeReview();
                })}>Confirm discard</button>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="workspace-button" autoFocus onClick={closeReview}>Close review</button>
                {comparison.fields.length > 0 && <button type="button" className="workspace-button" onClick={() => void copyDraft()}>Copy pending values</button>}
                {target?.recordPath && <Link to={target.recordPath} className="workspace-button" onClick={closeReview}>Open record to reapply</Link>}
                <button type="button" className="workspace-button" onClick={() => setConfirmDiscard(true)}>Discard draft</button>
              </div>
            )}
          </>
        )}
      </dialog>
      {saved.length > 0 && (
        <details className="mt-2">
          <summary>Recently saved</summary>
          <ul>{saved.map((write) => <li key={write.id}>{write.label} · Saved to server</li>)}</ul>
        </details>
      )}
    </section>
  );
}

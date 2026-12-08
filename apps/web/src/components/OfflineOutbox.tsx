import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  discardOfflineWrite, getOfflineQueue, getOfflineSavedWrites, isSavingOfflineWrite,
  retryOfflineWrite, subscribeOfflineQueue,
} from '../lib/api';

function readOutbox() {
  return {
    pending: getOfflineQueue().map((write) => ({ ...write, saving: isSavingOfflineWrite(write.id) })),
    saved: getOfflineSavedWrites(),
  };
}

export function OfflineOutbox() {
  const { isOffline, syncingQueue, syncOfflineQueue } = useAuth();
  const [{ pending, saved }, setOutbox] = useState(readOutbox);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => subscribeOfflineQueue(() => setOutbox(readOutbox())), []);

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
                <button type="button" className="workspace-button" disabled={isOffline || active || write.saving} onClick={() => void act(() => retryOfflineWrite(write.id))}>
                  {write.failure ? 'Retry' : 'Sync'}
                </button>
                <button type="button" className="workspace-button" disabled={active || write.saving} onClick={() => {
                  if (window.confirm(write.attempted
                    ? 'Stop retrying this change? It may already be saved on the server.'
                    : 'Cancel this unsaved change?')) void act(() => discardOfflineWrite(write.id));
                }}>
                  {write.attempted ? 'Stop retrying' : 'Cancel'}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {saved.length > 0 && (
        <details className="mt-2">
          <summary>Recently saved</summary>
          <ul>{saved.map((write) => <li key={write.id}>{write.label} · Saved to server</li>)}</ul>
        </details>
      )}
    </section>
  );
}

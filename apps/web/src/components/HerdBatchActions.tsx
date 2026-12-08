import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Rabbit } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';

type Action = 'move' | 'archive' | 'cards';
const LIMIT = 50;
const activity = new Set(['active', 'junior', 'for_sale', 'fostered']);
const actionLabels: Record<Action, string> = { move: 'Move cages', archive: 'Archive animals', cards: 'Prepare cage cards' };

export function canSelectForBatch(animal: Rabbit) {
  return animal.origin !== 'external' && activity.has(animal.status);
}

interface Preview {
  action: Action;
  token: string | null;
  items: Array<{
    id: string; name: string; tattoo: string; species: string; cage: string; status: string; listed: boolean;
    nextCage: string; nextStatus: string; skipReason: string | null;
  }>;
}
interface Undo { changedCount: number; undoToken: string }

function batchRequest<T>(action: string, payload: object) {
  // Staged actions depend on a timely server preview and cannot safely replay from an offline queue.
  return apiFetch<T>(`/herd/batch/${action}`, {
    method: 'POST', body: JSON.stringify(payload), signal: AbortSignal.timeout(15_000),
  });
}

export function HerdBatchActions({ active, selected, setSelected, visible, onChanged, onClose }: {
  active: boolean; selected: Set<string>; setSelected: React.Dispatch<React.SetStateAction<Set<string>>>;
  visible: Rabbit[]; onChanged: () => void; onClose: () => void;
}) {
  const [action, setAction] = useState<Action>('move');
  const [cage, setCage] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const eligible = visible.filter(canSelectForBatch);
  const affected = preview?.items.filter((item) => !item.skipReason) || [];
  const cardQuery = new URLSearchParams(affected.map((item) => ['animal', item.id])).toString();

  useEffect(() => {
    if (preview && !dialog.current?.open) dialog.current?.showModal();
  }, [preview]);

  async function run(work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      setError(err instanceof TypeError || (err instanceof DOMException && ['TimeoutError', 'AbortError'].includes(err.name))
        ? 'Could not reach RabbitTree. Reconnect, check the herd, and try again.'
        : message || 'The batch action could not be completed.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function showPreview(event: React.FormEvent) {
    event.preventDefault();
    if (!selected.size) return;
    void run(async () => {
      setPreview(await batchRequest<Preview>('preview', { action, cage, ids: [...selected] }));
    });
  }

  function applyPreview() {
    if (!preview?.token) return;
    const token = preview.token;
    void run(async () => {
      try {
        const result = await batchRequest<Undo>('apply', { token });
        setUndo(result);
        setNotice(`${result.changedCount} ${result.changedCount === 1 ? 'animal updated' : 'animals updated'}.`);
        setSelected(new Set());
        onChanged();
      } finally {
        dialog.current?.close();
      }
    });
  }

  function undoChange() {
    if (!undo) return;
    const current = undo;
    void run(async () => {
      const result = await batchRequest<{ changedCount: number }>('undo', { token: current.undoToken });
      setUndo(null);
      setNotice(`Undid the change for ${result.changedCount} ${result.changedCount === 1 ? 'animal' : 'animals'}.`);
      onChanged();
    });
  }

  return (
    <>
      {active && (
        <form onSubmit={showPreview} className="space-y-3 rounded-2xl border border-[#B7E4C7] bg-white p-4" aria-label="Herd batch actions">
          <fieldset disabled={busy} className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="mr-2 text-sm">{selected.size} selected (up to {LIMIT})</strong>
              <button type="button" disabled={!eligible.length || selected.size >= LIMIT} className="workspace-button"
                onClick={() => setSelected((previous) => new Set([...previous, ...eligible.map((animal) => animal.id)].slice(0, LIMIT)))}>
                Select visible
              </button>
              <button type="button" disabled={!selected.size} className="workspace-button" onClick={() => setSelected(new Set())}>Clear selection</button>
              <button type="button" className="workspace-button" onClick={onClose}>Exit selection</button>
            </div>
            <p className="text-xs text-stone-600">Selection is kept when you filter the list. Review each selected animal before continuing.</p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs font-semibold">Action
                <select value={action} onChange={(event) => setAction(event.target.value as Action)} className="mt-1 block min-h-11 rounded-lg border border-stone-300 px-2 text-sm">
                  <option value="move">Move to cage</option><option value="archive">Archive animals</option><option value="cards">Prepare cage cards</option>
                </select>
              </label>
              {action === 'move' && (
                <label className="text-xs font-semibold">Destination cage
                  <input required maxLength={40} value={cage} onChange={(event) => setCage(event.target.value)}
                    placeholder="e.g. A-12" className="mt-1 block min-h-11 w-full rounded-lg border border-stone-300 px-2 text-sm" />
                </label>
              )}
              <button type="submit" disabled={!selected.size} className="workspace-button min-h-11">
                {busy ? 'Working…' : 'Review selection'}
              </button>
            </div>
          </fieldset>
        </form>
      )}
      {(error || notice) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm">
          {notice && <span role="status">{notice}</span>}
          {undo && <button type="button" className="workspace-button" onClick={undoChange} disabled={busy}>Undo last batch</button>}
          {error && <p role="alert" className="text-red-700">{error}</p>}
        </div>
      )}

      <dialog ref={dialog} aria-labelledby="herd-batch-title" onClose={() => setPreview(null)}
        onCancel={(event) => { if (busyRef.current) event.preventDefault(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl p-4 shadow-xl backdrop:bg-black/50">
        {preview && (
          <>
            <h2 id="herd-batch-title" className="text-lg font-bold">{actionLabels[preview.action]}: review selection</h2>
            <p className="mt-1 text-sm text-stone-700">
              {affected.length} of {preview.items.length} selected can be processed.
              {preview.action === 'archive' && ' Archiving removes these animals from active herd and for-sale views; their records are kept.'}
            </p>
            <ul className="my-3 max-h-[46svh] divide-y overflow-y-auto rounded-xl border border-stone-200 p-2 text-sm">
              {preview.items.map((item) => (
                <li key={item.id} className="space-y-0.5 p-2 break-words">
                  <p><strong>{item.name}</strong>{item.tattoo && ` · #${item.tattoo}`} · {item.species === 'cavy' ? 'Cavy' : 'Rabbit'}</p>
                  <p className="text-xs text-stone-600">
                    {item.skipReason ? `Skipped: ${item.skipReason}`
                      : preview.action === 'move' ? `${item.cage || 'No cage'} → ${item.nextCage}`
                        : preview.action === 'archive' ? `${item.status.replaceAll('_', ' ')} → archived${item.listed ? ' · remove sale listing' : ''}`
                          : `Cage card for ${item.cage || 'unassigned cage'}`}
                  </p>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" autoFocus disabled={busy} className="workspace-button min-h-11" onClick={() => dialog.current?.close()}>Back</button>
              {preview.action === 'cards' ? affected.length > 0 && (
                <Link className="workspace-button min-h-11" to={`/cage-cards?${cardQuery}`} onClick={() => dialog.current?.close()}>Open selected cage cards</Link>
              ) : (
                <button type="button" disabled={busy || !preview.token} onClick={applyPreview}
                  className="min-h-11 rounded-xl bg-[#1B4332] px-3 text-sm font-semibold text-white disabled:opacity-50">
                  {busy ? 'Applying…' : preview.action === 'move' ? 'Confirm cage move' : 'Confirm archive'}
                </button>
              )}
            </div>
          </>
        )}
      </dialog>
    </>
  );
}

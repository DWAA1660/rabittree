import React, { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../lib/api';

interface TattooMatch {
  id: string;
  name: string;
  tattoo: string;
  status: string;
  cage?: string;
}

interface Conflict {
  tattoo: string;
  matches: TattooMatch[];
  matchCount: number;
}

function getConflict(error: unknown): Conflict | null {
  if (!(error instanceof ApiError) || error.status !== 409 || error.code !== 'duplicate_active_tattoo') return null;
  const body = error.responseBody as Partial<Conflict> | undefined;
  if (!body || typeof body.tattoo !== 'string' || !Array.isArray(body.matches)) return null;
  const matches = body.matches.filter((row) => row && typeof row.id === 'string' && typeof row.name === 'string'
    && typeof row.tattoo === 'string' && typeof row.status === 'string');
  if (!matches.length) return null;
  return { tattoo: body.tattoo, matches, matchCount: typeof body.matchCount === 'number' ? body.matchCount : matches.length };
}

export function useTattooConfirmation() {
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const complete = useRef<((approved: boolean) => void) | null>(null);
  const pending = useRef(false);
  const mounted = useRef(false);
  const heading = useId();
  const description = useId();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      complete.current?.(false);
      complete.current = null;
    };
  }, []);

  useEffect(() => {
    if (conflict && !dialog.current?.open) dialog.current?.showModal();
  }, [conflict]);

  function answer(approved: boolean) {
    const resolver = complete.current;
    complete.current = null;
    dialog.current?.close();
    setConflict(null);
    resolver?.(approved);
  }

  async function saveWithTattooConfirmation<T>(save: (override: boolean) => Promise<T>): Promise<T | null> {
    if (pending.current) return null;
    pending.current = true;
    try {
      try {
        return await save(false);
      } catch (error) {
        const details = getConflict(error);
        if (!details) throw error;
        if (!mounted.current) return null;
        const approved = await new Promise<boolean>((resolve) => {
          complete.current = resolve;
          setConflict(details);
        });
        return approved && mounted.current ? await save(true) : null;
      }
    } finally {
      pending.current = false;
    }
  }

  const tattooConfirmationDialog = (
    <dialog ref={dialog} aria-labelledby={heading} aria-describedby={description}
      onCancel={(event) => { event.preventDefault(); answer(false); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 shadow-xl backdrop:bg-black/50">
      {conflict && (
        <>
          <h2 id={heading} className="text-lg font-bold text-[#1C241E]">Tattoo or ear tag already in use</h2>
          <p id={description} className="mt-2 text-sm text-stone-700">
            <strong>{conflict.tattoo}</strong> matches an active animal of the same species. Two animals with the same ID can make barn lookup ambiguous.
          </p>
          <ul className="my-3 max-h-40 space-y-1 overflow-y-auto rounded-xl bg-amber-50 p-3 text-sm">
            {conflict.matches.map((match) => (
              <li key={match.id}><strong>{match.name}</strong> · {match.tattoo} · {match.status.replaceAll('_', ' ')}{match.cage ? ` · Cage ${match.cage}` : ''}</li>
            ))}
            {conflict.matchCount > conflict.matches.length && <li>And {conflict.matchCount - conflict.matches.length} more.</li>}
          </ul>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" autoFocus onClick={() => answer(false)} className="min-h-11 rounded-xl border border-stone-300 px-3 text-sm font-semibold">
              Go back
            </button>
            <button type="button" onClick={() => answer(true)} className="min-h-11 rounded-xl bg-[#1B4332] px-3 text-sm font-semibold text-white">
              Keep duplicate and save
            </button>
          </div>
        </>
      )}
    </dialog>
  );

  return { saveWithTattooConfirmation, tattooConfirmationDialog };
}

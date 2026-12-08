import { useId, useRef, useState } from 'react';
import { Scale } from 'lucide-react';
import { formatWeight, localDateKey, type Kit, type WeightUnit } from '@rabbittree/shared';
import { apiFetch, isOfflineQueued, type OfflineQueuedResult } from '../lib/api';
import {
  batchWeightDraftKey, batchWeightUnit, BATCH_WEIGHT_UNITS, parseBatchWeight,
  readBatchWeightDraft, writeBatchWeightDraft, type BatchWeightDraft, type BatchWeightUnit,
} from '../lib/batchWeights';

export function BatchWeighKits({
  owner, litterId, kits, preferredUnit, timeZone, onSaved,
}: {
  owner: string; litterId: string; kits: Kit[]; preferredUnit?: WeightUnit;
  timeZone?: string | null; onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const weightInput = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const titleId = useId();
  const activeKitTextId = useId();
  const storedKey = batchWeightDraftKey(owner, litterId);
  const available = kits.filter((kit) => kit.status !== 'died');
  const empty = (): BatchWeightDraft => ({
    unit: batchWeightUnit(preferredUnit),
    date: localDateKey(undefined, timeZone ?? undefined),
    values: {},
    activeKitId: available[0]?.id ?? '',
  });
  const [draft, setDraft] = useState(() => readBatchWeightDraft(localStorage, storedKey, empty()));
  const [reviewing, setReviewing] = useState(false);
  const [stored, setStored] = useState(true);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const ix = Math.max(0, available.findIndex((kit) => kit.id === draft.activeKitId));
  const kit = available[ix];
  const value = kit ? draft.values[kit.id] ?? '' : '';
  const entryError = Boolean(value.trim()) && parseBatchWeight(value, draft.unit) === null;
  const unitLabel = BATCH_WEIGHT_UNITS.find((unit) => unit.id === draft.unit)?.label ?? draft.unit;
  const entries = available.flatMap(({ id }) => {
    const weightGrams = parseBatchWeight(draft.values[id] ?? '', draft.unit);
    return weightGrams === null ? [] : [{ kitId: id, weightGrams }];
  });
  const invalid = available.filter(({ id }) => draft.values[id]?.trim() && parseBatchWeight(draft.values[id], draft.unit) === null);
  const retired = Object.keys(draft.values).filter((id) => draft.values[id]?.trim() && !available.some((entry) => entry.id === id));
  const hasInput = Object.values(draft.values).some((v) => v !== '');
  if (!available.length && !retired.length) return null;

  function update(next: BatchWeightDraft) {
    setDraft(next);
    setStored(writeBatchWeightDraft(localStorage, storedKey, next));
    setStatus('');
    setError('');
  }

  function open() {
    if (!hasInput) {
      const blank = empty();
      setDraft(blank);
      setStored(true);
    }
    setStatus('');
    setError('');
    setReviewing(!available.length);
    dialog.current?.showModal();
    if (available.length) weightInput.current?.focus();
  }

  function chooseKit(targetId: string) {
    update({ ...draft, activeKitId: targetId });
    setReviewing(false);
  }

  function advance(skip = false) {
    if (!kit) return;
    if (!skip && (!value.trim() || entryError)) {
      setError(`Enter a positive weight in ${unitLabel.toLowerCase()} or skip this kit.`);
      weightInput.current?.focus();
      return;
    }
    const nextValues = { ...draft.values };
    if (skip) delete nextValues[kit.id];
    const next = available[ix + 1];
    update({ ...draft, values: nextValues, activeKitId: next?.id ?? kit.id });
    if (!next) setReviewing(true);
    else weightInput.current?.focus();
  }

  async function save() {
    if (inFlight.current || !entries.length || !draft.date || invalid.length || retired.length) return;
    setError('');
    setStatus('');
    inFlight.current = true;
    setSaving(true);
    try {
      const result = await apiFetch<{ loggedCount: number } | OfflineQueuedResult>(
        `/litters/${encodeURIComponent(litterId)}/batch-weights`, {
          method: 'POST', body: JSON.stringify({ recordedAt: draft.date, entries }),
        },
      );
      const queued = isOfflineQueued(result);
      if (!queued && result?.loggedCount !== entries.length) throw new Error('The server did not confirm the full batch.');
      setDraft(empty());
      setStored(writeBatchWeightDraft(localStorage, storedKey, null));
      setStatus(queued
        ? `${entries.length} ${entries.length === 1 ? 'weight' : 'weights'} queued in the offline outbox. Not saved to the server yet.`
        : `${entries.length} ${entries.length === 1 ? 'weight' : 'weights'} saved.`);
      if (!queued) onSaved();
    } catch (failure) {
      const reason = failure instanceof Error ? failure.message : 'Unknown error';
      setError(`Could not confirm this batch: ${reason} Your draft is still here.`);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" onClick={open} className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#B7E4C7] bg-[#EDF6F0] px-3 py-1.5 text-xs font-bold text-[#1B4332]">
        <Scale className="h-3.5 w-3.5" /> Batch Weigh All Kits{hasInput ? ' · Resume draft' : ''}
      </button>
      <dialog ref={dialog} aria-labelledby={titleId} className="m-auto max-h-[90dvh] w-[min(92vw,28rem)] overflow-y-auto rounded-2xl bg-white p-4 text-stone-900 shadow-xl backdrop:bg-black/50"
        onCancel={(e) => { if (saving) e.preventDefault(); }}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 id={titleId} className="font-bold">Batch Weigh Entire Litter</h3>
          <button type="button" className="workspace-button min-h-11" disabled={saving} onClick={() => dialog.current?.close()}>
            {hasInput ? 'Close draft' : 'Close'}
          </button>
        </div>
        <fieldset disabled={saving} className="min-w-0 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="block min-w-0 text-sm">Weigh-in date
              <input type="date" value={draft.date} onChange={(e) => update({ ...draft, date: e.target.value })}
                className="block min-h-11 w-full min-w-0 rounded-lg border border-stone-300 px-2 text-base" />
            </label>
            <label className="block min-w-0 text-sm">Batch unit
              <select value={draft.unit} disabled={hasInput} onChange={(e) => update({ ...draft, unit: e.target.value as BatchWeightUnit })}
                className="block min-h-11 w-full min-w-0 rounded-lg border border-stone-300 px-2 text-base">
                {BATCH_WEIGHT_UNITS.map((unit) => <option key={unit.id} value={unit.id}>{unit.label}</option>)}
              </select>
            </label>
          </div>
          <p role="status" className="text-sm font-semibold">{entries.length} {entries.length === 1 ? 'unsaved weight' : 'unsaved weights'} · {unitLabel}</p>
          {status && <p role="status" className="text-sm text-[#1B4332]">{status}</p>}
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
          {!stored && <p role="alert" className="text-sm text-red-800">Could not update the local draft. Keep this page open until the batch is saved.</p>}
          {retired.length > 0 && <div className="rounded-lg border border-amber-300 p-2 text-sm">
            {retired.length} draft {retired.length === 1 ? 'weight is' : 'weights are'} for kits no longer available in this litter.
            <button type="button" className="workspace-button mt-1" onClick={() => update({
              ...draft, values: Object.fromEntries(Object.entries(draft.values).filter(([id]) => !retired.includes(id))),
            })}>Remove unavailable entries</button>
          </div>}
          {/* Keep the same input node as the kit advances so touch keyboards can stay open. */}
          <div hidden={reviewing || !kit} className="space-y-2 rounded-lg bg-stone-50 p-3">
            {kit && <p id={activeKitTextId} aria-live="polite" className="text-sm font-semibold">
              Kit {ix + 1} of {available.length}: {kit.name || 'Unnamed kit'}{kit.tattoo ? ` (${kit.tattoo})` : ''}
              {kit.currentWeightGrams ? <span className="block font-normal">Last weight: {formatWeight(kit.currentWeightGrams, draft.unit)}</span> : null}
            </p>}
            <label className="block text-sm">Weight ({unitLabel})
              <input ref={weightInput} type="text" inputMode="decimal" enterKeyHint="next" autoComplete="off" aria-describedby={activeKitTextId}
                maxLength={20} value={value} onChange={(e) => kit && update({ ...draft, activeKitId: kit.id, values: { ...draft.values, [kit.id]: e.target.value } })}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); advance(); } }}
                className="block min-h-12 w-full rounded-lg border border-stone-300 bg-white px-3 text-base" />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button type="button" className="workspace-button min-h-12" disabled={ix === 0} onClick={() => {
                const previous = available[ix - 1];
                if (previous) chooseKit(previous.id);
                weightInput.current?.focus();
              }}>Back</button>
              <button type="button" className="workspace-button min-h-12" onClick={() => advance(true)}>Skip Kit</button>
              <button type="button" className="workspace-button workspace-button-primary min-h-12" onClick={() => advance()}>
                {ix < available.length - 1 ? 'Next Kit' : 'Review'}
              </button>
            </div>
            {hasInput && <button type="button" className="workspace-button" onClick={() => setReviewing(true)}>Review entered weights</button>}
          </div>
          {reviewing && !status && (
            <>
              <ul className="max-h-52 divide-y overflow-y-auto rounded-lg border border-stone-200">
                {available.map((item, index) => (
                  <li key={item.id}>
                    <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm" onClick={() => chooseKit(item.id)}>
                      <span>{item.name || `Kit ${index + 1}`}{item.tattoo ? ` (${item.tattoo})` : ''}</span>
                      <span>{draft.values[item.id] ? `${draft.values[item.id]} ${draft.unit === 'lbs' ? 'lb' : draft.unit}${invalid.includes(item) ? ' (check)' : ''}` : 'Skipped / not entered'}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="workspace-button workspace-button-primary min-h-12 w-full"
                disabled={!entries.length || !draft.date || !!invalid.length || !!retired.length} onClick={() => void save()}>
                {saving ? 'Saving…' : `Save ${entries.length} ${entries.length === 1 ? 'weight' : 'weights'}`}
              </button>
            </>
          )}
        </fieldset>
      </dialog>
    </>
  );
}

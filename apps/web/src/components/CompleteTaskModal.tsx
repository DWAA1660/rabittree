import { localDateKey } from '@rabbittree/shared';
import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ClipboardCheck, X } from 'lucide-react';
import { lbsOzToGramsExact, type HealthRecordType, type Task, type TaskCompletionData } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export type TaskCompletionKind =
  | 'palpation'
  | 'nest_box'
  | 'kindle'
  | 'wean'
  | 'litter_log'
  | 'weight'
  | 'health'
  | null;

export function getTaskCompletionKind(task: Task): TaskCompletionKind {
  const title = (task.title || '').toLowerCase();
  const cat = (task.category || '').toLowerCase();
  const isCavy = task.litterSpecies === 'cavy' || task.rabbitSpecies === 'cavy';

  if (task.litterId) {
    if (!isCavy && title.includes('palpat')) return 'palpation';
    if (!isCavy && title.includes('nest box') && !title.includes('remove')) return 'nest_box';
    if (title.includes('kindl') || title.includes('farrow') || title.includes('birth date') || title.includes('expected birth')) {
      return 'kindle';
    }
    if (title.includes('wean')) return 'wean';
    // Any other breeding/litter milestone (e.g. remove sow from boar's cage, mid-gestation check, birthing pen, separate boar pups)
    return 'litter_log';
  }

  if (task.rabbitId) {
    if (cat === 'health' || title.includes('medicat') || title.includes('treat') || title.includes('vaccin') || title.includes('deworm')) {
      return 'health';
    }
    if (title.includes('weigh')) return 'weight';
  }

  return null;
}

export function CompleteTaskModal({
  task,
  onClose,
  onCompleted,
}: {
  task: Task;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const panel = dialog.current;
    if (panel && !panel.open) panel.showModal();
    return () => { if (panel?.open) panel.close(); };
  }, []);
  const kind = getTaskCompletionKind(task);
  const isCavy = task.litterSpecies === 'cavy' || task.rabbitSpecies === 'cavy';
  const { settings } = useAuth();
  const today = localDateKey(undefined, settings?.timeZone ?? undefined);

  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [palpationResult, setPalpationResult] = useState<'positive' | 'negative'>('positive');
  const [bornAlive, setBornAlive] = useState(isCavy ? '3' : '6');
  const [bornDead, setBornDead] = useState('0');
  const [weightLbs, setWeightLbs] = useState('');
  const [weightOz, setWeightOz] = useState('');
  const [recordType, setRecordType] = useState<HealthRecordType>('treatment');
  const [medication, setMedication] = useState('');
  const [dosage, setDosage] = useState('');
  const [withdrawalDays, setWithdrawalDays] = useState('0');
  const [saving, setSaving] = useState(false);

  const isWeightMilestone =
    kind === 'weight' || (kind === 'litter_log' && (task.title || '').toLowerCase().includes('weigh'));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      let completionData: TaskCompletionData | undefined;
      if (kind) {
        const lbs = Number(weightLbs || 0);
        const oz = Number(weightOz || 0);
        const weightGrams = lbs > 0 || oz > 0 ? lbsOzToGramsExact(lbs, oz) : undefined;

        completionData = {
          action: kind,
          date,
          notes: notes.trim(),
          ...(kind === 'palpation' ? { palpationResult } : {}),
          ...(kind === 'kindle' ? { bornAlive: Number(bornAlive || 0), bornDead: Number(bornDead || 0) } : {}),
          ...(isWeightMilestone && weightGrams ? { weightGrams } : {}),
          ...(kind === 'health'
            ? {
                recordType,
                medication: medication.trim(),
                dosage: dosage.trim(),
                withdrawalDays: Number(withdrawalDays || 0),
              }
            : {}),
        };
      }

      await apiFetch(`/tasks/${task.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: 'completed',
          completionData,
        }),
      });
      onCompleted();
    } finally {
      setSaving(false);
    }
  }

  const destinationLabel =
    kind === 'palpation' || kind === 'nest_box' || kind === 'kindle' || kind === 'wean' || kind === 'litter_log'
      ? `Saves automatically to Breeding / Litter ${task.litterCode || ''}`
      : kind === 'health'
        ? `Saves automatically to Health Records for ${task.rabbitName || 'this animal'}`
        : kind === 'weight'
          ? `Saves automatically to Weight Chart for ${task.rabbitName || 'this animal'}`
          : 'Marks task completed';

  return (
    <dialog
      ref={dialog}
      aria-label="Complete and record task"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-[#E5E2D8] bg-white shadow-xl backdrop:bg-black/50"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
      }}
    >
      <div className="px-5 py-4 border-b border-stone-200 flex items-start justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B4332]">
            <ClipboardCheck className="w-4 h-4" /> Complete &amp; Record Task
          </div>
          <h2 className="font-bold text-base text-[#1C241E] mt-0.5">{task.title}</h2>
          <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">{destinationLabel}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close task completion"
          className="size-11 shrink-0 rounded-lg inline-flex items-center justify-center hover:bg-stone-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {/* PALPATION QUESTIONS */}
        {kind === 'palpation' && (
          <div className="space-y-2">
            <label className="block text-xs font-bold text-stone-700">Palpation Result *</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPalpationResult('positive')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                  palpationResult === 'positive'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-stone-700 border-stone-300 hover:bg-emerald-50'
                }`}
              >
                ✓ Positive (Pregnant)
              </button>
              <button
                type="button"
                onClick={() => setPalpationResult('negative')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                  palpationResult === 'negative'
                    ? 'bg-rose-700 text-white border-rose-700'
                    : 'bg-white text-stone-700 border-stone-300 hover:bg-rose-50'
                }`}
              >
                ✕ Negative (Open)
              </button>
            </div>
          </div>
        )}

        {/* KINDLING / CAVY BIRTH QUESTIONS */}
        {kind === 'kindle' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isCavy ? 'Pups Born Alive *' : 'Kits Born Alive *'}
              </label>
              <input
                type="number"
                min="0"
                max="25"
                required
                value={bornAlive}
                onChange={(e) => setBornAlive(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">Stillborn / DOA</label>
              <input
                type="number"
                min="0"
                max="25"
                value={bornDead}
                onChange={(e) => setBornDead(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
            </div>
          </div>
        )}

        {/* WEIGHT QUESTIONS */}
        {isWeightMilestone && task.rabbitId && (
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1 [overflow-wrap:anywhere]">
              Weight ({task.rabbitName || (isCavy ? 'Sow' : 'Animal')}) — lbs &amp; oz
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="0"
                step="any"
                value={weightLbs}
                onChange={(e) => setWeightLbs(e.target.value)}
                placeholder="lbs (e.g. 2)"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              <input
                type="number"
                min="0"
                step="any"
                value={weightOz}
                onChange={(e) => setWeightOz(e.target.value)}
                placeholder="oz (e.g. 4.5)"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
            </div>
          </div>
        )}

        {/* HEALTH / TREATMENT QUESTIONS */}
        {kind === 'health' && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">Record Type</label>
              <select
                value={recordType}
                onChange={(e) => setRecordType(e.target.value as HealthRecordType)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
              >
                <option value="treatment">Treatment</option>
                <option value="vaccination">Vaccination</option>
                <option value="checkup">Checkup</option>
                <option value="illness">Illness / Injury</option>
                <option value="nail_trim">Nail Trim / Grooming</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">Medication / Product</label>
                <input
                  value={medication}
                  onChange={(e) => setMedication(e.target.value)}
                  placeholder="e.g. Ivermectin"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">Dosage</label>
                <input
                  value={dosage}
                  onChange={(e) => setDosage(e.target.value)}
                  placeholder="e.g. 0.2 ml"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">Withdrawal Days (if meat)</label>
              <input
                type="number"
                min="0"
                value={withdrawalDays}
                onChange={(e) => setWithdrawalDays(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
            </div>
          </div>
        )}

        {/* DATE + NOTES */}
        <div>
          <label className="block text-xs font-bold text-stone-700 mb-1">Date Completed</label>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-stone-700 mb-1">Notes / Observations</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={
              kind === 'palpation'
                ? 'e.g. Felt 5–6 grape-sized kits clearly'
                : kind === 'nest_box'
                  ? 'e.g. Added fresh hay & pine shavings, doe already carrying hay'
                  : kind === 'kindle'
                    ? isCavy
                      ? 'e.g. All pups active, eyes open, nursing well'
                      : 'e.g. Nice fur nest, all kits warm and fed'
                    : isCavy
                      ? 'e.g. Returned sow to her cage, calm & healthy'
                      : 'Optional notes to save with this record...'
            }
            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-stone-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4" />
            {saving ? 'Saving...' : 'Complete & Save Record'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

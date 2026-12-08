import { localDateKey } from '@rabbittree/shared';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, HeartPulse, Pencil, Plus, Trash2 } from 'lucide-react';
import { addDays, formatCurrency, type HealthRecord, type Rabbit } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

type LinkedHealthRecord = HealthRecord & {
  expenseId?: string | null;
  expenseAmountCents?: number | null;
  pendingFollowUpCount?: number;
};

type ExpenseHistory = {
  changedAt: string;
  before: { amountCents: number; date: string; description: string };
  after: { amountCents: number; date: string; description: string };
};

export function HealthPage() {
  const { settings } = useAuth();
  const [records, setRecords] = useState<LinkedHealthRecord[]>([]);
  const [rabbits, setRabbits] = useState<Rabbit[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LinkedHealthRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const deletingRef = useRef(false);
  const [queuedDeletions, setQueuedDeletions] = useState<string[]>([]);
  const [historyRecord, setHistoryRecord] = useState<string | null>(null);
  const [expenseHistory, setExpenseHistory] = useState<ExpenseHistory[] | null>(null);
  const [historyError, setHistoryError] = useState('');
  const historyRequest = useRef(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saveStatus, setSaveStatus] = useState('');
  const [form, setForm] = useState({
    rabbitId: '',
    recordType: 'treatment' as HealthRecord['recordType'],
    title: '',
    date: localDateKey(undefined, settings?.timeZone ?? undefined),
    medication: '',
    dosage: '',
    withdrawalDays: '',
    followUpDate: '',
    costDollars: '',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [h, r] = await Promise.all([
        apiFetch<LinkedHealthRecord[]>('/health'),
        apiFetch<Rabbit[]>('/rabbits'),
      ]);
      setRecords(h);
      setRabbits(r);
      setForm((f) => r.length && !f.rabbitId ? { ...f, rabbitId: r[0].id } : f);
    } catch {
      setLoadError('Could not load health records and animals. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function startEdit(h: HealthRecord) {
    setSaveError('');
    setSaveStatus('');
    setEditingId(h.id);
    setForm({
      rabbitId: h.rabbitId,
      recordType: h.recordType,
      title: h.title,
      date: h.date,
      medication: h.medication,
      dosage: h.dosage,
      withdrawalDays: h.withdrawalDays !== null ? String(h.withdrawalDays) : '',
      followUpDate: h.followUpDate || '',
      costDollars: h.costCents ? String(h.costCents / 100) : '',
      notes: h.notes,
    });
  }

  function resetForm() {
    setSaveError('');
    setSaveStatus('');
    setEditingId(null);
    setForm((f) => ({ ...f, title: '', medication: '', dosage: '', withdrawalDays: '', followUpDate: '', costDollars: '', notes: '' }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    setSaveStatus('');
    const payload = {
      rabbitId: form.rabbitId,
      recordType: form.recordType,
      title: form.title,
      date: form.date,
      medication: form.medication,
      dosage: form.dosage,
      withdrawalDays: form.withdrawalDays ? Number(form.withdrawalDays) : null,
      followUpDate: form.followUpDate || null,
      costCents: form.costDollars ? Math.round(Number(form.costDollars) * 100) : null,
      notes: form.notes,
      createFollowUpTask: true,
    };
    try {
      const result = await apiFetch<HealthRecord | { offlineQueued: true }>(
        editingId ? `/health/${editingId}` : '/health',
        { method: editingId ? 'PUT' : 'POST', body: JSON.stringify(payload) },
      );
      resetForm();
      if ('offlineQueued' in result) {
        setSaveStatus(''); // The outbox tracks this change until the server confirms it.
      } else {
        setSaveStatus('Health record saved.');
      }
      void load();
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      setSaveError(detail ? `Could not save the health record: ${detail}. Please try again.` : 'Could not save the health record. Please try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    if (deleteTarget && !deleteDialog.current?.open) deleteDialog.current?.showModal();
  }, [deleteTarget]);

  function askDelete(record: LinkedHealthRecord) {
    setDeleteError('');
    setDeleteTarget(record);
  }

  async function handleDelete() {
    if (!deleteTarget || deletingRef.current) return;
    const id = deleteTarget.id;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError('');
    try {
      const result = await apiFetch<{ ok?: boolean; offlineQueued?: boolean }>(`/health/${id}`, { method: 'DELETE' });
      if (editingId === id) resetForm();
      if (result.offlineQueued) {
        setQueuedDeletions((queued) => [...queued, id]);
        setSaveStatus('Deletion queued. The record has not been deleted from the server yet.');
      } else {
        setRecords((current) => current.filter((record) => record.id !== id));
        setSaveStatus('Health record deleted.');
        void load();
      }
      deleteDialog.current?.close();
    } catch {
      setDeleteError('Could not delete the health record. Try again or cancel.');
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  }

  async function toggleExpenseHistory(id: string) {
    const request = ++historyRequest.current;
    setHistoryError('');
    setExpenseHistory(null);
    if (historyRecord === id) {
      setHistoryRecord(null);
      return;
    }
    setHistoryRecord(id);
    try {
      const result = await apiFetch<{ history: ExpenseHistory[] }>(`/health/${id}/expense`);
      if (historyRequest.current === request) setExpenseHistory(result.history);
    } catch {
      if (historyRequest.current === request) setHistoryError('Could not load expense history.');
    }
  }

  const today = localDateKey(undefined, settings?.timeZone ?? undefined);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1C241E]">Health</h1>
        <p className="text-sm text-stone-600">
          Log treatments, vaccines, illnesses, meat withdrawal periods, and auto-schedule follow-up tasks.
        </p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <form onSubmit={handleSubmit} aria-busy={saving} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3 h-fit">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
              <HeartPulse className="w-4 h-4 text-[#1B4332]" /> {editingId ? 'Edit Health Entry' : 'Log Health Entry'}
            </div>
            {editingId && (
              <button type="button" disabled={saving} onClick={resetForm} className="text-xs font-semibold text-stone-500 hover:underline cursor-pointer">
                Cancel
              </button>
            )}
          </div>
          {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
          {saveStatus && <p role="status" className="text-sm text-emerald-800">{saveStatus}</p>}
          <fieldset disabled={saving} className="min-w-0 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Rabbit</label>
              <select
                required
                value={form.rabbitId}
                onChange={(e) => setForm({ ...form, rabbitId: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
              >
                {rabbits.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} {r.tattoo ? `(${r.tattoo})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Type</label>
                <select
                  value={form.recordType}
                  onChange={(e) => setForm({ ...form, recordType: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                >
                  <option value="treatment">Treatment</option>
                  <option value="medication">Medication</option>
                  <option value="vaccination">Vaccination</option>
                  <option value="illness">Illness</option>
                  <option value="injury">Injury</option>
                  <option value="vet_visit">Vet Visit</option>
                  <option value="grooming">Grooming / Nails</option>
                  <option value="quarantine">Quarantine</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
            </div>
            <input
              required
              placeholder="Title (e.g. RHDV2 Booster, Ear Mite Dose)"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Medication"
                value={form.medication}
                onChange={(e) => setForm({ ...form, medication: e.target.value })}
                className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              <input
                placeholder="Dosage"
                value={form.dosage}
                onChange={(e) => setForm({ ...form, dosage: e.target.value })}
                className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-stone-600 mb-1">Withdrawal (d)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="28"
                  value={form.withdrawalDays}
                  onChange={(e) => setForm({ ...form, withdrawalDays: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-stone-600 mb-1">Follow-up</label>
                <input
                  type="date"
                  value={form.followUpDate}
                  onChange={(e) => setForm({ ...form, followUpDate: e.target.value })}
                  className="w-full px-2 py-2 rounded-xl border border-stone-300 text-xs"
                />
              </div>
              <div>
                <label htmlFor="health-cost" className="block text-[11px] font-semibold text-stone-600 mb-1">Cost ({settings?.currency || 'USD'})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  id="health-cost"
                  aria-describedby="health-cost-effects"
                  value={form.costDollars}
                  onChange={(e) => setForm({ ...form, costDollars: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-300 text-sm"
                />
                <p id="health-cost-effects" className="mt-1 text-xs text-stone-600">
                  {!editingId ? 'A cost also creates an expense in Finances.'
                    : records.find((record) => record.id === editingId)?.expenseId
                      ? 'Changing the cost updates the linked expense. Clearing the cost leaves a zero-amount entry and keeps its history.'
                      : 'This record has no linked expense. Changes will not affect Finances.'}
                </p>
              </div>
            </div>
            <textarea
              rows={2}
              placeholder="Symptoms, observations, vet instructions..."
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
            <button
              type="submit"
              disabled={loading || !form.rabbitId}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#1B4332] text-white text-sm font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" /> {saving ? 'Saving…' : saveError ? 'Retry Save' : editingId ? 'Update Health Record' : 'Save Health Record'}
            </button>
          </fieldset>
        </form>

        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5E2D8] divide-y divide-stone-100">
          {loadError && (
            <div role="alert" className="p-4 text-sm text-red-700">
              {loadError}{' '}
              <button type="button" onClick={() => void load()} disabled={loading} className="font-semibold underline">Retry</button>
            </div>
          )}
          {loading && <p role="status" className="p-4 text-sm text-stone-600">Loading health records…</p>}
          {!loading && !loadError && !records.length && (
            <div className="p-10 text-center text-stone-500 text-sm">No medical records logged yet.</div>
          )}
          {records.map((h) => {
              const clearDate = h.withdrawalDays ? addDays(h.date, h.withdrawalDays) : null;
              const withdrawalActive = clearDate && clearDate >= today;
              return (
                <div key={h.id} className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-[#1C241E]">{h.title}</span>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                        {h.recordType.replace('_', ' ')}
                      </span>
                      {withdrawalActive && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          <AlertTriangle className="w-3 h-3" /> Withdrawal until {clearDate}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-stone-600">
                      Rabbit:{' '}
                      <Link to={`/rabbits/${h.rabbitId}`} className="font-semibold text-[#1B4332] hover:underline">
                        {h.rabbitName}
                      </Link>{' '}
                      • {h.date}
                      {h.medication ? ` • ${h.medication} (${h.dosage})` : ''}
                      {h.costCents ? ` • ${formatCurrency(h.costCents, settings?.currency)}` : ''}
                    </div>
                    {h.notes && <p className="text-xs text-stone-500">{h.notes}</p>}
                    {h.expenseId && (
                      <div className="text-xs text-stone-600">
                        <Link to={`/finances#expense-${h.expenseId}`} className="font-semibold text-[#1B4332] underline">
                          Linked expense: {formatCurrency(h.expenseAmountCents ?? 0, settings?.currency)}
                        </Link>
                        {' · '}
                        <button type="button" onClick={() => void toggleExpenseHistory(h.id)} aria-expanded={historyRecord === h.id}
                          className="min-h-8 font-semibold text-[#1B4332] underline">
                          {historyRecord === h.id ? 'Hide expense history' : 'Show expense history'}
                        </button>
                        {historyRecord === h.id && (
                          historyError ? <p role="alert">{historyError}</p>
                            : expenseHistory ? (expenseHistory.length ? (
                              <ol className="space-y-1">
                                {expenseHistory.map((event, index) => (
                                  <li key={index}>
                                    {new Date(event.changedAt).toLocaleString()}: {formatCurrency(event.before.amountCents, settings?.currency)}
                                    {' → '}{formatCurrency(event.after.amountCents, settings?.currency)}
                                  </li>
                                ))}
                              </ol>
                            ) : <p>No changes from this health record yet.</p>) : <p role="status">Loading expense history…</p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button disabled={saving} onClick={() => startEdit(h)} className="text-stone-400 hover:text-[#1B4332] cursor-pointer" title="Edit record">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" disabled={saving || queuedDeletions.includes(h.id)} onClick={() => askDelete(h)}
                      className="min-h-10 min-w-10 flex justify-center items-center rounded-lg text-stone-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 cursor-pointer"
                      aria-label={`Delete health record: ${h.title}`}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      </div>
      <dialog ref={deleteDialog} aria-labelledby="health-delete-title" aria-describedby="health-delete-impact"
        onClose={() => setDeleteTarget(null)}
        onCancel={(event) => { if (deletingRef.current) event.preventDefault(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 shadow-xl backdrop:bg-black/50">
        {deleteTarget && (
          <>
            <h2 id="health-delete-title" className="font-bold text-lg">Delete health record?</h2>
            <div id="health-delete-impact" className="mt-2 space-y-2 text-sm text-stone-700">
              <p><strong>{deleteTarget.title}</strong> for <strong>{deleteTarget.rabbitName || 'this animal'}</strong> on {deleteTarget.date}.</p>
              <p>Pending linked follow-up reminders will be removed{deleteTarget.pendingFollowUpCount ? ` (${deleteTarget.pendingFollowUpCount})` : ''}. Completed tasks stay in your history.</p>
              <p>{deleteTarget.expenseId ? 'The linked expense and its audit history will stay in Finances.' : 'Expenses in Finances won’t be removed.'}</p>
              <p>This cannot be undone.</p>
            </div>
            {deleteError && <p role="alert" className="mt-2 text-sm text-red-700">{deleteError}</p>}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" autoFocus disabled={deleting} onClick={() => deleteDialog.current?.close()}
                className="min-h-11 rounded-xl border border-stone-300 px-4 text-sm font-semibold">Cancel</button>
              <button type="button" disabled={deleting} onClick={() => void handleDelete()}
                className="min-h-11 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-60">
                {deleting ? 'Deleting…' : 'Delete record'}
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}

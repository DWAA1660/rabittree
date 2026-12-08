import { localDateKey } from '@rabbittree/shared';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, HeartPulse, Pencil, Plus, Trash2 } from 'lucide-react';
import { addDays, formatCurrency, type HealthRecord, type Rabbit } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function HealthPage() {
  const { settings } = useAuth();
  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [rabbits, setRabbits] = useState<Rabbit[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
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
        apiFetch<HealthRecord[]>('/health'),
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

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/health/${id}`, { method: 'DELETE' });
      void load();
    } catch {
      setLoadError('Could not delete the health record. Please try again.');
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
                <label className="block text-[11px] font-semibold text-stone-600 mb-1">Cost ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={form.costDollars}
                  onChange={(e) => setForm({ ...form, costDollars: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-300 text-sm"
                />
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
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button disabled={saving} onClick={() => startEdit(h)} className="text-stone-400 hover:text-[#1B4332] cursor-pointer" title="Edit record">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button disabled={saving} onClick={() => handleDelete(h.id)} className="text-stone-300 hover:text-red-500 cursor-pointer" title="Delete record">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}

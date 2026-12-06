import React, { useState } from 'react';
import { Calendar, Check, Download, ExternalLink, Save, Upload } from 'lucide-react';
import type { RabbitrySettings } from '@rabbittree/shared';
import { apiFetch, apiUrl, downloadWithAuth } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function SettingsPage() {
  const { settings, setSettings } = useAuth();
  const [form, setForm] = useState<RabbitrySettings | null>(settings);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [restoreMsg, setRestoreMsg] = useState('');

  async function handleRestoreBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreMsg('');
    setError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await apiFetch<{ restoredRabbits: number; restoredLitters: number; restoredTransactions: number }>(
        '/import/json',
        { method: 'POST', body: JSON.stringify(parsed) }
      );
      setRestoreMsg(
        `Restored ${res.restoredRabbits} rabbits, ${res.restoredLitters} litters, and ${res.restoredTransactions} transactions!`
      );
    } catch (err: any) {
      setError(err.message || 'Invalid backup file');
    }
    e.target.value = '';
  }

  if (!form) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaved(false);
    try {
      const updated = await apiFetch<RabbitrySettings>('/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      setSettings(updated);
      setForm(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err: any) {
      setError(err.message);
    }
  }

  const publicUrl = `${window.location.origin}/r/${form.slug}`;
  const icsUrl = `${window.location.origin}${apiUrl(`/api/v1/calendar/${form.calendarToken}.ics`)}`;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-[#1C241E]">Rabbitry Settings & Backups</h1>
        <p className="text-sm text-stone-600">
          Configure pedigree branding, measurement units, public showcase visibility, and data exports.
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-[#E5E2D8] p-6 space-y-4">
        <h2 className="font-bold text-base text-[#1C241E]">Rabbitry Profile & Pedigree Header</h2>
        {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs">{error}</div>}

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Rabbitry Name</label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Pedigree Prefix</label>
            <input
              value={form.prefix}
              onChange={(e) => setForm({ ...form, prefix: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Owner Name</label>
            <input
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">ARBA Registration #</label>
            <input
              value={form.arbaNumber}
              onChange={(e) => setForm({ ...form, arbaNumber: e.target.value })}
              placeholder="e.g. D-4821"
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Email</label>
            <input
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Phone</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Location</label>
            <input
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              placeholder="City, State"
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Public Showcase Slug</label>
            <input
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Preferred Weight Unit</label>
            <select
              value={form.weightUnit}
              onChange={(e) => setForm({ ...form, weightUnit: e.target.value as any })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
            >
              <option value="lbs_oz">Pounds & Ounces (ARBA standard)</option>
              <option value="lbs">Decimal Pounds (lbs)</option>
              <option value="kg">Kilograms (kg)</option>
              <option value="g">Grams (g)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Currency</label>
            <select
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
            >
              <option value="USD">USD ($)</option>
              <option value="CAD">CAD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="AUD">AUD ($)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">Public Rabbitry Bio</label>
          <textarea
            rows={2}
            value={form.bio}
            onChange={(e) => setForm({ ...form, bio: e.target.value })}
            placeholder="Tell buyers about your breeding goals, breeds, and pickup policy..."
            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
          />
        </div>

        <label className="flex items-center gap-2.5 text-sm font-medium text-stone-800 cursor-pointer">
          <input
            type="checkbox"
            checked={form.publicProfileEnabled}
            onChange={(e) => setForm({ ...form, publicProfileEnabled: e.target.checked })}
            className="accent-[#1B4332]"
          />
          Enable Public Rabbitry Showcase & Available-For-Sale page
        </label>

        <div className="pt-2 flex items-center justify-between">
          <a
            href={publicUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B4332] hover:underline"
          >
            Open Public Showcase <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer"
          >
            {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {saved ? 'Saved!' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Calendar Feed & Exports */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-6 space-y-4">
        <h2 className="font-bold text-base text-[#1C241E]">Calendar Sync & Data Portability</h2>
        <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-stone-700">
            <Calendar className="w-3.5 h-3.5 text-[#1B4332]" /> Personal iCalendar (.ics) Feed URL
          </div>
          <code className="block text-[11px] text-stone-600 break-all">{icsUrl}</code>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={() => downloadWithAuth('/export/json', `rabbittree-backup-${new Date().toISOString().slice(0, 10)}.json`)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Full JSON Backup
          </button>
          <button
            onClick={() => downloadWithAuth('/export/csv/rabbits', 'rabbittree-rabbits.csv')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Rabbits CSV
          </button>
          <button
            onClick={() => downloadWithAuth('/export/csv/litters', 'rabbittree-litters.csv')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Litters CSV
          </button>
          <button
            onClick={() => downloadWithAuth('/export/csv/transactions', 'rabbittree-finances.csv')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Finances CSV
          </button>
          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#B7E4C7] bg-[#EDF6F0] text-[#1B4332] text-xs font-bold hover:bg-[#D8F3DC] cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> Restore JSON Backup
            <input type="file" accept="application/json" onChange={handleRestoreBackup} className="hidden" />
          </label>
        </div>
        {restoreMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            {restoreMsg}
          </div>
        )}
      </div>
    </div>
  );
}

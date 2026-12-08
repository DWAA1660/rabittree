import { publicCalendarUrl, publicUrl } from '../lib/publicUrl';
import React, { useEffect, useState } from 'react';
import { Calendar, Camera, Check, Download, ExternalLink, Navigation, QrCode, Save, Upload } from 'lucide-react';
import type { RabbitrySettings, SpeciesMode } from '@rabbittree/shared';
import { apiFetch, apiUrl, downloadWithAuth } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { VerifiedPlaceInput } from '../components/VerifiedPlaceInput';
import { RabbitTreeQrCard } from '../components/RabbitTreeQrCard';

export function SettingsPage() {
  const { settings, setSettings } = useAuth();
  const [form, setForm] = useState<RabbitrySettings | null>(settings);
  const [locationVerified, setLocationVerified] = useState<boolean>(
    Boolean(settings?.location && settings?.locationLat !== null && settings?.locationLat !== undefined)
  );
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [restoreMsg, setRestoreMsg] = useState('');

  useEffect(() => {
    if (settings) {
      setForm(settings);
      setLocationVerified(Boolean(settings.location && settings.locationLat !== null && settings.locationLat !== undefined));
    }
  }, [settings?.id, settings?.updatedAt]);

  async function handleProfileImageUpload(kind: 'avatar' | 'cover', e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const fd = new FormData();
      fd.append('photo', file);
      const updated = await apiFetch<RabbitrySettings>(`/settings/${kind}`, { method: 'POST', body: fd });
      setSettings(updated);
      setForm(updated);
    } catch (err: any) {
      setError(err.message || 'Upload failed');
    }
    e.target.value = '';
  }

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

  const showcaseUrl = publicUrl(`/r/${form.slug}`);
  const icsUrl = publicCalendarUrl(form.calendarToken);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-[#1C241E]">Workspace Settings</h1>
        <p className="text-sm text-stone-600">
          Configure species mode (Rabbits, Cavies, or Both), your RabbitTree Number &amp; QR code, pedigree branding, units, and full data exports.
        </p>
      </div>

      {/* RabbitTree Number & Scannable QR Code Card */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 sm:p-6 space-y-3">
        <h2 className="font-bold text-base text-[#1C241E] flex items-center gap-2">
          <QrCode className="w-5 h-5 text-[#1B4332]" /> Your RabbitTree Number &amp; Scannable Page QR
        </h2>
        <RabbitTreeQrCard
          name={form.name}
          slug={form.slug}
          rabbitreeNumber={form.rabbitreeNumber}
          speciesMode={form.speciesMode}
          prefix={form.prefix}
          arbaNumber={form.arbaNumber}
          location={form.location}
        />
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-[#E5E2D8] p-6 space-y-4">
        <h2 className="font-bold text-base text-[#1C241E]">Rabbitry Profile, Avatar &amp; Cover Banner</h2>
        {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs">{error}</div>}

        {/* Social Cover & Profile Picture Uploader */}
        <div className="rounded-2xl overflow-hidden border border-stone-200 bg-stone-50">
          <div className="h-28 bg-gradient-to-r from-[#1B4332] to-[#2D6A4F] relative">
            {form.coverUrl && (
              <img src={apiUrl(form.coverUrl)} alt="Cover banner" className="w-full h-full object-cover" />
            )}
            <label className="absolute right-3 top-2.5 z-20 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-black/60 hover:bg-black/80 text-white text-[11px] font-semibold cursor-pointer shadow-xs">
              <Camera className="w-3.5 h-3.5" /> Change Cover
              <input type="file" accept="image/*" onChange={(e) => handleProfileImageUpload('cover', e)} className="hidden" />
            </label>
          </div>
          <div className="px-4 pb-4 flex items-end gap-3 -mt-8 relative">
            <label className="relative group w-16 h-16 rounded-2xl border-4 border-white bg-[#EDF6F0] text-[#1B4332] font-extrabold text-xl flex items-center justify-center overflow-hidden shadow-sm cursor-pointer shrink-0">
              {form.avatarUrl ? (
                <img src={apiUrl(form.avatarUrl)} alt="Profile avatar" className="w-full h-full object-cover" />
              ) : (
                form.name.slice(0, 2).toUpperCase()
              )}
              <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                <Camera className="w-4 h-4" />
              </span>
              <input type="file" accept="image/*" onChange={(e) => handleProfileImageUpload('avatar', e)} className="hidden" />
            </label>
            <div className="pt-8 text-xs text-stone-600">
              Click your profile picture or cover banner to upload custom branding shown on your Community posts and Public Profile.
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">
              Species / Barn Mode (Adapts Breeds, Terminology &amp; Gestation Chains)
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'rabbits', label: '🐇 Rabbitry', sub: '31-day • Bucks/Does/Kits' },
                { id: 'cavies', label: '🐹 Caviary', sub: '68-day • Boars/Sows/Pups' },
                { id: 'both', label: '🐇🐹 Both', sub: 'Rabbits + Cavies together' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setForm({ ...form, speciesMode: opt.id as SpeciesMode })}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                    (form.speciesMode || 'rabbits') === opt.id
                      ? 'bg-[#EDF6F0] border-[#1B4332] ring-1 ring-[#1B4332]'
                      : 'bg-white border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <div className="text-xs font-bold text-[#1C241E]">{opt.label}</div>
                  <div className="text-[10px] text-stone-500 mt-0.5">{opt.sub}</div>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Rabbitry / Caviary Name</label>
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
            <label htmlFor="rabbitry-town" className="block text-xs font-semibold text-stone-700 mb-1">
              Rabbitry town
            </label>
            <VerifiedPlaceInput
              id="rabbitry-town"
              kind="city"
              value={form.location}
              verified={locationVerified}
              placeholder="Search & click your town (e.g. Fort Collins, CO)"
              onChange={(res) => {
                setLocationVerified(res.verified);
                setForm({
                  ...form,
                  location: res.value,
                  locationLat: res.lat ?? null,
                  locationLon: res.lon ?? null,
                });
              }}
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
          <div className="sm:col-span-2 rounded-xl bg-[#EDF6F0]/60 border border-[#B7E4C7] p-3">
            <label className="block text-xs font-bold text-[#1B4332] mb-1 flex items-center gap-1">
              <Navigation className="w-3.5 h-3.5" /> Default Max Miles You&apos;ll Drive to Meet a Delivery Route
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min="0"
                max="2000"
                value={form.maxRouteMeetMiles ?? 50}
                onChange={(e) =>
                  setForm({
                    ...form,
                    maxRouteMeetMiles: Math.max(0, Math.min(2000, Math.round(Number(e.target.value || 0)))),
                  })
                }
                className="w-28 px-3 py-1.5 rounded-xl border border-stone-300 bg-white text-sm font-semibold"
              />
              <span className="text-xs text-stone-600">
                miles (applies to your For-Sale rabbits unless overridden per bunny; 0 = local pickup only)
              </span>
            </div>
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
              <option value="lbs_oz">Pounds & Ounces (ARBA Rabbit standard)</option>
              <option value="oz">Ounces (ARBA Cavy standard)</option>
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
          <label htmlFor="workspace-time-zone" className="block text-xs font-semibold text-stone-700 mb-1">Workspace time zone</label>
          <input
            id="workspace-time-zone"
            list="workspace-time-zone-choices"
            autoComplete="off"
            value={form.timeZone ?? ''}
            onChange={(e) => setForm({ ...form, timeZone: e.target.value })}
            placeholder="Use this device's time zone"
            aria-describedby="workspace-time-zone-help"
            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
          />
          <datalist id="workspace-time-zone-choices">
            {Array.from(new Set([
              Intl.DateTimeFormat().resolvedOptions().timeZone, 'America/New_York', 'America/Chicago',
              'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage',
              'Pacific/Honolulu', 'America/Toronto', 'America/Vancouver', 'Europe/London',
              'Europe/Paris', 'Australia/Sydney', 'Pacific/Auckland', 'UTC',
            ])).map((zone) => <option key={zone} value={zone} />)}
          </datalist>
          <p id="workspace-time-zone-help" className="mt-1 text-xs text-stone-600">Set your barn’s time zone (for example America/Denver) to keep dates consistent when traveling.</p>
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
            href={showcaseUrl}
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

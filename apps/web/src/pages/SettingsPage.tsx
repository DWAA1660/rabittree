import { WorkspaceStartPreference } from '../components/WorkspaceStartPreference';
import { publicCalendarUrl, publicUrl } from '../lib/publicUrl';
import React, { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { Calendar, Camera, Check, Download, ExternalLink, Navigation, QrCode, RefreshCw, Save, Upload } from 'lucide-react';
import {
  DEFAULT_CERTIFICATE_LAYOUT, DEFAULT_CERTIFICATE_THEME, isPedigreeLayoutStyle, isPedigreeThemeId,
  PEDIGREE_LAYOUT_OPTIONS, PEDIGREE_THEMES, localDateKey, type RabbitrySettings, type SpeciesMode,
} from '@rabbittree/shared';
import { ApiError, apiFetch, apiUrl, downloadWithAuth } from '../lib/api';
import { nativeExport } from '../lib/fileExport';
import { useAuth } from '../context/AuthContext';
import { VerifiedPlaceInput } from '../components/VerifiedPlaceInput';
import { RabbitTreeQrCard } from '../components/RabbitTreeQrCard';

interface BackupPreview {
  workspaceRevision: string;
  incomingCounts: Record<string, number>;
  existingCounts: Record<string, number>;
  conflicts: Record<string, number>;
  emptyWorkspace: boolean;
  alreadyImported: boolean;
  mediaCount: number;
  missingMedia: number;
  skippedPhotos: number;
  skippedSeedTemplates: number;
}

type ProfileImageKind = 'avatar' | 'cover';
type ProfileImageDraft = { action: 'replace'; file: File } | { action: 'remove' };
type ProfileImageChange = { draft: ProfileImageDraft | null; error: string; status: string };
const emptyImageChange: ProfileImageChange = { draft: null, error: '', status: '' };
const profileImageLabels = { avatar: 'profile avatar', cover: 'cover banner' };

function useProfileImagePreview(file?: File) {
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return file && preview?.file === file ? preview.url : undefined;
}

const backupLabels: Record<string, string> = {
  rabbits: 'Animals', rabbitPhotos: 'Photo log entries', litters: 'Litters', kits: 'Kits',
  weightLogs: 'Adult weights', kitWeightLogs: 'Kit weights', breedChainTemplates: 'Breeding templates',
  tasks: 'Tasks', healthRecords: 'Health records', showRecords: 'Show records',
  contacts: 'Contacts', transactions: 'Transactions',
};

const locationSettings = ['location', 'locationLat', 'locationLon'] as const;

const editableSettings = [
  'name', 'speciesMode', 'prefix', 'ownerName', 'arbaNumber', 'email', 'phone',
  ...locationSettings, 'slug', 'maxRouteMeetMiles', 'website',
  'bio', 'weightUnit', 'currency', 'timeZone', 'certificateLayoutStyle',
  'certificateThemeId', 'publicProfileEnabled',
] as const satisfies readonly (keyof RabbitrySettings)[];

function sameEditableValue(a: unknown, b: unknown) {
  return Object.is(a ?? '', b ?? '');
}

export function SettingsPage() {
  const { settings, setSettings } = useAuth();
  const [form, setForm] = useState<RabbitrySettings | null>(settings);
  const [locationVerified, setLocationVerified] = useState<boolean>(
    Boolean(settings?.location && settings?.locationLat !== null && settings?.locationLat !== undefined)
  );
  const coverInput = useRef<HTMLInputElement>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  const coverButton = useRef<HTMLButtonElement>(null);
  const avatarButton = useRef<HTMLButtonElement>(null);
  const [imageChanges, setImageChanges] = useState<Record<ProfileImageKind, ProfileImageChange>>({
    avatar: emptyImageChange, cover: emptyImageChange,
  });
  const [imageSaving, setImageSaving] = useState<ProfileImageKind | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const profileWrite = useRef(false);
  const avatarPreview = useProfileImagePreview(imageChanges.avatar.draft?.action === 'replace' ? imageChanges.avatar.draft.file : undefined);
  const coverPreview = useProfileImagePreview(imageChanges.cover.draft?.action === 'replace' ? imageChanges.cover.draft.file : undefined);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [restoreMsg, setRestoreMsg] = useState('');
  const [backupError, setBackupError] = useState('');
  const [exportMsg, setExportMsg] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [serverUpdateStatus, setServerUpdateStatus] = useState<{
    allowed: boolean;
    currentCommit?: string | null;
    remoteCommit?: string | null;
    updateAvailable?: boolean;
    lunesConfigured?: boolean;
    selfUpdateAllowed?: boolean;
    mode?: 'lunes_api' | 'self_update' | 'unconfigured';
  } | null>(null);
  const [updatingServer, setUpdatingServer] = useState(false);
  const [serverUpdateMsg, setServerUpdateMsg] = useState('');
  const [serverUpdateError, setServerUpdateError] = useState('');

  useEffect(() => {
    let active = true;
    apiFetch<typeof serverUpdateStatus>('/admin/update-status')
      .then((res) => {
        if (active && res?.allowed) setServerUpdateStatus(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleUpdateAndRestartServer() {
    setUpdatingServer(true);
    setServerUpdateError('');
    setServerUpdateMsg('');
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/admin/update-restart', {
        method: 'POST',
      });
      setServerUpdateMsg(res.message || 'Restart signal sent! Waiting for server to come back online...');
      // Poll healthcheck until the restarted server is back up, then reload
      const startedAt = Date.now();
      const poll = async () => {
        if (Date.now() - startedAt > 120000) {
          setUpdatingServer(false);
          setServerUpdateMsg('Restart triggered. Refresh the page once the server finishes starting.');
          return;
        }
        try {
          const hc = await fetch(apiUrl('/api/v1/healthcheck'), { cache: 'no-store' });
          if (hc.ok && Date.now() - startedAt > 6000) {
            window.location.reload();
            return;
          }
        } catch {
          // Server is restarting — keep polling
        }
        window.setTimeout(poll, 3000);
      };
      window.setTimeout(poll, 4000);
    } catch (err) {
      setUpdatingServer(false);
      setServerUpdateError(err instanceof Error ? err.message : 'Could not trigger server update.');
    }
  }
  const [backupPreview, setBackupPreview] = useState<{ file: File; summary: BackupPreview; stale?: boolean } | null>(null);
  const backupPicker = useRef<HTMLInputElement>(null);
  const backupReviewHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!backupPreview || backupPreview.stale) return;
    const heading = backupReviewHeading.current;
    heading?.scrollIntoView({ block: 'center' });
    heading?.focus({ preventScroll: true });
  }, [backupPreview]);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'empty'>('merge');

  const dirty = Boolean(form && settings && form.id === settings.id &&
    editableSettings.some((key) => !sameEditableValue(form[key], settings[key])));
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  const settingsBaseline = useRef(settings);
  const unsavedDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const previous = settingsBaseline.current;
    settingsBaseline.current = settings;
    if (!settings) return;
    setForm((current) => {
      if (!previous || !current || previous.id !== settings.id || current.id !== settings.id) return settings;
      const edits = new Set(editableSettings.filter((key) => !sameEditableValue(previous[key], current[key])));
      // A typed town must not inherit coordinates from a different committed town.
      if (locationSettings.some((key) => edits.has(key))) {
        for (const key of locationSettings) edits.add(key);
      }
      return Object.assign({ ...settings }, Object.fromEntries([...edits].map((key) => [key, current[key]])));
    });
  }, [settings]);

  useEffect(() => {
    setLocationVerified(Boolean(form?.location && form.locationLat != null && form.locationLon != null));
  }, [form?.location, form?.locationLat, form?.locationLon]);

  useEffect(() => {
    const dialog = unsavedDialog.current;
    if (blocker.state === 'blocked' && dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [blocker.state]);

  useEffect(() => {
    if (!dirty) return;
    const confirmUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', confirmUnload);
    return () => window.removeEventListener('beforeunload', confirmUnload);
  }, [dirty]);

  function discardSettingsEdits() {
    if (savingSettings) return;
    setForm(settings);
    setLocationVerified(Boolean(settings?.location && settings.locationLat != null && settings.locationLon != null));
    setSaved(false);
    setError('');
  }

  function updateImageChange(kind: ProfileImageKind, next: ProfileImageChange) {
    setImageChanges((current) => ({ ...current, [kind]: next }));
  }

  function stageProfileImage(kind: ProfileImageKind, event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || profileWrite.current) return;
    if (file.size > 8 * 1024 * 1024) {
      updateImageChange(kind, { draft: null, error: 'Choose an image of 8 MB or less.', status: '' });
      return;
    }
    updateImageChange(kind, { draft: { action: 'replace', file }, error: '', status: '' });
  }

  async function applyProfileImage(kind: ProfileImageKind) {
    const { draft } = imageChanges[kind];
    if (!draft || profileWrite.current) return;
    profileWrite.current = true;
    setImageSaving(kind);
    updateImageChange(kind, { draft, error: '', status: '' });
    try {
      let updated: RabbitrySettings;
      if (draft.action === 'replace') {
        const data = new FormData();
        data.append('photo', draft.file);
        updated = await apiFetch<RabbitrySettings>(`/settings/${kind}`, { method: 'POST', body: data });
      } else {
        updated = await apiFetch<RabbitrySettings>(`/settings/${kind}`, { method: 'DELETE' });
      }
      setSettings(updated);
      setForm((current) => current ? { ...current, avatarUrl: updated.avatarUrl, coverUrl: updated.coverUrl } : updated);
      updateImageChange(kind, { draft: null, error: '', status: draft.action === 'replace' ? 'New image saved.' : 'Image removed.' });
    } catch (error) {
      updateImageChange(kind, { draft, error: error instanceof Error ? error.message : 'Could not save this image. Try again.', status: '' });
    } finally {
      profileWrite.current = false;
      setImageSaving(null);
    }
  }

  function imageControls(kind: ProfileImageKind, original: string | null | undefined) {
    const { draft, error, status } = imageChanges[kind];
    const label = profileImageLabels[kind];
    const button = 'workspace-button min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332]';
    return (
      <section aria-label={`${label} changes`} className="space-y-2 break-words">
        <h3 className="text-xs font-semibold capitalize text-stone-700">{label}</h3>
        {draft && <p className="text-xs text-stone-700">
          {draft.action === 'replace' ? `Selected: ${draft.file.name}. Not saved yet.` : 'Marked for removal. Not saved yet.'}
        </p>}
        {imageSaving === kind && <p role="status" className="text-xs">Saving {label}…</p>}
        {status && <p role="status" className="text-xs">{status}</p>}
        {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {original && !draft && (
            <button type="button" className={button} disabled={Boolean(imageSaving) || savingSettings}
              onClick={() => updateImageChange(kind, { draft: { action: 'remove' }, error: '', status: '' })}>
              Remove {label}
            </button>
          )}
          {draft && (
            <>
              <button type="button" className={button} disabled={Boolean(imageSaving) || savingSettings}
                onClick={() => { (kind === 'avatar' ? avatarButton : coverButton).current?.focus(); updateImageChange(kind, emptyImageChange); }}>
                Discard changes to {label}
              </button>
              <button type="button" className={button} disabled={Boolean(imageSaving) || savingSettings}
                onClick={() => void applyProfileImage(kind)}>
                {draft.action === 'replace' ? `Save ${label}` : `Confirm removal of ${label}`}
              </button>
            </>
          )}
        </div>
      </section>
    );
  }

  function backupForm(file: File) {
    const body = new FormData();
    body.append('backup', file);
    return body;
  }

  async function handleExport(path: string, filename: string) {
    setExportMsg('');
    setBackupError('');
    setBackupBusy(true);
    try {
      const result = await downloadWithAuth(path, filename);
      setExportMsg(
        result === 'canceled' ? 'Export canceled. You can try again anytime.'
          : result === 'shared' ? 'File handed off. Check the destination you selected.'
          : `Download started: ${filename}. Check your browser’s downloads.`,
      );
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Could not export the file. Check your connection and try again.');
    } finally {
      setBackupBusy(false);
    }
  }

  function handleBackupDownload(withPhotos: boolean) {
    const kind = withPhotos ? 'portable' : 'records';
    return handleExport(`/export/json${withPhotos ? '?media=true' : ''}`, `rabbittree-${kind}-${localDateKey(undefined, settings?.timeZone ?? undefined)}.json`);
  }

  async function handlePreviewBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await previewBackupFile(file);
  }

  async function previewBackupFile(file: File, refresh = false) {
    setRestoreMsg('');
    setExportMsg('');
    setBackupError('');
    if (!refresh) setBackupPreview(null);
    setBackupBusy(true);
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error('Choose a backup file smaller than 50 MB.');
      const summary = await apiFetch<BackupPreview>('/import/json/preview', { method: 'POST', body: backupForm(file) });
      setRestoreMode(summary.emptyWorkspace ? 'empty' : 'merge');
      setBackupPreview({ file, summary });
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Could not preview your backup.');
    } finally {
      setBackupBusy(false);
    }
  }

  function closeBackupPreview() {
    setBackupPreview(null);
    const picker = backupPicker.current;
    picker?.closest('label')?.scrollIntoView({ block: 'center' });
    picker?.focus({ preventScroll: true });
  }

  async function handleRestoreBackup() {
    if (!backupPreview || backupBusy || backupPreview.stale || backupPreview.summary.alreadyImported) return;
    setBackupError('');
    setBackupBusy(true);
    try {
      const res = await apiFetch<{ restoredCounts: Record<string, number>; restoredMedia: number; missingMedia: number }>(
        `/import/json?mode=${restoreMode}&previewRevision=${encodeURIComponent(backupPreview.summary.workspaceRevision)}`, { method: 'POST', body: backupForm(backupPreview.file) },
      );
      const count = Object.values(res.restoredCounts).reduce((sum, n) => sum + n, 0);
      setBackupPreview(null);
      setRestoreMsg(`Added ${count} records and restored ${res.restoredMedia} uploaded photos.${res.missingMedia ? ` ${res.missingMedia} photo files were unavailable.` : ''}`);
      // Do not report the restore as failed if the follow-up settings refresh fails.
      if (restoreMode === 'empty') {
        try { setSettings(await apiFetch<RabbitrySettings>('/settings')); } catch { /* Refresh on next load. */ }
      }
    } catch (err) {
      const detail = err instanceof ApiError ? err.responseBody : null;
      if (err instanceof ApiError && err.status === 409 && detail && typeof detail === 'object' &&
        'code' in detail && detail.code === 'STALE_BACKUP_PREVIEW') {
        setBackupPreview({ ...backupPreview, stale: true });
      }
      setBackupError(err instanceof Error ? err.message : 'Restore could not be confirmed. Preview the backup again before retrying.');
    } finally {
      setBackupBusy(false);
    }
  }

  if (!form) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (profileWrite.current) return;
    profileWrite.current = true;
    setSavingSettings(true);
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
    } finally {
      profileWrite.current = false;
      setSavingSettings(false);
    }
  }

  const avatarSrc = (!imageChanges.avatar.error && avatarPreview) || (form.avatarUrl ? apiUrl(form.avatarUrl) : undefined);
  const coverSrc = (!imageChanges.cover.error && coverPreview) || (form.coverUrl ? apiUrl(form.coverUrl) : undefined);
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

      <WorkspaceStartPreference />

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
            {coverSrc && (
              <img src={coverSrc} alt={coverSrc === coverPreview ? "Pending cover banner preview" : "Cover banner"} className="w-full h-full object-cover" />
            )}
            <button
              type="button"
              ref={coverButton}
              disabled={Boolean(imageSaving) || savingSettings}
              onClick={() => coverInput.current?.click()}
              className="absolute right-3 top-2.5 z-20 inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-black/70 px-3 text-xs font-semibold text-white shadow-xs hover:bg-black/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <Camera aria-hidden="true" className="h-4 w-4" /> Change cover banner
            </button>
            <input ref={coverInput} id="settings-cover-input" type="file" accept="image/*" onChange={(e) => stageProfileImage('cover', e)} className="hidden" />
          </div>
          <div className="relative -mt-8 flex items-end gap-3 px-4 pb-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-[#EDF6F0] text-xl font-extrabold text-[#1B4332] shadow-sm">
              {avatarSrc ? (
                <img src={avatarSrc} alt={avatarSrc === avatarPreview ? "Pending profile avatar preview" : "Profile avatar"} className="w-full h-full object-cover" />
              ) : (
                <span aria-hidden="true">{form.name.slice(0, 2).toUpperCase()}</span>
              )}
            </div>
            <div className="min-w-0 pt-8">
              <button
                type="button"
                ref={avatarButton}
                disabled={Boolean(imageSaving) || savingSettings}
                onClick={() => avatarInput.current?.click()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-left text-xs font-semibold text-[#1B4332] hover:bg-[#EDF6F0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332]"
              >
                <Camera aria-hidden="true" className="h-4 w-4 shrink-0" /> Change profile avatar
              </button>
              <input ref={avatarInput} id="settings-avatar-input" type="file" accept="image/*" onChange={(e) => stageProfileImage('avatar', e)} className="hidden" />
            </div>
          </div>
          <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2">
            {imageControls('avatar', form.avatarUrl)}
            {imageControls('cover', form.coverUrl)}
          </div>
          <p className="px-4 pb-4 text-xs text-stone-600">
            These images appear on your Community posts and Public Profile.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <fieldset className="min-w-0 sm:col-span-2">
            <legend className="max-w-full text-xs font-semibold text-stone-700">
              Species / Barn Mode
            </legend>
            <p id="barn-mode-description" className="mb-2 mt-1 text-xs text-stone-600">
              Adapts breeds, terminology and gestation chains.
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {([
                { id: 'rabbits', label: 'Rabbitry', icon: '🐇', sub: '31-day • Bucks/Does/Kits' },
                { id: 'cavies', label: 'Caviary', icon: '🐹', sub: '68-day • Boars/Sows/Pups' },
                { id: 'both', label: 'Both', icon: '🐇🐹', sub: 'Rabbits + Cavies together' },
              ] satisfies { id: SpeciesMode; label: string; icon: string; sub: string }[]).map((opt) => {
                const selected = (form.speciesMode || 'rabbits') === opt.id;
                return (
                  <label key={opt.id} className={`flex min-h-11 min-w-0 cursor-pointer items-start gap-2 rounded-xl border p-2.5 text-left transition focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#1B4332] ${
                    selected ? 'border-[#1B4332] bg-[#EDF6F0]' : 'border-stone-200 bg-white hover:border-stone-400'
                  }`}>
                    <input
                      type="radio"
                      name="species-mode"
                      value={opt.id}
                      checked={selected}
                      aria-labelledby={`barn-mode-${opt.id}`}
                      aria-describedby={`barn-mode-description barn-mode-${opt.id}-description`}
                      onChange={() => setForm((current) => current ? { ...current, speciesMode: opt.id } : current)}
                      className="mt-0.5 size-4 shrink-0 accent-[#1B4332]"
                    />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span id={`barn-mode-${opt.id}`} className="block text-sm font-bold text-[#1C241E]">
                        <span aria-hidden="true">{opt.icon} </span>{opt.label}
                      </span>
                      <span id={`barn-mode-${opt.id}-description`} className="mt-0.5 block text-xs text-stone-600">
                        {opt.sub}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div>
            <label htmlFor="workspace-barn-name" className="block text-xs font-semibold text-stone-700 mb-1">Rabbitry / Caviary Name</label>
            <input id="workspace-barn-name"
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

        <fieldset className="space-y-2 rounded-xl border border-stone-200 p-3">
          <legend className="px-1 text-sm font-bold text-[#1C241E]">Pedigree certificate defaults</legend>
          <p className="text-xs text-stone-600">These choices follow your workspace across devices. You can still change the style for a single print or export in the certificate preview.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold text-stone-700">
              <span>Default certificate layout</span>
              <select
                value={form.certificateLayoutStyle ?? DEFAULT_CERTIFICATE_LAYOUT}
                onChange={(event) => {
                  const value = event.target.value;
                  if (isPedigreeLayoutStyle(value)) setForm({ ...form, certificateLayoutStyle: value });
                }}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base sm:text-sm"
              >
                {PEDIGREE_LAYOUT_OPTIONS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold text-stone-700">
              <span>Default certificate theme</span>
              <select
                value={form.certificateThemeId ?? DEFAULT_CERTIFICATE_THEME}
                onChange={(event) => {
                  const value = event.target.value;
                  if (isPedigreeThemeId(value)) setForm({ ...form, certificateThemeId: value });
                }}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base sm:text-sm"
              >
                {PEDIGREE_THEMES.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          </div>
        </fieldset>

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

        {dirty && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
            <p role="status">You have unsaved profile settings.</p>
            <button type="button" className="workspace-button min-h-10" disabled={savingSettings}
              onClick={discardSettingsEdits}>Discard edits</button>
          </div>
        )}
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
            disabled={savingSettings || Boolean(imageSaving)}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer"
          >
            {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {savingSettings ? 'Saving…' : saved ? 'Saved!' : 'Save Changes'}
          </button>
        </div>
      </form>

      <dialog ref={unsavedDialog}
        onCancel={(event) => {
          event.preventDefault();
          if (blocker.state === 'blocked') blocker.reset();
        }}
        aria-labelledby="settings-unsaved-title" aria-describedby="settings-unsaved-message"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 shadow-xl backdrop:bg-black/50">
        <h2 id="settings-unsaved-title" className="font-bold text-lg">Leave Settings without saving?</h2>
        <p id="settings-unsaved-message" className="mt-2 text-sm text-stone-700">
          {savingSettings ? 'A profile save is in progress. Stay in Settings while it finishes.'
            : 'Changes to the profile form will be lost unless you stay and save.'}
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" autoFocus className="workspace-button min-h-11"
            onClick={() => { if (blocker.state === 'blocked') blocker.reset(); }}>Stay in Settings</button>
          <button type="button" className="workspace-button min-h-11" disabled={savingSettings}
            onClick={() => { if (!savingSettings && blocker.state === 'blocked') { discardSettingsEdits(); blocker.proceed(); } }}>Discard edits and leave</button>
        </div>
      </dialog>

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
            onClick={() => handleBackupDownload(true)}
            disabled={backupBusy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Portable Backup With Photos
          </button>
          <button
            onClick={() => handleBackupDownload(false)}
            disabled={backupBusy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Records-Only JSON
          </button>
          <button
            disabled={backupBusy}
            onClick={() => handleExport('/export/csv/rabbits', 'rabbittree-rabbits.csv')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Rabbits CSV
          </button>
          <button
            disabled={backupBusy}
            onClick={() => handleExport('/export/csv/litters', 'rabbittree-litters.csv')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Litters CSV
          </button>
          <button
            disabled={backupBusy}
            onClick={() => handleExport('/export/csv/transactions', 'rabbittree-finances.csv')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Finances CSV
          </button>
          <label className="relative inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#B7E4C7] bg-[#EDF6F0] text-[#1B4332] text-xs font-bold hover:bg-[#D8F3DC] cursor-pointer focus-within:ring-2 focus-within:ring-[#1B4332]">
            <Upload className="w-3.5 h-3.5" /> Preview a Backup
            <input ref={backupPicker} type="file" accept=".json,application/json" onChange={handlePreviewBackup} disabled={backupBusy}
              className="sr-only peer" aria-label="Choose a JSON backup to preview" />
          </label>
        </div>
        <p className="text-xs text-stone-600">
          Portable backups include uploaded rabbit and profile photos (up to 32 MB of photos). Records-only backups do not include image files.
        </p>
        {nativeExport() && <p className="text-xs text-stone-600">
          Exports open your device’s share sheet. On iPhone or iPad, choose Save to Files; on Android, choose a file or storage app if available.
        </p>}
        {exportMsg && <p role="status" className="text-xs text-stone-700">{exportMsg}</p>}
        {backupBusy && <p role="status" className="text-xs text-stone-700">Working on your backup…</p>}
        {backupError && <p role="alert" className="text-xs text-red-700">{backupError}</p>}
        {backupPreview && (
          <section aria-label="Backup restore preview" className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm">
            <h3 ref={backupReviewHeading} tabIndex={-1} className="font-bold">Review backup</h3>
            <h4 className="[overflow-wrap:anywhere]">Preview: {backupPreview.file.name}</h4>
            <p>No changes have been saved.</p>
            <ul className="grid gap-1 sm:grid-cols-2">
              {Object.entries(backupPreview.summary.incomingCounts).filter(([, count]) => count > 0).map(([section, count]) => (
                <li key={section}>
                  {backupLabels[section] || section}: {count} in backup · {backupPreview.summary.existingCounts[section] || 0} here
                  {Boolean(backupPreview.summary.conflicts[section]) && (
                    <span className="text-amber-800"> · {backupPreview.summary.conflicts[section]} possible matches</span>
                  )}
                </li>
              ))}
            </ul>
            <p>{backupPreview.summary.mediaCount} uploaded photo files included.
              {backupPreview.summary.missingMedia > 0 && ` ${backupPreview.summary.missingMedia} photo files are unavailable.`}
              {backupPreview.summary.skippedPhotos > 0 && ` ${backupPreview.summary.skippedPhotos} photo log entries lack an image and won’t be restored.`}
              {backupPreview.summary.skippedSeedTemplates > 0 && ` ${backupPreview.summary.skippedSeedTemplates} built-in templates will be reused.`}
            </p>
            {backupPreview.summary.alreadyImported ? (
              <p role="status" className="font-semibold text-amber-800">Already restored to this workspace. No duplicates were added.</p>
            ) : (
              <fieldset disabled={backupBusy} className="space-y-2">
                <legend className="font-semibold">How should these records be restored?</legend>
                <label className="block">
                  <input className="mr-2" type="radio" name="restore-mode" checked={restoreMode === 'empty'}
                    disabled={!backupPreview.summary.emptyWorkspace} onChange={() => setRestoreMode('empty')} />
                  Restore into an empty workspace and apply backup settings
                </label>
                <label className="block">
                  <input className="mr-2" type="radio" name="restore-mode" checked={restoreMode === 'merge'} onChange={() => setRestoreMode('merge')} />
                  Add records and keep current settings. Possible matches are not combined.
                </label>
              </fieldset>
            )}
            <div className="flex flex-wrap gap-2">
              {backupPreview.stale ? (
                <button type="button" disabled={backupBusy} onClick={() => void previewBackupFile(backupPreview.file, true)}
                  className="min-w-0 max-w-full rounded-xl bg-[#1B4332] px-4 py-2 text-white [overflow-wrap:anywhere]">
                  Refresh backup preview
                </button>
              ) : !backupPreview.summary.alreadyImported && (
                <button type="button" disabled={backupBusy} onClick={handleRestoreBackup} className="min-w-0 max-w-full rounded-xl bg-[#1B4332] px-4 py-2 text-white [overflow-wrap:anywhere]">
                  Confirm restore
                </button>
              )}
              <button type="button" disabled={backupBusy} onClick={closeBackupPreview} className="min-w-0 max-w-full rounded-xl border border-stone-300 px-4 py-2 [overflow-wrap:anywhere]">
                Close preview
              </button>
            </div>
          </section>
        )}
        {restoreMsg && (
          <div role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            {restoreMsg}
          </div>
        )}
      </div>

      {/* Admin-Only Server Updates & Lunes Restart */}
      {serverUpdateStatus?.allowed && (
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-sm text-[#1C241E] flex items-center gap-1.5">
                <RefreshCw className={`w-4 h-4 text-[#1B4332] ${updatingServer ? 'animate-spin' : ''}`} />
                Server Updates (Lunes.host)
              </h2>
              <p className="text-xs text-stone-600 mt-0.5">
                Restart your Lunes server to pull the latest changes from GitHub <code className="font-mono">main</code> and rebuild automatically.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              {serverUpdateStatus.currentCommit && (
                <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 font-mono font-bold">
                  Running: {serverUpdateStatus.currentCommit}
                </span>
              )}
              {serverUpdateStatus.updateAvailable ? (
                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-bold">
                  Update available ({serverUpdateStatus.remoteCommit})
                </span>
              ) : serverUpdateStatus.currentCommit ? (
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                  Up to date
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={updatingServer || serverUpdateStatus.mode === 'unconfigured'}
              onClick={handleUpdateAndRestartServer}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${updatingServer ? 'animate-spin' : ''}`} />
              {updatingServer ? 'Updating & Restarting…' : 'Update & Restart Server'}
            </button>
            {serverUpdateStatus.mode === 'unconfigured' && (
              <span className="text-xs text-stone-500">
                Set <code className="font-mono">LUNES_PANEL_URL</code>, <code className="font-mono">LUNES_SERVER_ID</code>, and <code className="font-mono">LUNES_API_KEY</code> (or <code className="font-mono">ALLOW_SELF_UPDATE=true</code>) in Lunes env vars to enable.
              </span>
            )}
          </div>

          {serverUpdateMsg && (
            <div role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              {serverUpdateMsg}
            </div>
          )}
          {serverUpdateError && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {serverUpdateError}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Pencil,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { Rabbit, RabbitPhoto, RabbitPhotoTag } from '@rabbittree/shared';
import { apiFetch, apiUrl } from '../lib/api';

const PHOTO_TAG_META: Record<RabbitPhotoTag, { label: string; color: string }> = {
  conformation: { label: 'Conformation / Type', color: 'bg-emerald-100 text-emerald-800' },
  growth: { label: 'Growth Progress', color: 'bg-blue-100 text-blue-800' },
  show_table: { label: 'Show Table', color: 'bg-amber-100 text-amber-900' },
  coat_color: { label: 'Coat & Color', color: 'bg-purple-100 text-purple-800' },
  ears_crown: { label: 'Ears & Crown', color: 'bg-pink-100 text-pink-800' },
  nestbox: { label: 'Nestbox / Kit', color: 'bg-orange-100 text-orange-800' },
  general: { label: 'General Look', color: 'bg-stone-100 text-stone-700' },
};

function computeAgeLabel(dob: string | null, takenDate: string): string {
  if (!dob || !takenDate) return '';
  const start = new Date(dob);
  const end = new Date(takenDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '';
  const days = Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  if (days < 0) return '';
  if (days < 14) return `${days}d old`;
  if (days < 112) return `${Math.floor(days / 7)} wks`;
  const months = Math.floor(days / 30.4375);
  if (months < 24) return `${months} mos`;
  const yrs = (days / 365.25).toFixed(1);
  return `${yrs} yrs`;
}

interface RabbitPhotoLogProps {
  rabbit: Rabbit;
  photos: RabbitPhoto[];
  onChanged: () => void;
}

export function RabbitPhotoLog({ rabbit, photos, onChanged }: RabbitPhotoLogProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [tagFilter, setTagFilter] = useState<'all' | RabbitPhotoTag>('all');
  const [showAddForm, setShowAddForm] = useState(photos.length === 0);

  // Upload form state
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [takenDate, setTakenDate] = useState(today);
  const [ageLabel, setAgeLabel] = useState(() => computeAgeLabel(rabbit.dob, today));
  const [tag, setTag] = useState<RabbitPhotoTag>('conformation');
  const [caption, setCaption] = useState('');
  const [setAsProfile, setSetAsProfile] = useState(!rabbit.photoUrl);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Edit modal
  const [editing, setEditing] = useState<RabbitPhoto | null>(null);

  // Lightbox
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Side-by-side comparison mode
  const [compareMode, setCompareMode] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState<string>('');
  const [compareRightId, setCompareRightId] = useState<string>('');

  const filteredPhotos = useMemo(() => {
    if (tagFilter === 'all') return photos;
    return photos.filter((p) => p.tag === tagFilter);
  }, [photos, tagFilter]);

  function openCompare() {
    if (photos.length < 2) return;
    // Default left = oldest photo, right = newest photo
    setCompareLeftId(photos[photos.length - 1].id);
    setCompareRightId(photos[0].id);
    setCompareMode(true);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
  }

  function handleDateChange(newDate: string) {
    setTakenDate(newDate);
    const computed = computeAgeLabel(rabbit.dob, newDate);
    if (computed) setAgeLabel(computed);
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      fd.append('takenDate', takenDate);
      fd.append('ageLabel', ageLabel.trim());
      fd.append('tag', tag);
      fd.append('caption', caption.trim());
      fd.append('setAsProfile', String(setAsProfile));
      await apiFetch(`/rabbits/${rabbit.id}/photos`, { method: 'POST', body: fd });
      setFile(null);
      setPreviewUrl(null);
      setCaption('');
      setSetAsProfile(false);
      setShowAddForm(false);
      onChanged();
    } finally {
      setUploading(false);
    }
  }

  async function handleSetProfile(photo: RabbitPhoto) {
    await apiFetch(`/rabbits/${rabbit.id}/photos/${photo.id}`, {
      method: 'PUT',
      body: JSON.stringify({ setAsProfile: true }),
    });
    onChanged();
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    await apiFetch(`/rabbits/${rabbit.id}/photos/${editing.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        takenDate: editing.takenDate,
        ageLabel: editing.ageLabel,
        tag: editing.tag,
        caption: editing.caption,
      }),
    });
    setEditing(null);
    onChanged();
  }

  async function handleDelete(photo: RabbitPhoto) {
    if (!confirm('Remove this photo from the log?')) return;
    await apiFetch(`/rabbits/${rabbit.id}/photos/${photo.id}`, { method: 'DELETE' });
    onChanged();
  }

  const leftPhoto = photos.find((p) => p.id === compareLeftId) || photos[photos.length - 1];
  const rightPhoto = photos.find((p) => p.id === compareRightId) || photos[0];
  const activeLightbox = lightboxIndex !== null ? filteredPhotos[lightboxIndex] : null;

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-base text-[#1C241E]">Visual Photo Log &amp; Conformation History</h2>
          <p className="text-xs text-stone-500">
            Track how {rabbit.name}&apos;s type, ears, crown, coat, and markings develop over time — transfers automatically with sales!
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {photos.length >= 2 && (
            <button
              type="button"
              onClick={() => (compareMode ? setCompareMode(false) : openCompare())}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                compareMode
                  ? 'bg-[#EDF6F0] border-[#B7E4C7] text-[#1B4332]'
                  : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" /> {compareMode ? 'Close Compare' : 'Compare 2 Photos'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {showAddForm ? 'Hide Upload Form' : 'Add Photo to Log'}
          </button>
        </div>
      </div>

      {/* Add Photo Form */}
      {showAddForm && (
        <form onSubmit={handleUpload} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
          <div className="grid md:grid-cols-12 gap-4 items-start">
            {/* Image Picker */}
            <div className="md:col-span-4">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="h-44 rounded-2xl border-2 border-dashed border-stone-300 hover:border-[#1B4332] bg-stone-50 flex flex-col items-center justify-center overflow-hidden cursor-pointer transition"
              >
                {previewUrl ? (
                  <img src={previewUrl} alt="Preview" className="w-full h-full object-cover" />
                ) : (
                  <div className="text-center p-4 space-y-1.5">
                    <Camera className="w-7 h-7 text-stone-400 mx-auto" />
                    <div className="text-xs font-bold text-[#1C241E]">Click to Choose Photo</div>
                    <div className="text-[11px] text-stone-500">JPG, PNG, WebP (up to 10 MB)</div>
                  </div>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>

            {/* Metadata Fields */}
            <div className="md:col-span-8 space-y-3">
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Date Taken</label>
                  <input
                    type="date"
                    required
                    value={takenDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Age at Photo</label>
                  <input
                    value={ageLabel}
                    onChange={(e) => setAgeLabel(e.target.value)}
                    placeholder="e.g. 8 wks, 6 mos"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Look Tag</label>
                  <select
                    value={tag}
                    onChange={(e) => setTag(e.target.value as RabbitPhotoTag)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs bg-white font-medium"
                  >
                    {(Object.keys(PHOTO_TAG_META) as RabbitPhotoTag[]).map((k) => (
                      <option key={k} value={k}>
                        {PHOTO_TAG_META[k].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Look / Conformation Notes</label>
                <textarea
                  rows={2}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="e.g. Crown filling in nicely, good hindquarters depth, dense coat..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setAsProfile}
                    onChange={(e) => setSetAsProfile(e.target.checked)}
                    className="accent-[#1B4332]"
                  />
                  Set as rabbit&apos;s main profile picture
                </label>

                <button
                  type="submit"
                  disabled={!file || uploading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" /> {uploading ? 'Uploading...' : 'Save to Photo Log'}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Side-by-Side Comparison View */}
      {compareMode && photos.length >= 2 && leftPhoto && rightPhoto && (
        <div className="bg-white rounded-2xl border-2 border-[#B7E4C7] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-[#1B4332] flex items-center gap-1.5">
              <Columns2 className="w-4 h-4" /> Side-by-Side Look Comparison
            </h3>
            <button onClick={() => setCompareMode(false)} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            {[
              { label: 'Earlier / Left', selectedId: compareLeftId, setId: setCompareLeftId, photo: leftPhoto },
              { label: 'Later / Right', selectedId: compareRightId, setId: setCompareRightId, photo: rightPhoto },
            ].map((slot) => (
              <div key={slot.label} className="space-y-2">
                <select
                  value={slot.selectedId}
                  onChange={(e) => slot.setId(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-xs font-semibold bg-white"
                >
                  {photos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.takenDate} {p.ageLabel ? `(${p.ageLabel})` : ''} — {PHOTO_TAG_META[p.tag]?.label || p.tag}
                    </option>
                  ))}
                </select>
                <div className="rounded-2xl overflow-hidden border border-stone-200 bg-stone-100 aspect-[4/3]">
                  <img
                    src={apiUrl(slot.photo.photoUrl)}
                    alt={slot.photo.caption || slot.photo.takenDate}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="text-xs text-stone-600 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#1C241E]">
                    {slot.photo.takenDate} {slot.photo.ageLabel ? `• ${slot.photo.ageLabel}` : ''}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${PHOTO_TAG_META[slot.photo.tag]?.color || 'bg-stone-100 text-stone-700'}`}>
                    {PHOTO_TAG_META[slot.photo.tag]?.label || slot.photo.tag}
                  </span>
                </div>
                {slot.photo.caption && <p className="text-xs text-stone-600">{slot.photo.caption}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tag Filter Pills */}
      {photos.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setTagFilter('all')}
            className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${
              tagFilter === 'all' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-600 hover:bg-stone-50'
            }`}
          >
            All Photos ({photos.length})
          </button>
          {(Object.keys(PHOTO_TAG_META) as RabbitPhotoTag[]).map((k) => {
            const count = photos.filter((p) => p.tag === k).length;
            if (count === 0) return null;
            return (
              <button
                key={k}
                onClick={() => setTagFilter(k)}
                className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${
                  tagFilter === k ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-600 hover:bg-stone-50'
                }`}
              >
                {PHOTO_TAG_META[k].label} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Photo Timeline Grid */}
      {filteredPhotos.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-10 text-center space-y-2">
          <Camera className="w-8 h-8 text-stone-300 mx-auto" />
          <p className="text-sm font-semibold text-stone-700">No photos logged yet.</p>
          <p className="text-xs text-stone-500">
            Upload photos over time to track {rabbit.name}&apos;s development and include them when selling!
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPhotos.map((p, idx) => {
            const meta = PHOTO_TAG_META[p.tag] || PHOTO_TAG_META.general;
            return (
              <div key={p.id} className="bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden flex flex-col shadow-2xs">
                <div
                  onClick={() => setLightboxIndex(idx)}
                  className="relative h-52 bg-stone-100 overflow-hidden cursor-pointer group"
                >
                  <img
                    src={apiUrl(p.photoUrl)}
                    alt={p.caption || `${rabbit.name} ${p.takenDate}`}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                  />
                  {p.isProfilePhoto && (
                    <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1B4332]/90 text-white text-[10px] font-bold">
                      <Star className="w-3 h-3 fill-amber-300 text-amber-300" /> Main Profile
                    </span>
                  )}
                  {p.ageLabel && (
                    <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-bold">
                      {p.ageLabel}
                    </span>
                  )}
                </div>

                <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1C241E]">{p.takenDate}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${meta.color}`}>
                        {meta.label}
                      </span>
                    </div>
                    {p.caption && <p className="text-xs text-stone-600 leading-relaxed">{p.caption}</p>}
                  </div>

                  <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-2 text-xs">
                    {!p.isProfilePhoto ? (
                      <button
                        type="button"
                        onClick={() => handleSetProfile(p)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B4332] hover:underline cursor-pointer"
                      >
                        <Star className="w-3 h-3" /> Set Main
                      </button>
                    ) : (
                      <span className="text-[11px] text-emerald-700 font-semibold">Profile Picture</span>
                    )}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing({ ...p })}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-[#1B4332] hover:bg-stone-100 cursor-pointer"
                        title="Edit photo note"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(p)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Delete photo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Photo Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[#1C241E]">Edit Photo Log Entry</h3>
              <button onClick={() => setEditing(null)} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Date Taken</label>
                  <input
                    type="date"
                    required
                    value={editing.takenDate}
                    onChange={(e) => setEditing({ ...editing, takenDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Age Label</label>
                  <input
                    value={editing.ageLabel}
                    onChange={(e) => setEditing({ ...editing, ageLabel: e.target.value })}
                    placeholder="e.g. 12 wks"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Look Tag</label>
                <select
                  value={editing.tag}
                  onChange={(e) => setEditing({ ...editing, tag: e.target.value as RabbitPhotoTag })}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs bg-white"
                >
                  {(Object.keys(PHOTO_TAG_META) as RabbitPhotoTag[]).map((k) => (
                    <option key={k} value={k}>
                      {PHOTO_TAG_META[k].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Caption / Notes</label>
                <textarea
                  rows={3}
                  value={editing.caption}
                  onChange={(e) => setEditing({ ...editing, caption: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl border border-stone-300 text-xs cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox */}
      {activeLightbox && lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxIndex(null)}
        >
          <div className="relative max-w-4xl w-full space-y-3" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setLightboxIndex(null)}
              className="absolute -top-10 right-0 text-white/80 hover:text-white p-1 cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            <div className="relative bg-black rounded-2xl overflow-hidden flex items-center justify-center max-h-[75vh]">
              <img
                src={apiUrl(activeLightbox.photoUrl)}
                alt={activeLightbox.caption || rabbit.name}
                className="max-h-[75vh] w-auto object-contain"
              />
              {filteredPhotos.length > 1 && (
                <>
                  <button
                    onClick={() => setLightboxIndex((lightboxIndex - 1 + filteredPhotos.length) % filteredPhotos.length)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() => setLightboxIndex((lightboxIndex + 1) % filteredPhotos.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
            <div className="bg-white/10 backdrop-blur-xs text-white rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <strong>{activeLightbox.takenDate}</strong>
                {activeLightbox.ageLabel ? ` • ${activeLightbox.ageLabel}` : ''}
                {activeLightbox.caption ? ` — ${activeLightbox.caption}` : ''}
              </div>
              <span className="opacity-80">
                {lightboxIndex + 1} / {filteredPhotos.length}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

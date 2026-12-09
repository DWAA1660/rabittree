import { publicShowPath } from '../lib/publicShow';
import { UpcomingShowRemovalAction } from '../components/UpcomingShowRemovalAction';
import { localDateKey } from '@rabbittree/shared';
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Award,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Compass,
  ExternalLink,
  Lock,
  Mail,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Printer,
  Search,
  Star,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  ARBA_BREEDS,
  formatSexLabel,
  formatWeight,
  SHOW_PLACEMENTS,
  type Rabbit,
  type ShowEntryItem,
  type ShowRecord,
  type UpcomingShow,
  type UpcomingShowType,
} from '@rabbittree/shared';
import { ApiError, apiFetch, apiUrl } from '../lib/api';
import { exportFile } from '../lib/fileExport';
import { showEntryCsv } from '../lib/showEntryCsv';
import { useAuth } from '../context/AuthContext';
import { VerifiedPlaceInput } from '../components/VerifiedPlaceInput';

interface ShowsResponse {
  records: ShowRecord[];
  gcTracker: Array<{
    rabbitId: string;
    rabbitName: string;
    legs: number;
    seniorLegs: number;
    uniqueJudges: number;
    gcEligible: boolean;
  }>;
}

const SHOW_TYPE_META: Record<UpcomingShowType, { label: string; color: string }> = {
  arba_all_breed: { label: 'ARBA All-Breed', color: 'bg-[#EDF6F0] text-[#1B4332]' },
  double_show: { label: 'Double / Triple Show', color: 'bg-blue-100 text-blue-800' },
  specialty: { label: 'Breed Specialty', color: 'bg-purple-100 text-purple-800' },
  convention: { label: 'ARBA Convention', color: 'bg-amber-100 text-amber-900' },
  county_fair: { label: 'County / State Fair', color: 'bg-emerald-100 text-emerald-800' },
  youth_4h: { label: 'Youth / 4-H Show', color: 'bg-pink-100 text-pink-800' },
};

const DISTANCE_OPTIONS = [
  { value: '', label: 'Any Distance' },
  { value: '25', label: 'Within 25 mi' },
  { value: '50', label: 'Within 50 mi' },
  { value: '100', label: 'Within 100 mi' },
  { value: '250', label: 'Within 250 mi' },
  { value: '500', label: 'Within 500 mi' },
];

type EntryDraft = { entryClass: string; notes: string };
type EntryWriteState = { kind: 'saving' | 'saved' | 'error' };

function hasEntryChanges(entry: ShowEntryItem, draft?: EntryDraft) {
  return Boolean(draft && (draft.entryClass !== entry.entryClass || draft.notes !== entry.notes));
}


export function ShowsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, settings } = useAuth();
  const [tab, setTab] = useState<'upcoming' | 'entries' | 'results'>('upcoming');

  // Private per-show entry lists state
  const [myEntries, setMyEntries] = useState<ShowEntryItem[]>([]);
  const [entryListState, setEntryListState] = useState<'loading' | 'ready' | 'error'>('loading');
  const entryListRequest = useRef(0);
  const [selectedEntryShowId, setSelectedEntryShowId] = useState<string>('');
  const [entrySearch, setEntrySearch] = useState('');
  const exportLock = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [entryExportResult, setEntryExportResult] = useState<{ showId: string; error: boolean; text: string } | null>(null);
  const [entryDrafts, setEntryDrafts] = useState<Record<string, EntryDraft>>({});
  const [entryWrites, setEntryWrites] = useState<Record<string, EntryWriteState>>({});
  const pendingEntryWrites = useRef(new Map<string, AbortController>());

  // Past results & GC tracker state
  const [data, setData] = useState<ShowsResponse>({ records: [], gcTracker: [] });
  const [rabbits, setRabbits] = useState<Rabbit[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resultSaving, setResultSaving] = useState(false);
  const [resultNotice, setResultNotice] = useState<{ error: boolean; message: string } | null>(null);
  const resultLock = useRef(false);
  const [form, setForm] = useState({
    rabbitId: '',
    showName: '',
    showDate: localDateKey(undefined, settings?.timeZone ?? undefined),
    location: '',
    judge: '',
    rabbitClass: 'Senior Buck',
    placement: '1st',
    rabbitsInClass: 5,
    exhibitorsInClass: 3,
    wonLeg: true,
    legNumber: '',
    remarks: '',
  });

  // Upcoming Shows state & Nearby Location + Distance Filters
  const [upcomingShows, setUpcomingShows] = useState<UpcomingShow[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [breedFilter, setBreedFilter] = useState('all');
  const [onlyMine, setOnlyMine] = useState(false);
  const [includePast, setIncludePast] = useState(false);
  const [sortBy, setSortBy] = useState<'date' | 'distance'>('date');

  const [filterLocation, setFilterLocation] = useState('');
  const [filterLocationVerified, setFilterLocationVerified] = useState(false);
  const [filterLat, setFilterLat] = useState<number | null>(null);
  const [filterLon, setFilterLon] = useState<number | null>(null);
  const [radiusMiles, setRadiusMiles] = useState('');
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState('');

  // Post / Edit Upcoming Show Modal
  const [showPostModal, setShowPostModal] = useState(false);
  const [editingUpcomingId, setEditingUpcomingId] = useState<string | null>(null);
  const [postError, setPostError] = useState('');
  const [duplicateCandidate, setDuplicateCandidate] = useState<UpcomingShow | null>(null);
  const [showPhotoFile, setShowPhotoFile] = useState<File | null>(null);
  const [showPhotoPreview, setShowPhotoPreview] = useState<string | null>(null);
  const [breedPickerVal, setBreedPickerVal] = useState('');
  const [postForm, setPostForm] = useState({
    title: '',
    publiclyListed: false,
    cancelled: false,
    clubName: '',
    showTypes: ['arba_all_breed'] as UpcomingShowType[],
    startDate: localDateKey(undefined, settings?.timeZone ?? undefined),
    startTime: '08:30',
    endDate: '',
    endTime: '',
    city: '',
    cityVerified: false,
    cityLat: null as number | null,
    cityLon: null as number | null,
    venueName: '',
    address: '',
    addressVerified: false,
    lat: null as number | null,
    lon: null as number | null,
    sanctionedBreeds: [] as string[],
    entryDeadline: '',
    entryFeeText: '',
    secretaryName: '',
    secretaryEmail: '',
    catalogUrl: '',
    notes: '',
  });

  async function loadResults() {
    const [s, r] = await Promise.all([
      apiFetch<ShowsResponse>('/shows'),
      apiFetch<Rabbit[]>('/rabbits'),
    ]);
    setData(s);
    setRabbits(r);
    if (r.length && !form.rabbitId) setForm((f) => ({ ...f, rabbitId: r[0].id }));
  }

  async function loadMyEntries() {
    const generation = ++entryListRequest.current;
    setEntryListState('loading');
    try {
      const list = await apiFetch<ShowEntryItem[]>('/shows/entries', { offlineCache: false });
      if (generation !== entryListRequest.current) return;
      setMyEntries(list);
      setEntryListState('ready');
    } catch {
      if (generation === entryListRequest.current) setEntryListState('error');
    }
  }

  async function loadUpcoming() {
    const qs = new URLSearchParams();
    if (searchQ.trim()) qs.set('q', searchQ.trim());
    if (breedFilter !== 'all') qs.set('breed', breedFilter);
    if (onlyMine) qs.set('onlyMine', 'true');
    if (includePast) qs.set('includePast', 'true');
    if (filterLat !== null && filterLon !== null) {
      qs.set('lat', String(filterLat));
      qs.set('lon', String(filterLon));
      if (radiusMiles) qs.set('radiusMiles', radiusMiles);
      qs.set('sort', sortBy);
    } else {
      qs.set('sort', sortBy);
    }
    const list = await apiFetch<UpcomingShow[]>(`/shows/upcoming?${qs.toString()}`);
    setUpcomingShows(list);
    if (!selectedEntryShowId && list.length > 0) {
      const firstGoing = list.find((s) => s.myRsvp === 'going') || list[0];
      setSelectedEntryShowId(firstGoing.id);
    }
  }

  useEffect(() => {
    loadResults();
    void loadMyEntries();
    return () => {
      entryListRequest.current++;
      pendingEntryWrites.current.forEach((controller) => controller.abort());
      pendingEntryWrites.current.clear();
    };
  }, []);

  useEffect(() => {
    loadUpcoming();
  }, [breedFilter, onlyMine, includePast, filterLat, filterLon, radiusMiles, sortBy]);

  function handleUseMyGps() {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by your browser — type your town above instead.');
      return;
    }
    setGpsError('');
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFilterLat(pos.coords.latitude);
        setFilterLon(pos.coords.longitude);
        setFilterLocation('My Current Location (GPS)');
        setFilterLocationVerified(true);
        if (!radiusMiles) setRadiusMiles('100');
        setSortBy('distance');
        setLocatingGps(false);
      },
      () => {
        setGpsError('Could not get GPS location — type your town/city in the box instead.');
        setLocatingGps(false);
      },
      { timeout: 8000 }
    );
  }

  function clearLocationFilter() {
    setFilterLocation('');
    setFilterLocationVerified(false);
    setFilterLat(null);
    setFilterLon(null);
    setRadiusMiles('');
    setSortBy('date');
    setGpsError('');
  }

  function openNewUpcomingModal() {
    const today = localDateKey(undefined, settings?.timeZone ?? undefined);
    setEditingUpcomingId(null);
    setPostError('');
    setDuplicateCandidate(null);
    setShowPhotoFile(null);
    setShowPhotoPreview(null);
    setPostForm({
      title: '',
      publiclyListed: false,
      cancelled: false,
      clubName: '',
      showTypes: ['arba_all_breed'],
      startDate: today,
      startTime: '08:30',
      endDate: '',
      endTime: '',
      city: '',
      cityVerified: false,
      cityLat: null,
      cityLon: null,
      venueName: '',
      address: '',
      addressVerified: false,
      lat: null,
      lon: null,
      sanctionedBreeds: [],
      entryDeadline: '',
      entryFeeText: '',
      secretaryName: '',
      secretaryEmail: '',
      catalogUrl: '',
      notes: '',
    });
    setShowPostModal(true);
  }

  function openEditUpcomingModal(sh: UpcomingShow) {
    setEditingUpcomingId(sh.id);
    setPostError('');
    setDuplicateCandidate(null);
    setShowPhotoFile(null);
    setShowPhotoPreview(sh.photoUrl ? apiUrl(sh.photoUrl) : null);
    setPostForm({
      title: sh.title,
      publiclyListed: Boolean(sh.publiclyListed),
      cancelled: Boolean(sh.cancelled),
      clubName: sh.clubName,
      showTypes: sh.showTypes?.length ? sh.showTypes : [sh.showType],
      startDate: sh.startDate,
      startTime: sh.startTime || '',
      endDate: sh.endDate || '',
      endTime: sh.endTime || '',
      city: sh.city,
      cityVerified: true,
      cityLat: sh.lat,
      cityLon: sh.lon,
      venueName: sh.venueName,
      address: sh.address,
      addressVerified: Boolean(sh.address),
      lat: sh.lat,
      lon: sh.lon,
      sanctionedBreeds: sh.sanctionedBreeds || [],
      entryDeadline: sh.entryDeadline || '',
      entryFeeText: sh.entryFeeText,
      secretaryName: sh.secretaryName,
      secretaryEmail: sh.secretaryEmail,
      catalogUrl: sh.catalogUrl,
      notes: sh.notes,
    });
    setShowPostModal(true);
  }

  function toggleShowType(t: UpcomingShowType) {
    setPostForm((f) => {
      const exists = f.showTypes.includes(t);
      if (exists && f.showTypes.length === 1) return f; // keep at least 1 selected
      return {
        ...f,
        showTypes: exists ? f.showTypes.filter((x) => x !== t) : [...f.showTypes, t],
      };
    });
  }

  async function submitUpcomingShow(forceCreate = false) {
    setPostError('');
    setDuplicateCandidate(null);

    if (!postForm.cityVerified || !postForm.city.trim()) {
      setPostError('Please search and click a verified Town / City so breeders can see distance from their location.');
      return;
    }
    if (postForm.endDate && postForm.endDate < postForm.startDate) {
      setPostError('Show End Date must be on or after the Start Date.');
      return;
    }

    const finalLat = postForm.lat ?? postForm.cityLat;
    const finalLon = postForm.lon ?? postForm.cityLon;
    const payload = {
      title: postForm.title.trim(),
      publiclyListed: postForm.publiclyListed,
      cancelled: postForm.cancelled,
      clubName: postForm.clubName.trim(),
      showType: postForm.showTypes[0] || 'arba_all_breed',
      showTypes: postForm.showTypes,
      startDate: postForm.startDate,
      startTime: postForm.startTime.trim(),
      endDate: postForm.endDate || null,
      endTime: postForm.endTime.trim(),
      city: postForm.city.trim(),
      venueName: postForm.venueName.trim(),
      address: postForm.address.trim(),
      lat: finalLat,
      lon: finalLon,
      sanctionedBreeds: postForm.sanctionedBreeds,
      entryDeadline: postForm.entryDeadline || null,
      entryFeeText: postForm.entryFeeText.trim(),
      secretaryName: postForm.secretaryName.trim(),
      secretaryEmail: postForm.secretaryEmail.trim(),
      catalogUrl: postForm.catalogUrl.trim(),
      notes: postForm.notes.trim(),
      forceCreate,
    };

    try {
      let savedShow: UpcomingShow;
      if (editingUpcomingId) {
        savedShow = await apiFetch<UpcomingShow>(`/shows/upcoming/${editingUpcomingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        const token = localStorage.getItem('rabbittree_token');
        const resp = await fetch(apiUrl('/api/v1/shows/upcoming'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        });
        const body = await resp.json().catch(() => ({}));
        if (resp.status === 409 && body?.duplicateShow) {
          setDuplicateCandidate(body.duplicateShow);
          setPostError(body.error || 'A similar show is already posted.');
          return;
        }
        if (!resp.ok) {
          throw new Error(body?.error || 'Could not save upcoming show');
        }
        savedShow = body as UpcomingShow;
      }

      if (showPhotoFile && savedShow?.id) {
        const fd = new FormData();
        fd.append('photo', showPhotoFile);
        await apiFetch(`/shows/upcoming/${savedShow.id}/photo`, { method: 'POST', body: fd });
      }

      setShowPostModal(false);
      setEditingUpcomingId(null);
      setShowPhotoFile(null);
      setShowPhotoPreview(null);
      loadUpcoming();
    } catch (err: any) {
      setPostError(err.message || 'Could not save upcoming show');
    }
  }

  async function handleSaveUpcomingShow(e: React.FormEvent) {
    e.preventDefault();
    await submitUpcomingShow(false);
  }

  async function toggleRabbitForShow(showId: string, rabbitId: string) {
    if (entryListState !== 'ready') return;
    const existing = myEntries.find((e) => e.showId === showId && e.rabbitId === rabbitId);
    if (existing) {
      await apiFetch(`/shows/entries/${existing.id}`, { method: 'DELETE' });
    } else {
      await apiFetch(`/shows/upcoming/${showId}/entries`, {
        method: 'POST',
        body: JSON.stringify({ rabbitId }),
      });
    }
    await Promise.all([loadMyEntries(), loadUpcoming()]);
  }

  function changeEntryDraft(entry: ShowEntryItem, patch: Partial<EntryDraft>) {
    setEntryDrafts((previous) => ({
      ...previous,
      [entry.id]: { ...(previous[entry.id] ?? { entryClass: entry.entryClass, notes: entry.notes }), ...patch },
    }));
    setEntryWrites((previous) => {
      if (previous[entry.id]?.kind !== 'saved') return previous;
      const { [entry.id]: _saved, ...remaining } = previous;
      return remaining;
    });
  }

  async function saveShowEntry(entry: ShowEntryItem) {
    const draft = entryDrafts[entry.id];
    if (!draft || entryListState !== 'ready' || pendingEntryWrites.current.has(entry.id)) return;
    const request = new AbortController();
    pendingEntryWrites.current.set(entry.id, request);
    setEntryWrites((previous) => ({ ...previous, [entry.id]: { kind: 'saving' } }));
    const patch = { entryClass: draft.entryClass.trim(), notes: draft.notes.trim() };
    try {
      const result = await apiFetch<{ ok: boolean }>(`/shows/entries/${entry.id}`, {
        method: 'PUT', body: JSON.stringify(patch), signal: request.signal,
      });
      if (result?.ok !== true) throw new Error('The save was not confirmed.');
      if (request.signal.aborted) return;
      setMyEntries((previous) => previous.map((item) => item.id === entry.id ? { ...item, ...patch } : item));
      setEntryDrafts((previous) => {
        if (previous[entry.id] !== draft) return previous;
        const { [entry.id]: _saved, ...remaining } = previous;
        return remaining;
      });
      setEntryWrites((previous) => ({ ...previous, [entry.id]: { kind: 'saved' } }));
      // Supersede any list read that started before this write was acknowledged.
      void loadMyEntries();
    } catch {
      if (!request.signal.aborted) setEntryWrites((previous) => ({ ...previous, [entry.id]: { kind: 'error' } }));
    } finally {
      if (pendingEntryWrites.current.get(entry.id) === request) pendingEntryWrites.current.delete(entry.id);
    }
  }

  function hasUnconfirmedEntries(showId: string, includePendingRef = false) {
    return myEntries.some((entry) => entry.showId === showId && (
      entryWrites[entry.id]?.kind === 'saving' || (includePendingRef && pendingEntryWrites.current.has(entry.id)) || hasEntryChanges(entry, entryDrafts[entry.id])
    ));
  }

  async function exportShowEntries(show: UpcomingShow) {
    if (entryListState !== 'ready' || exportLock.current || hasUnconfirmedEntries(show.id, true)) return;
    exportLock.current = true;
    setExporting(true);
    setEntryExportResult(null);
    try {
      const slug = show.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'show';
      const csv = showEntryCsv(myEntries, show.id, settings?.weightUnit);
      const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
      const outcome = await exportFile(blob, `rabbittree-${slug}-${show.startDate}-entries.csv`);
      setEntryExportResult({ showId: show.id, error: false, text: outcome === 'canceled' ? 'Export canceled.' :
        outcome === 'shared' ? 'Show entries shared through your device.' : 'Show entry CSV download started.' });
    } catch (error) {
      setEntryExportResult({ showId: show.id, error: true, text: error instanceof Error ? error.message : 'Could not export the show entries. Try again.' });
    } finally {
      exportLock.current = false;
      setExporting(false);
    }
  }

  function printShowEntryList(show: UpcomingShow, entries: ShowEntryItem[]) {
    const win = window.open('', '_blank', 'width=900,height=720');
    if (!win) return;
    const esc = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const rowsHtml = entries
      .map(
        (e, idx) => `<tr>
          <td>${idx + 1}</td>
          <td><strong>${esc(`${e.prefix ? `${e.prefix} ` : ''}${e.rabbitName}`)}</strong></td>
          <td style="font-family:monospace;">${esc(e.tattoo || '—')}</td>
          <td>${esc(e.breed || '—')}</td>
          <td>${esc(e.variety || '—')}</td>
          <td>${esc(formatSexLabel(e.sex, e.species))}</td>
          <td>${esc(formatWeight(e.weightGrams, settings?.weightUnit))}</td>
          <td>${esc(e.entryClass || '—')}</td>
          <td>${esc(e.notes || '')}</td>
          <td style="text-align:center;">☐</td>
        </tr>`
      )
      .join('');

    win.document.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Show Entry List — ${esc(show.title)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #111827; padding: 24px; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  .meta { font-size: 12px; color: #4B5563; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #D1D5DB; padding: 6px 8px; text-align: left; }
  th { background: #F3F4F6; font-weight: 700; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
  <h1>${esc(show.title)} — Private Show Entry List</h1>
  <div class="meta">
    <strong>Date:</strong> ${esc(show.startDate)}${show.startTime ? ` at ${esc(show.startTime)} (1st show)` : ''}${show.endDate && show.endDate !== show.startDate ? ` – ${esc(show.endDate)}${show.endTime ? ` ${esc(show.endTime)}` : ''}` : ''}<br/>
    <strong>Location:</strong> ${esc([show.venueName, show.address, show.city].filter(Boolean).join(' • '))}<br/>
    <strong>Exhibitor:</strong> ${esc(settings?.name || user?.ownerName || '')} • <strong>Total Animals:</strong> ${entries.length}
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Animal</th>
        <th>Ear # / Tag</th>
        <th>Breed</th>
        <th>Variety / Color</th>
        <th>Sex</th>
        <th>Weight</th>
        <th>Class</th>
        <th>Notes</th>
        <th>Cooped</th>
      </tr>
    </thead>
    <tbody>${rowsHtml || '<tr><td colspan="10">No animals selected for this show.</td></tr>'}</tbody>
  </table>
  <script>window.onload = () => window.print();</script>
</body>
</html>`);
    win.document.close();
  }

  async function handleRsvp(showId: string, nextStatus: 'going' | 'interested' | 'none') {
    const updated = await apiFetch<UpcomingShow>(`/shows/upcoming/${showId}/rsvp`, {
      method: 'POST',
      body: JSON.stringify({ status: nextStatus, addCalendarTask: nextStatus === 'going' }),
    });
    setUpcomingShows((prev) =>
      prev.map((sh) => (sh.id === showId ? { ...updated, distanceMiles: sh.distanceMiles } : sh))
    );
  }

  function addSanctionedBreed(breed: string) {
    if (!breed || postForm.sanctionedBreeds.includes(breed)) return;
    setPostForm((f) => ({ ...f, sanctionedBreeds: [...f.sanctionedBreeds, breed] }));
    setBreedPickerVal('');
  }

  // Past Show Results handlers
  function startEdit(s: ShowRecord) {
    if (resultLock.current) return;
    setResultNotice(null);
    setEditingId(s.id);
    setForm({
      rabbitId: s.rabbitId,
      showName: s.showName,
      showDate: s.showDate,
      location: s.location,
      judge: s.judge,
      rabbitClass: s.rabbitClass,
      placement: s.placement,
      rabbitsInClass: s.rabbitsInClass,
      exhibitorsInClass: s.exhibitorsInClass,
      wonLeg: s.wonLeg,
      legNumber: s.legNumber,
      remarks: s.remarks,
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm((f) => ({ ...f, showName: '', judge: '', legNumber: '', remarks: '' }));
  }

  async function handleSubmitResult(e: React.FormEvent) {
    e.preventDefault();
    if (resultLock.current) return;
    resultLock.current = true;
    setResultSaving(true);
    setResultNotice(null);
    const payload = {
      ...form,
      rabbitsInClass: Number(form.rabbitsInClass),
      exhibitorsInClass: Number(form.exhibitorsInClass),
    };
    try {
      const response = await apiFetch<ShowRecord>(editingId ? `/shows/${editingId}` : '/shows', {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      if (!response?.id) throw new Error('Missing saved result.');
    } catch (error) {
      const clearlyRejected = error instanceof ApiError && [400, 404, 422].includes(error.status);
      setResultNotice({ error: true, message: clearlyRejected
        ? `Could not save the result: ${error.message}. Your entries were kept.`
        : 'The result could not be confirmed. Your entries were kept. See whether it already appears below before trying again.' });
      if (!clearlyRejected) void loadResults().catch(() => {});
      resultLock.current = false;
      setResultSaving(false);
      return;
    }

    resetForm();
    setResultNotice({ error: false, message: 'Show result saved.' });
    try {
      await loadResults();
    } catch {
      setResultNotice({ error: false, message: 'Show result saved. Reopen the page to refresh the results list.' });
    } finally {
      resultLock.current = false;
      setResultSaving(false);
    }
  }

  async function handleDeleteResult(id: string) {
    await apiFetch(`/shows/${id}`, { method: 'DELETE' });
    loadResults();
  }

  return (
    <div className="space-y-6">
      {/* Header + Main CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          {embedded ? (
            <h2 className="text-lg font-bold text-[#1C241E]">Shows &amp; Legs</h2>
          ) : (
            <h1 className="text-2xl font-bold text-[#1C241E]">Shows &amp; Legs</h1>
          )}
          <p className="text-sm text-stone-600">
            Find nearby upcoming ARBA &amp; specialty shows by distance, RSVP to plan with fellow breeders, and track Grand Champion legs.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewUpcomingModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold cursor-pointer shadow-xs shrink-0"
        >
          <Plus className="w-4 h-4" /> Post Upcoming Show
        </button>
      </div>

      {/* Main Tab Switcher */}
      <div className="inline-flex flex-wrap bg-white rounded-xl border border-[#E5E2D8] p-1 w-full sm:w-auto gap-1">
        <button
          onClick={() => setTab('upcoming')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
            tab === 'upcoming' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" /> Upcoming Shows ({upcomingShows.length})
        </button>
        <button
          onClick={() => setTab('entries')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
            tab === 'entries' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <Lock className="w-3.5 h-3.5" /> My Show Entries{entryListState === 'ready' ? ` (${myEntries.length})` : ''}
        </button>
        <button
          onClick={() => setTab('results')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
            tab === 'results' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <Award className="w-3.5 h-3.5" /> My Results &amp; Legs ({data.records.length})
        </button>
      </div>

      {/* TAB 1: UPCOMING SHOWS & NEARBY DISTANCE FINDER */}
      {tab === 'upcoming' && (
        <div className="space-y-4">
          {/* Location, Distance, Breed & Search Filters */}
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-3">
            <div className="grid sm:grid-cols-12 gap-2.5 items-end">
              {/* Location Origin Picker */}
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-bold text-stone-600 mb-1">
                  Find Shows Near Town / City
                </label>
                <div className="flex gap-1.5">
                  <div className="flex-1 min-w-0">
                    <VerifiedPlaceInput
                      kind="city"
                      value={filterLocation}
                      verified={filterLocationVerified}
                      placeholder="Type your town & click to verify..."
                      onChange={(res) => {
                        setFilterLocation(res.value);
                        setFilterLocationVerified(res.verified);
                        if (res.verified && res.lat !== undefined && res.lon !== undefined) {
                          setFilterLat(res.lat ?? null);
                          setFilterLon(res.lon ?? null);
                          if (!radiusMiles) setRadiusMiles('100');
                          setSortBy('distance');
                        } else if (!res.value.trim()) {
                          setFilterLat(null);
                          setFilterLon(null);
                          setRadiusMiles('');
                        }
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleUseMyGps}
                    disabled={locatingGps}
                    title="Use my current GPS location"
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[#B7E4C7] bg-[#EDF6F0] hover:bg-[#D8F3DC] text-[#1B4332] text-xs font-bold cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{locatingGps ? '...' : 'GPS'}</span>
                  </button>
                  {(filterLat !== null || filterLocation) && (
                    <button
                      type="button"
                      onClick={clearLocationFilter}
                      title="Clear location filter"
                      className="p-2 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-500 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Distance Radius */}
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Max Distance</label>
                <select
                  value={radiusMiles}
                  disabled={filterLat === null}
                  onChange={(e) => setRadiusMiles(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold disabled:bg-stone-100 disabled:text-stone-400"
                >
                  {DISTANCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {filterLat === null && opt.value ? `${opt.label} (pick town first)` : opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Sort Order */}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Sort By</label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'date' | 'distance')}
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold"
                >
                  <option value="date">Soonest Date</option>
                  <option value="distance" disabled={filterLat === null}>
                    Nearest First
                  </option>
                </select>
              </div>

              {/* Sanctioned Breed */}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Sanctioned Breed</label>
                <select
                  value={breedFilter}
                  onChange={(e) => setBreedFilter(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold"
                >
                  <option value="all">All Breeds</option>
                  {ARBA_BREEDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {gpsError && <div className="text-xs text-amber-700 font-medium">{gpsError}</div>}

            <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-stone-100">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadUpcoming();
                }}
                className="relative w-full sm:flex-1 sm:min-w-[200px]"
              >
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search show name, club, fairgrounds, state..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-stone-200 text-xs"
                />
              </form>

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyMine}
                  onChange={(e) => setOnlyMine(e.target.checked)}
                  className="accent-[#1B4332]"
                />
                My Shows (Going / Hosting)
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePast}
                  onChange={(e) => setIncludePast(e.target.checked)}
                  className="accent-[#1B4332]"
                />
                Include Past Shows
              </label>
            </div>
          </div>

          {/* Upcoming Shows List */}
          {upcomingShows.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center space-y-3">
              <Calendar className="w-10 h-10 text-stone-300 mx-auto" />
              <p className="font-bold text-sm text-stone-700">
                No upcoming shows match your filters yet.
              </p>
              <p className="text-xs text-stone-500 max-w-md mx-auto">
                Know of an upcoming ARBA show, specialty show, or county fair? Post it so nearby breeders can find it, RSVP, and coordinate show runs!
              </p>
              <button
                type="button"
                onClick={openNewUpcomingModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Post the First Upcoming Show
              </button>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {upcomingShows.map((sh) => {
                const meta = SHOW_TYPE_META[sh.showType] || SHOW_TYPE_META.arba_all_breed;
                const isHost = sh.userId === user?.id;
                const mapsQuery = encodeURIComponent(
                  sh.lat && sh.lon ? `${sh.lat},${sh.lon}` : `${sh.venueName || ''} ${sh.address || sh.city}`.trim()
                );

                return (
                  <div
                    key={sh.id}
                    className="bg-white rounded-2xl border border-[#E5E2D8] p-5 flex flex-col justify-between space-y-4 shadow-2xs"
                  >
                    <div className="space-y-2.5">
                      {sh.photoUrl && (
                        <div className="rounded-xl overflow-hidden border border-stone-200 bg-stone-50 max-h-48">
                          <img
                            src={apiUrl(sh.photoUrl)}
                            alt={sh.title}
                            className="w-full h-44 object-cover"
                          />
                        </div>
                      )}

                      {/* Badges + Edit/Delete */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(sh.showTypes?.length ? sh.showTypes : [sh.showType]).map((st) => {
                            const stMeta = SHOW_TYPE_META[st] || meta;
                            return (
                              <span key={st} className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${stMeta.color}`}>
                                {stMeta.label}
                              </span>
                            );
                          })}
                          {sh.distanceMiles !== null && (
                            <span
                              className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900"
                              title={sh.distanceOriginLabel ? `Distance from ${sh.distanceOriginLabel}` : undefined}
                            >
                              <Navigation className="w-2.5 h-2.5" /> {sh.distanceMiles} mi away
                            </span>
                          )}
                        </div>
                        {isHost && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditUpcomingModal(sh)}
                              className="p-1.5 rounded-lg text-stone-400 hover:text-[#1B4332] hover:bg-stone-100 cursor-pointer"
                              title="Edit upcoming show"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <UpcomingShowRemovalAction showId={sh.id} title={sh.title} onRemoved={(cancelled) => {
                              setUpcomingShows((previous) => cancelled
                                ? previous.map((item) => item.id === sh.id ? { ...item, cancelled: true } : item)
                                : previous.filter((item) => item.id !== sh.id));
                            }} />
                          </div>
                        )}
                      </div>

                      {/* Title & Club */}
                      <div>
                        <h3 className="font-bold text-base text-[#1C241E] leading-snug">{sh.title}</h3>
                        {sh.cancelled && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-900">Cancelled</span>}
                        {sh.publiclyListed && <Link to={publicShowPath(sh.id)} className="block text-xs font-semibold text-[#1B4332] underline">Open shareable show page<span className="sr-only">: {sh.title}</span></Link>}
                        {sh.clubName && <div className="text-xs font-semibold text-[#1B4332]">{sh.clubName}</div>}
                      </div>

                      {/* Date & Venue */}
                      <div className="space-y-1 text-xs text-stone-700">
                        <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                          <Calendar className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                          <span>
                            {sh.startDate}
                            {sh.startTime ? ` at ${sh.startTime}` : ''}
                            {sh.endDate && sh.endDate !== sh.startDate ? ` – ${sh.endDate}` : ''}
                            {sh.endTime ? ` (${sh.endTime})` : ''}
                          </span>
                          {sh.entryDeadline && (
                            <span className="text-[11px] font-medium text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full">
                              Entries due {sh.entryDeadline}
                            </span>
                          )}
                        </div>

                        <div className="flex items-start gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#1B4332] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <span className="font-semibold">{sh.city}</span>
                            {sh.venueName && <span> • {sh.venueName}</span>}
                            {sh.address && <div className="text-[11px] text-stone-500">{sh.address}</div>}
                            <a
                              href={`https://www.openstreetmap.org/search?query=${mapsQuery}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1B4332] hover:underline mt-0.5"
                            >
                              Open in Maps <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                        </div>
                      </div>

                      {/* Sanctioned Breeds */}
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {sh.sanctionedBreeds.length > 0 ? (
                          sh.sanctionedBreeds.map((b) => (
                            <span
                              key={b}
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-700"
                            >
                              🐇 {b}
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-600">
                            All ARBA Breeds Welcome
                          </span>
                        )}
                      </div>

                      {/* Fees, Secretary, Catalog, Notes */}
                      {(sh.entryFeeText || sh.secretaryEmail || sh.catalogUrl) && (
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-stone-600">
                          {sh.entryFeeText && <span>Fee: <strong>{sh.entryFeeText}</strong></span>}
                          {sh.secretaryEmail && (
                            <a href={`mailto:${sh.secretaryEmail}`} className="inline-flex items-center gap-1 text-[#1B4332] font-semibold hover:underline">
                              <Mail className="w-3 h-3" /> {sh.secretaryName || 'Show Secretary'}
                            </a>
                          )}
                          {sh.catalogUrl && (
                            <a
                              href={sh.catalogUrl.startsWith('http') ? sh.catalogUrl : `https://${sh.catalogUrl}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#1B4332] font-semibold hover:underline"
                            >
                              Show Catalog <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      )}

                      {sh.notes && (
                        <p className="text-xs text-stone-600 bg-stone-50 rounded-xl p-2.5 whitespace-pre-wrap">
                          {sh.notes}
                        </p>
                      )}

                      {/* Who's Going */}
                      <div className="pt-1 text-xs text-stone-600 space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold text-[#1C241E]">
                          <Users className="w-3.5 h-3.5 text-[#1B4332]" />
                          <span>
                            {sh.attendeesCount} going • {sh.interestedCount} interested
                          </span>
                          <span className="text-[11px] text-stone-400 font-normal">
                            • Posted by{' '}
                            <Link to={`/r/${sh.hostSlug}`} className="hover:underline text-stone-600 font-medium">
                              {sh.hostRabbitryName}
                            </Link>
                          </span>
                        </div>
                        {sh.attendees.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {sh.attendees.slice(0, 6).map((a) => (
                              <Link
                                key={a.userId}
                                to={`/r/${a.slug}`}
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full hover:underline ${
                                  a.status === 'going'
                                    ? 'bg-[#EDF6F0] text-[#1B4332]'
                                    : 'bg-stone-100 text-stone-600'
                                }`}
                              >
                                {a.rabbitryName} {a.status === 'going' ? '✓' : '★'}
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* RSVP Action Bar */}
                    <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={sh.cancelled && sh.myRsvp !== 'going'}
                          onClick={() => handleRsvp(sh.id, sh.myRsvp === 'going' ? 'none' : 'going')}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                            sh.myRsvp === 'going'
                              ? 'bg-[#1B4332] text-white'
                              : 'bg-[#EDF6F0] text-[#1B4332] hover:bg-[#D8F3DC]'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {sh.myRsvp === 'going' ? "I'm Going!" : 'Plan to Go'}
                        </button>
                        <button
                          type="button"
                          disabled={sh.cancelled && sh.myRsvp !== 'interested'}
                          onClick={() => handleRsvp(sh.id, sh.myRsvp === 'interested' ? 'none' : 'interested')}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition ${
                            sh.myRsvp === 'interested'
                              ? 'bg-amber-200 text-amber-950'
                              : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${sh.myRsvp === 'interested' ? 'fill-amber-700' : ''}`} />
                          Interested
                        </button>
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedEntryShowId(sh.id);
                            setTab('entries');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1B4332] bg-[#EDF6F0] hover:bg-[#D8F3DC] px-2.5 py-1 rounded-lg cursor-pointer"
                        >
                          <ClipboardList className="w-3.5 h-3.5" /> My List ({sh.myEntriesCount || 0})
                        </button>
                        <Link
                          to="/deliveries"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1B4332] hover:underline"
                        >
                          <Truck className="w-3.5 h-3.5" /> Show Run →
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PRIVATE PER-USER SHOW ENTRY LISTS */}
      {tab === 'entries' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg text-[#1C241E] flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#1B4332]" /> My Private Show Entry Lists
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Private to your account — choose which specific rabbits or guinea pigs you&apos;re bringing to each show and print a simple checklist.
                </p>
              </div>
              {(() => {
                const activeShow = upcomingShows.find((s) => s.id === selectedEntryShowId);
                const showEntries = myEntries.filter((e) => e.showId === selectedEntryShowId);
                const unconfirmedEntries = hasUnconfirmedEntries(selectedEntryShowId);
                return activeShow && entryListState === 'ready' ? (
                  <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => printShowEntryList(activeShow, showEntries)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    <Printer className="w-4 h-4" /> Print Show List ({showEntries.length})
                  </button>
                  <button type="button" className="workspace-button" disabled={exporting || !showEntries.length || unconfirmedEntries}
                    aria-describedby={unconfirmedEntries ? 'entry-export-save-hint' : undefined}
                    onClick={() => void exportShowEntries(activeShow)}>
                    <Download aria-hidden="true" className="w-4 h-4" /> {exporting ? 'Exporting…' : 'Export Show Entries CSV'}
                  </button>
                  {unconfirmedEntries && <p id="entry-export-save-hint" className="basis-full text-xs text-stone-600">
                    Save this show’s entry changes before exporting the CSV.
                  </p>}
                  </div>
                ) : null;
              })()}
            </div>

            {entryExportResult?.showId === selectedEntryShowId && <p role={entryExportResult.error ? 'alert' : 'status'} className="text-sm text-stone-700">{entryExportResult.text}</p>}
            {entryListState === 'loading' && <p role="status" className="text-sm text-stone-600">Loading show entries…</p>}
            {entryListState === 'error' && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm">
                <p role="alert" className="text-red-800">Could not load show entries.{myEntries.length > 0 ? ' Showing the last successfully loaded entries.' : ''}</p>
                <button type="button" className="workspace-button mt-2" onClick={() => void loadMyEntries()}>Retry show entries</button>
              </div>
            )}
            {entryListState === 'ready' && myEntries.length === 0 && (
              <p className="text-sm text-stone-600">No show entries yet.</p>
            )}
            {upcomingShows.length === 0 ? (
              <div className="p-8 text-center text-sm text-stone-500 bg-stone-50 rounded-xl">
                No upcoming shows posted yet. Post a show or RSVP to an upcoming show first.
              </div>
            ) : (
              <div className="grid lg:grid-cols-12 gap-5">
                {/* Left: Show Selector */}
                <div className="min-w-0 lg:col-span-4 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    Select Show
                  </div>
                  <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                    {upcomingShows.map((sh) => {
                      const count = myEntries.filter((e) => e.showId === sh.id).length;
                      const active = sh.id === selectedEntryShowId;
                      return (
                        <button
                          key={sh.id}
                          type="button"
                          onClick={() => setSelectedEntryShowId(sh.id)}
                          className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                            active
                              ? 'border-[#1B4332] bg-[#EDF6F0]/60 ring-2 ring-[#1B4332]/15'
                              : 'border-stone-200 hover:border-stone-400 bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 [overflow-wrap:anywhere] font-bold text-xs text-[#1C241E] leading-snug">{sh.title}</div>
                            <span className="px-2 py-0.5 rounded-full bg-[#1B4332] text-white text-[10px] font-bold shrink-0">
                              {entryListState === 'ready' ? count : '—'}
                            </span>
                          </div>
                          <div className="[overflow-wrap:anywhere] text-[11px] text-stone-500 mt-1">
                            {sh.startDate} • {sh.city}
                            {sh.distanceMiles !== null ? ` (${sh.distanceMiles} mi)` : ''}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right: Selected Show's Animals + Picker */}
                <div className="min-w-0 lg:col-span-8 space-y-4">
                  {(() => {
                    const activeShow = upcomingShows.find((s) => s.id === selectedEntryShowId);
                    if (!activeShow) return null;
                    const showEntries = myEntries.filter((e) => e.showId === activeShow.id);
                    const enteredIds = new Set(showEntries.map((e) => e.rabbitId));
                    const activeHerd = rabbits.filter((r) => {
                      if (r.status === 'deceased' || r.status === 'butchered' || r.status === 'sold') return false;
                      if (!entrySearch.trim()) return true;
                      const q = entrySearch.trim().toLowerCase();
                      return (
                        r.name.toLowerCase().includes(q) ||
                        r.tattoo.toLowerCase().includes(q) ||
                        r.breed.toLowerCase().includes(q) ||
                        r.variety.toLowerCase().includes(q)
                      );
                    });

                    return (
                      <>
                        {/* Current Show Entry List */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="min-w-0 [overflow-wrap:anywhere] text-xs font-bold text-[#1C241E]">
                              Entered for {activeShow.title}{entryListState === 'ready' ? ` (${showEntries.length})` : ''}
                            </div>
                          </div>
                          {showEntries.length === 0 ? (entryListState === 'ready' ? (
                            <div className="p-4 rounded-xl bg-stone-50 border border-dashed border-stone-200 text-xs text-stone-500">
                              No rabbits or guinea pigs selected for this show yet. Check animals from your herd below to add them.
                            </div>
                          ) : null) : (
                            <div className="space-y-2">
                              {showEntries.map((entry) => {
                                const draft = entryDrafts[entry.id];
                                const rowState = entryWrites[entry.id]?.kind;
                                const changed = hasEntryChanges(entry, draft);
                                return (
                                <div
                                  key={entry.id}
                                  className="p-3 rounded-xl border border-[#DCE8E0] bg-[#FAFDFB] min-w-0 flex flex-col gap-2.5"
                                >
                                  <div className="min-w-0 [overflow-wrap:anywhere]">
                                    <div className="font-bold text-xs text-[#1C241E]">
                                      {entry.species === 'cavy' ? '🐹 ' : '🐇 '}
                                      {entry.prefix ? `${entry.prefix} ` : ''}{entry.rabbitName}
                                      {entry.tattoo && (
                                        <span className="ml-1.5 font-mono text-[11px] text-stone-500">
                                          ({entry.tattoo})
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-stone-600">
                                      {entry.breed || '—'} • {entry.variety || '—'} • {formatSexLabel(entry.sex, entry.species)} • {formatWeight(entry.weightGrams, settings?.weightUnit)}
                                    </div>
                                  </div>
                                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                    <select
                                      aria-label={`Class for ${entry.rabbitName}`}
                                      value={draft?.entryClass ?? entry.entryClass}
                                      onChange={(e) => changeEntryDraft(entry, { entryClass: e.target.value })}
                                      className="min-w-0 max-w-full px-2 py-1 rounded-lg border border-stone-300 text-[11px] bg-white"
                                    >
                                      <option value="">Class...</option>
                                      <option value="Senior Buck">Senior Buck</option>
                                      <option value="Senior Doe">Senior Doe</option>
                                      <option value="Intermediate Buck">Intermediate Buck</option>
                                      <option value="Intermediate Doe">Intermediate Doe</option>
                                      <option value="Junior Buck">Junior Buck</option>
                                      <option value="Junior Doe">Junior Doe</option>
                                      <option value="Senior Boar">Senior Boar</option>
                                      <option value="Senior Sow">Senior Sow</option>
                                      <option value="Junior Boar">Junior Boar</option>
                                      <option value="Junior Sow">Junior Sow</option>
                                    </select>
                                    <input
                                      placeholder="Note (e.g. Open + Youth)"
                                      aria-label={`Notes for ${entry.rabbitName}`}
                                      value={draft?.notes ?? entry.notes}
                                      maxLength={300}
                                      onChange={(e) => changeEntryDraft(entry, { notes: e.target.value })}
                                      className="w-36 min-w-0 max-w-full px-2 py-1 rounded-lg border border-stone-300 text-[11px] bg-white"
                                    />
                                    <button type="button" className="workspace-button"
                                      disabled={!changed || rowState === 'saving' || entryListState !== 'ready'}
                                      onClick={() => void saveShowEntry(entry)}>
                                      {rowState === 'error' ? 'Retry entry save' : 'Save entry'}
                                    </button>
                                    {rowState === 'saving' && <span role="status" className="text-xs">Saving entry…</span>}
                                    {rowState === 'saved' && !changed && <span role="status" className="text-xs">Entry saved.</span>}
                                    {rowState === 'error' && <span role="alert" className="text-xs text-red-800">Could not save this entry. Your edits are still here.</span>}
                                    <button
                                      type="button"
                                      disabled={entryListState !== 'ready' || rowState === 'saving'}
                                      onClick={() => toggleRabbitForShow(activeShow.id, entry.rabbitId)}
                                      className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                      title="Remove from show list"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Add from Herd Picker */}
                        <div className="pt-3 border-t border-stone-100 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-stone-700">
                              Pick Rabbits / Guinea Pigs from Your Herd
                            </span>
                            <input
                              value={entrySearch}
                              onChange={(e) => setEntrySearch(e.target.value)}
                              placeholder="Filter herd by name, tattoo, breed..."
                              className="w-full sm:w-56 px-2.5 py-1 rounded-lg border border-stone-300 text-xs"
                            />
                          </div>
                          <div className="grid sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                            {activeHerd.map((r) => {
                              const checked = enteredIds.has(r.id);
                              return (
                                <label
                                  key={r.id}
                                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                                    checked
                                      ? 'border-[#1B4332] bg-[#EDF6F0]/60'
                                      : 'border-stone-200 hover:border-stone-400 bg-white'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={entryListState !== 'ready'}
                                    onChange={() => toggleRabbitForShow(activeShow.id, r.id)}
                                    className="accent-[#1B4332]"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-bold text-[#1C241E] truncate">
                                      {r.species === 'cavy' ? '🐹 ' : ''}{r.prefix ? `${r.prefix} ` : ''}{r.name}
                                      {r.tattoo ? ` (${r.tattoo})` : ''}
                                    </div>
                                    <div className="text-[10.5px] text-stone-500 truncate">
                                      {r.breed} • {r.variety || '—'} • {formatSexLabel(r.sex, r.species)}
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MY SHOW RESULTS & ARBA GRAND CHAMPION LEGS */}
      {tab === 'results' && (
        <div className="@container/show-results space-y-6">
          {/* Grand Champion Leg Tracker */}
          {data.gcTracker.length > 0 && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.gcTracker.map((g) => (
                <Link
                  key={g.rabbitId}
                  to={`/rabbits/${g.rabbitId}`}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E5E2D8] bg-white p-4 hover:border-[#1B4332]"
                >
                  <div className="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]">
                    <div className="font-bold text-sm text-[#1C241E]">{g.rabbitName}</div>
                    <div className="text-xs text-stone-500 mt-0.5">
                      {g.legs} Leg{g.legs > 1 ? 's' : ''} • {g.seniorLegs} Senior • {g.uniqueJudges} Judge{g.uniqueJudges > 1 ? 's' : ''}
                    </div>
                  </div>
                  {g.gcEligible ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                      <CheckCircle2 className="w-3.5 h-3.5" /> GC Eligible
                    </span>
                  ) : (
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-stone-100 text-stone-700">
                      {g.legs}/3 Legs
                    </span>
                  )}
                </Link>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 @[53rem]/show-results:grid-cols-[minmax(24rem,1fr)_minmax(0,2fr)]">
            <form onSubmit={handleSubmitResult} aria-label="Show result" aria-busy={resultSaving} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3 h-fit min-w-0">
              {resultNotice && <p role={resultNotice.error ? 'alert' : 'status'} className="text-sm">{resultNotice.message}</p>}
              <fieldset disabled={resultSaving} className="min-w-0 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
                  <Award className="w-4 h-4 text-[#1B4332]" /> {editingId ? 'Edit Show Result' : 'Log Show Result'}
                </div>
                {editingId && (
                  <button type="button" onClick={resetForm} className="text-xs font-semibold text-stone-500 hover:underline cursor-pointer">
                    Cancel
                  </button>
                )}
              </div>
              <label className="block min-w-0 space-y-1 text-xs font-semibold text-stone-600">
                <span>Rabbit or guinea pig</span>
                <select
                  required
                  value={form.rabbitId}
                  onChange={(e) => setForm({ ...form, rabbitId: e.target.value })}
                  className="w-full min-w-0 max-w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C241E]"
                >
                  {rabbits.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} {r.tattoo ? `(${r.tattoo})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block min-w-0 space-y-1 text-xs font-semibold text-stone-600">
                <span>Show name</span>
                <input
                  required
                  placeholder="Show Name (e.g. ARBA Convention Open)"
                  value={form.showName}
                  onChange={(e) => setForm({ ...form, showName: e.target.value })}
                  className="w-full min-w-0 rounded-xl border border-stone-300 px-3 py-2 text-sm text-[#1C241E]"
                />
              </label>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-2">
                <label className="block min-w-0 space-y-1 text-xs font-semibold text-stone-600">
                  <span>Show date</span>
                  <input
                    type="date"
                    required
                    value={form.showDate}
                    onChange={(e) => setForm({ ...form, showDate: e.target.value })}
                    className="w-full min-w-0 max-w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-[#1C241E]"
                  />
                </label>
                <label className="block min-w-0 space-y-1 text-xs font-semibold text-stone-600">
                  <span>Judge</span>
                  <input
                    placeholder="Judge Name"
                    value={form.judge}
                    onChange={(e) => setForm({ ...form, judge: e.target.value })}
                    className="w-full min-w-0 rounded-xl border border-stone-300 px-3 py-2 text-sm text-[#1C241E]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] items-start gap-2">
                <label className="block min-w-0 space-y-1 text-xs font-semibold text-stone-600">
                  <span>Rabbit class</span>
                  <select
                    value={form.rabbitClass}
                    onChange={(e) => setForm({ ...form, rabbitClass: e.target.value })}
                    className="w-full min-w-0 max-w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C241E]"
                  >
                    <option>Senior Buck</option>
                    <option>Senior Doe</option>
                    <option>6/8 Buck</option>
                    <option>6/8 Doe</option>
                    <option>Junior Buck</option>
                    <option>Junior Doe</option>
                  </select>
                </label>
                <label className="@container block min-w-0 space-y-1 text-xs font-semibold text-stone-600">
                  <span>Placement</span>
                  <select
                    value={form.placement}
                    onChange={(e) => setForm({ ...form, placement: e.target.value })}
                    className="w-full min-w-0 max-w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C241E]"
                  >
                    {SHOW_PLACEMENTS.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                  <span aria-hidden="true" data-selected-placement className="block [overflow-wrap:anywhere] @[18rem]:hidden">
                    {form.placement}
                  </span>
                </label>
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
                <label className="block min-w-0 space-y-1 text-xs font-semibold text-stone-600">
                  <span>Rabbits in Class</span>
                  <input
                    type="number"
                    min="1"
                    value={form.rabbitsInClass}
                    onChange={(e) => setForm({ ...form, rabbitsInClass: Number(e.target.value) })}
                    className="w-full min-w-0 rounded-xl border border-stone-300 px-3 py-1.5 text-sm text-[#1C241E]"
                  />
                </label>
                <label className="block min-w-0 space-y-1 text-xs font-semibold text-stone-600">
                  <span>Exhibitors</span>
                  <input
                    type="number"
                    min="1"
                    value={form.exhibitorsInClass}
                    onChange={(e) => setForm({ ...form, exhibitorsInClass: Number(e.target.value) })}
                    className="w-full min-w-0 rounded-xl border border-stone-300 px-3 py-1.5 text-sm text-[#1C241E]"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 p-2.5 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.wonLeg}
                  onChange={(e) => setForm({ ...form, wonLeg: e.target.checked })}
                  className="accent-amber-600"
                />
                ARBA Leg Won (≥5 rabbits &amp; ≥3 exhibitors)
              </label>
              <textarea
                rows={2}
                placeholder="Judge remarks / coop card notes..."
                value={form.remarks}
                onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#1B4332] text-white text-sm font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> {resultSaving ? 'Saving result…' : editingId ? 'Update Show Entry' : 'Save Show Entry'}
              </button>
              </fieldset>
            </form>

            <div className="min-w-0 bg-white rounded-2xl border border-[#E5E2D8] divide-y divide-stone-100">
              {data.records.length === 0 ? (
                <div className="p-10 text-center text-stone-500 text-sm">No show records logged yet.</div>
              ) : (
                data.records.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                    <div className="min-w-0 flex-1 basis-32 space-y-1 [overflow-wrap:anywhere]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-[#1C241E]">{s.showName}</span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                          {s.placement}
                        </span>
                        {s.wonLeg && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            ARBA LEG
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-stone-600">
                        <Link to={`/rabbits/${s.rabbitId}`} className="font-semibold text-[#1B4332] hover:underline">
                          {s.rabbitName}
                        </Link>{' '}
                        • {s.showDate} • {s.rabbitClass} • {s.rabbitsInClass} shown ({s.exhibitorsInClass} exhibitors) • Judge: {s.judge || '—'}
                      </div>
                      {s.remarks && <p className="text-xs text-stone-500 italic">&ldquo;{s.remarks}&rdquo;</p>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button disabled={resultSaving} onClick={() => startEdit(s)} className="text-stone-400 hover:text-[#1B4332] cursor-pointer" title="Edit show entry">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleDeleteResult(s.id)} className="text-stone-300 hover:text-red-500 cursor-pointer" title="Delete show entry">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: POST / EDIT UPCOMING SHOW */}
      {showPostModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-bold text-lg text-[#1C241E]">
                  {editingUpcomingId ? 'Edit Upcoming Show' : 'Post Upcoming Rabbit Show'}
                </h2>
                <p className="text-xs text-stone-500">
                  Share an upcoming ARBA, specialty, or county fair show so nearby breeders can discover it by distance and RSVP.
                </p>
              </div>
              <button
                onClick={() => { setShowPostModal(false); setEditingUpcomingId(null); }}
                className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {postError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold space-y-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" /> {postError}
                </div>
                {duplicateCandidate && (
                  <div className="p-2.5 rounded-lg bg-white border border-amber-200 text-stone-800 space-y-2">
                    <div className="font-bold text-xs text-[#1C241E]">
                      Existing Show: {duplicateCandidate.title} ({duplicateCandidate.startDate} • {duplicateCandidate.city})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await handleRsvp(duplicateCandidate.id, 'going');
                          setShowPostModal(false);
                          setDuplicateCandidate(null);
                          loadUpcoming();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#1B4332] text-white text-[11px] font-bold cursor-pointer"
                      >
                        RSVP Going to Existing Show
                      </button>
                      <button
                        type="button"
                        onClick={() => submitUpcomingShow(true)}
                        className="px-3 py-1.5 rounded-lg border border-stone-300 bg-stone-50 text-stone-700 text-[11px] font-semibold cursor-pointer"
                      >
                        Post Anyway (Different Show)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSaveUpcomingShow} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">Show Title *</label>
                <input
                  required
                  placeholder="e.g. Front Range Spring Double Open & 4-H"
                  value={postForm.title}
                  onChange={(e) => setPostForm({ ...postForm, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-semibold"
                />
              </div>

              {/* Multi-Select Show Types (can select ARBA + 4-H + Specialty at once!) */}
              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1.5">
                  Show Type(s) — select all that apply (e.g. ARBA + 4-H)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(SHOW_TYPE_META) as UpcomingShowType[]).map((k) => {
                    const selected = postForm.showTypes.includes(k);
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => toggleShowType(k)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          selected
                            ? 'bg-[#1B4332] text-white border-[#1B4332]'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                        }`}
                      >
                        {selected ? '✓ ' : ''}{SHOW_TYPE_META[k].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                placeholder="Hosting Club / Association (e.g. Colorado Rabbit Breeders Association)"
                value={postForm.clubName}
                onChange={(e) => setPostForm({ ...postForm, clubName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />

              {/* Start Date & Start Time + End Date & End Time */}
              <div className="grid sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-stone-50 border border-stone-200">
                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">Start Date *</label>
                    <input
                      type="date"
                      required
                      value={postForm.startDate}
                      onChange={(e) => setPostForm({ ...postForm, startDate: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1 flex items-center gap-1">
                      <Clock className="w-3 h-3 text-[#1B4332]" /> Start Time
                    </label>
                    <input
                      type="time"
                      value={postForm.startTime}
                      onChange={(e) => setPostForm({ ...postForm, startTime: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs"
                    />
                    <p className="text-[10.5px] text-stone-500 mt-0.5">
                      Start time of first show (judging / check-in start)
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">End Date (optional)</label>
                    <input
                      type="date"
                      min={postForm.startDate}
                      value={postForm.endDate}
                      onChange={(e) => setPostForm({ ...postForm, endDate: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1 flex items-center gap-1">
                      <Clock className="w-3 h-3 text-stone-500" /> End Time (optional)
                    </label>
                    <input
                      type="time"
                      value={postForm.endTime}
                      onChange={(e) => setPostForm({ ...postForm, endTime: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Optional Show Flyer / Picture */}
              <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-stone-50 border border-stone-200">
                {showPhotoPreview ? (
                  <img
                    src={showPhotoPreview}
                    alt="Show flyer preview"
                    className="w-20 h-16 rounded-lg object-cover border border-stone-300 shrink-0"
                  />
                ) : (
                  <div className="w-20 h-16 rounded-lg bg-white border border-dashed border-stone-300 flex items-center justify-center text-stone-400 shrink-0">
                    <Camera className="w-5 h-5" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-stone-700">Show Flyer or Picture (optional)</div>
                  <p className="text-[11px] text-stone-500">Upload a show flyer, banner, or fairgrounds photo.</p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-100 text-xs font-bold text-stone-700 cursor-pointer">
                  <Camera className="w-3.5 h-3.5" /> {showPhotoPreview ? 'Change Photo' : 'Add Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setShowPhotoFile(f);
                      setShowPhotoPreview(URL.createObjectURL(f));
                    }}
                  />
                </label>
              </div>

              {/* Verified Town & Fairgrounds / Venue Search */}
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Verified Town / City * (enables distance search)
                  </label>
                  <VerifiedPlaceInput
                    kind="city"
                    required
                    value={postForm.city}
                    verified={postForm.cityVerified}
                    placeholder="Type town & click to verify..."
                    onChange={(res) =>
                      setPostForm((f) => ({
                        ...f,
                        city: res.value,
                        cityVerified: res.verified,
                        cityLat: res.lat ?? null,
                        cityLon: res.lon ?? null,
                        ...(f.city !== res.value
                          ? { address: '', addressVerified: false, lat: null, lon: null }
                          : {}),
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Venue / Fairgrounds Name (optional)
                  </label>
                  <input
                    value={postForm.venueName}
                    onChange={(e) => setPostForm({ ...postForm, venueName: e.target.value })}
                    placeholder="e.g. Boulder County Fairgrounds"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Verified Fairgrounds / Street Address (click match)
                </label>
                <VerifiedPlaceInput
                  kind="address"
                  allowManual
                  near={postForm.city}
                  nearLat={postForm.cityLat}
                  nearLon={postForm.cityLon}
                  value={postForm.address}
                  verified={postForm.addressVerified}
                  placeholder="Search fairgrounds, expo center, or type street address..."
                  onChange={(res) =>
                    setPostForm((f) => ({
                      ...f,
                      address: res.value,
                      addressVerified: res.verified,
                      lat: res.lat ?? f.lat,
                      lon: res.lon ?? f.lon,
                    }))
                  }
                />
              </div>

              {/* Sanctioned Breeds */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-stone-700">
                  Sanctioned Breeds (leave empty for All-Breed)
                </label>
                <div className="flex gap-2">
                  <select
                    value={breedPickerVal}
                    onChange={(e) => addSanctionedBreed(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-stone-300 text-xs bg-white"
                  >
                    <option value="">+ Add sanctioned breed...</option>
                    {ARBA_BREEDS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                {postForm.sanctionedBreeds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {postForm.sanctionedBreeds.map((b) => (
                      <span
                        key={b}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332] text-xs font-semibold"
                      >
                        {b}
                        <button
                          type="button"
                          onClick={() =>
                            setPostForm((f) => ({
                              ...f,
                              sanctionedBreeds: f.sanctionedBreeds.filter((x) => x !== b),
                            }))
                          }
                          className="hover:text-red-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Entry Deadline</label>
                  <input
                    type="date"
                    value={postForm.entryDeadline}
                    onChange={(e) => setPostForm({ ...postForm, entryDeadline: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Entry Fee</label>
                  <input
                    value={postForm.entryFeeText}
                    onChange={(e) => setPostForm({ ...postForm, entryFeeText: e.target.value })}
                    placeholder="e.g. $5/rabbit open"
                    className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Catalog / Entry Link</label>
                  <input
                    value={postForm.catalogUrl}
                    onChange={(e) => setPostForm({ ...postForm, catalogUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  placeholder="Show Secretary Name (optional)"
                  value={postForm.secretaryName}
                  onChange={(e) => setPostForm({ ...postForm, secretaryName: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-xs"
                />
                <input
                  type="email"
                  placeholder="Show Secretary Email (optional)"
                  value={postForm.secretaryEmail}
                  onChange={(e) => setPostForm({ ...postForm, secretaryEmail: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-xs"
                />
              </div>

              <textarea
                rows={2}
                placeholder="Judges list, check-in time, showroom notes, youth specials..."
                value={postForm.notes}
                onChange={(e) => setPostForm({ ...postForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />

              <fieldset className="space-y-2 rounded-xl border border-stone-200 p-3">
                <legend className="px-1 text-xs font-bold text-stone-700">Show visibility and status</legend>
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={postForm.publiclyListed}
                    onChange={(event) => {
                      const publiclyListed = event.currentTarget.checked;
                      setPostForm((form) => ({ ...form, publiclyListed }));
                    }} />
                  Enable a public share link
                </label>
                <p className="text-xs text-stone-600">
                  Anyone with the link can see the title, club, schedule, venue address, deadline and cancellation status. Notes, contact details, entries and RSVPs aren’t shared on that page.
                </p>
                {editingUpcomingId && (
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" checked={postForm.cancelled}
                      onChange={(event) => {
                        const cancelled = event.currentTarget.checked;
                        setPostForm((form) => ({ ...form, cancelled }));
                      }} />
                    Mark show cancelled (closes new RSVPs)
                  </label>
                )}
              </fieldset>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPostModal(false)}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
                >
                  {editingUpcomingId ? 'Save Changes' : postForm.publiclyListed ? 'Publish Public Show' : 'Post to Community'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

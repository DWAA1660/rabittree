import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Award,
  Calendar,
  CheckCircle2,
  Compass,
  ExternalLink,
  Mail,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  ARBA_BREEDS,
  SHOW_PLACEMENTS,
  type Rabbit,
  type ShowRecord,
  type UpcomingShow,
  type UpcomingShowType,
} from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { VerifiedPlaceInput } from '../components/VerifiedPlaceInput';
import { FlightDateRangePicker } from '../components/FlightDateRangePicker';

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

export function ShowsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'upcoming' | 'results'>('upcoming');

  // Past results & GC tracker state
  const [data, setData] = useState<ShowsResponse>({ records: [], gcTracker: [] });
  const [rabbits, setRabbits] = useState<Rabbit[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    rabbitId: '',
    showName: '',
    showDate: new Date().toISOString().slice(0, 10),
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
  const [breedPickerVal, setBreedPickerVal] = useState('');
  const [postForm, setPostForm] = useState({
    title: '',
    clubName: '',
    showType: 'arba_all_breed' as UpcomingShowType,
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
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
      qs.set('sort', 'date');
    }
    const list = await apiFetch<UpcomingShow[]>(`/shows/upcoming?${qs.toString()}`);
    setUpcomingShows(list);
  }

  useEffect(() => {
    loadResults();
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
    const today = new Date().toISOString().slice(0, 10);
    setEditingUpcomingId(null);
    setPostError('');
    setPostForm({
      title: '',
      clubName: '',
      showType: 'arba_all_breed',
      startDate: today,
      endDate: '',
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
    setPostForm({
      title: sh.title,
      clubName: sh.clubName,
      showType: sh.showType,
      startDate: sh.startDate,
      endDate: sh.endDate || '',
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

  async function handleSaveUpcomingShow(e: React.FormEvent) {
    e.preventDefault();
    setPostError('');

    if (!postForm.cityVerified || !postForm.city.trim()) {
      setPostError('Please search and click a verified Town / City so breeders can filter by distance.');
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
      clubName: postForm.clubName.trim(),
      showType: postForm.showType,
      startDate: postForm.startDate,
      endDate: postForm.endDate || null,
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
    };

    try {
      if (editingUpcomingId) {
        await apiFetch(`/shows/upcoming/${editingUpcomingId}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await apiFetch('/shows/upcoming', { method: 'POST', body: JSON.stringify(payload) });
      }
      setShowPostModal(false);
      setEditingUpcomingId(null);
      loadUpcoming();
    } catch (err: any) {
      setPostError(err.message || 'Could not save upcoming show');
    }
  }

  async function handleDeleteUpcoming(id: string) {
    if (!confirm('Delete this upcoming show listing?')) return;
    await apiFetch(`/shows/upcoming/${id}`, { method: 'DELETE' });
    loadUpcoming();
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
    const payload = {
      ...form,
      rabbitsInClass: Number(form.rabbitsInClass),
      exhibitorsInClass: Number(form.exhibitorsInClass),
    };
    if (editingId) {
      await apiFetch(`/shows/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await apiFetch('/shows', { method: 'POST', body: JSON.stringify(payload) });
    }
    resetForm();
    loadResults();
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
          <h1 className="text-2xl font-bold text-[#1C241E]">Rabbit Shows &amp; GC Legs</h1>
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
      <div className="inline-flex bg-white rounded-xl border border-[#E5E2D8] p-1 w-full sm:w-auto">
        <button
          onClick={() => setTab('upcoming')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
            tab === 'upcoming' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" /> Upcoming Shows ({upcomingShows.length})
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
                      {/* Badges + Edit/Delete */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${meta.color}`}>
                            {meta.label}
                          </span>
                          {sh.distanceMiles !== null && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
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
                            <button
                              type="button"
                              onClick={() => handleDeleteUpcoming(sh.id)}
                              className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              title="Delete upcoming show"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Title & Club */}
                      <div>
                        <h3 className="font-bold text-base text-[#1C241E] leading-snug">{sh.title}</h3>
                        {sh.clubName && <div className="text-xs font-semibold text-[#1B4332]">{sh.clubName}</div>}
                      </div>

                      {/* Date & Venue */}
                      <div className="space-y-1 text-xs text-stone-700">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Calendar className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                          <span>
                            {sh.startDate}
                            {sh.endDate && sh.endDate !== sh.startDate ? ` – ${sh.endDate}` : ''}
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
                              href={`https://www.google.com/maps/search/?api=1&query=${mapsQuery}`}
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

                      <Link
                        to="/deliveries"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1B4332] hover:underline"
                      >
                        <Truck className="w-3.5 h-3.5" /> Plan Show Run →
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY SHOW RESULTS & ARBA GRAND CHAMPION LEGS */}
      {tab === 'results' && (
        <div className="space-y-6">
          {/* Grand Champion Leg Tracker */}
          {data.gcTracker.length > 0 && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.gcTracker.map((g) => (
                <Link
                  key={g.rabbitId}
                  to={`/rabbits/${g.rabbitId}`}
                  className="bg-white rounded-2xl border border-[#E5E2D8] hover:border-[#1B4332] p-4 flex items-center justify-between"
                >
                  <div>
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

          <div className="grid lg:grid-cols-3 gap-6">
            <form onSubmit={handleSubmitResult} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3 h-fit">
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
              <input
                required
                placeholder="Show Name (e.g. ARBA Convention Open)"
                value={form.showName}
                onChange={(e) => setForm({ ...form, showName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  required
                  value={form.showDate}
                  onChange={(e) => setForm({ ...form, showDate: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
                <input
                  placeholder="Judge Name"
                  value={form.judge}
                  onChange={(e) => setForm({ ...form, judge: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={form.rabbitClass}
                  onChange={(e) => setForm({ ...form, rabbitClass: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                >
                  <option>Senior Buck</option>
                  <option>Senior Doe</option>
                  <option>6/8 Buck</option>
                  <option>6/8 Doe</option>
                  <option>Junior Buck</option>
                  <option>Junior Doe</option>
                </select>
                <select
                  value={form.placement}
                  onChange={(e) => setForm({ ...form, placement: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                >
                  {SHOW_PLACEMENTS.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Rabbits in Class</label>
                  <input
                    type="number"
                    min="1"
                    value={form.rabbitsInClass}
                    onChange={(e) => setForm({ ...form, rabbitsInClass: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Exhibitors</label>
                  <input
                    type="number"
                    min="1"
                    value={form.exhibitorsInClass}
                    onChange={(e) => setForm({ ...form, exhibitorsInClass: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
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
                <Plus className="w-4 h-4" /> {editingId ? 'Update Show Entry' : 'Save Show Entry'}
              </button>
            </form>

            <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5E2D8] divide-y divide-stone-100">
              {data.records.length === 0 ? (
                <div className="p-10 text-center text-stone-500 text-sm">No show records logged yet.</div>
              ) : (
                data.records.map((s) => (
                  <div key={s.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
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
                      <button onClick={() => startEdit(s)} className="text-stone-400 hover:text-[#1B4332] cursor-pointer" title="Edit show entry">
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
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" /> {postError}
              </div>
            )}

            <form onSubmit={handleSaveUpcomingShow} className="space-y-3.5">
              <div className="grid sm:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="Show Title * (e.g. Front Range Spring Double Open)"
                  value={postForm.title}
                  onChange={(e) => setPostForm({ ...postForm, title: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-stone-300 text-sm font-semibold"
                />
                <select
                  value={postForm.showType}
                  onChange={(e) => setPostForm({ ...postForm, showType: e.target.value as UpcomingShowType })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                >
                  {(Object.keys(SHOW_TYPE_META) as UpcomingShowType[]).map((k) => (
                    <option key={k} value={k}>
                      {SHOW_TYPE_META[k].label}
                    </option>
                  ))}
                </select>
              </div>

              <input
                placeholder="Hosting Club / Association (e.g. Colorado Rabbit Breeders Association)"
                value={postForm.clubName}
                onChange={(e) => setPostForm({ ...postForm, clubName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />

              {/* Flight-Style Show Start & End Date Range Picker */}
              <FlightDateRangePicker
                departureDate={postForm.startDate}
                returnDate={postForm.endDate}
                onChange={({ departureDate, returnDate }) =>
                  setPostForm((f) => ({ ...f, startDate: departureDate, endDate: returnDate }))
                }
              />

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
                  near={postForm.city}
                  nearLat={postForm.cityLat}
                  nearLon={postForm.cityLon}
                  value={postForm.address}
                  verified={postForm.addressVerified}
                  placeholder="Search fairgrounds, expo center, or street address..."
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
                  {editingUpcomingId ? 'Save Changes' : 'Publish Upcoming Show'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

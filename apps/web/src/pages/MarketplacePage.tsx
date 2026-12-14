import { discardSellerListingDraft, readSellerListingDraft, writeSellerListingDraft, type SellerListingDraft } from '../lib/sellerListingDraft';
import { saveMarketplaceSearch } from '../lib/savedMarketplaceSearches';
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GitFork,
  Globe,
  MapPin,
  MessageSquare,
  Navigation,
  Pencil,
  Pin,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import {
  ALL_BREEDS,
  ARBA_BREEDS,
  ARBA_CAVY_BREEDS,
  formatCurrency,
  formatSexLabel,
  formatWeight,
  type MarketplaceListing,
  type Rabbit,
  type RabbitrySettings,
} from '@rabbittree/shared';
import { apiFetch, apiUrl, getToken } from '../lib/api';
import { readMarketplaceFilters, writeMarketplaceFilters, type MarketplaceFilters } from '../lib/marketplaceFilters';
import { publicUrl } from '../lib/publicUrl';
import { useAuth } from '../context/AuthContext';
import { VerifiedPlaceInput } from '../components/VerifiedPlaceInput';
import { AvailableRoutesModal } from '../components/AvailableRoutesModal';
import { RabbitRoutePinsEditor } from '../components/RabbitRoutePinsEditor';
import { MarketplaceMessageModal, type MarketplaceMessageTarget } from '../components/MarketplaceMessageModal';
import { MarketplaceListingActions, type ListingActionResult } from '../components/MarketplaceListingActions';

type ComparableListing = MarketplaceListing & { closestComparisonMiles?: number | null };

interface MarketplaceResponse {
  listings: ComparableListing[];
  breeds: Array<{ breed: string; count: number }>;
}

type SellerPhoto = { id: string; photoUrl: string };
type SellerPhotoWork = { id: string; name: string; file?: File; state: 'waiting' | 'uploading' | 'failed' };
type BuyerMatch = { city: string; maxMiles: number };
type HerdCache = { userId: string; version: number; rabbits: Rabbit[]; failed: boolean };

const ROUTE_MILE_PRESETS = [
  { label: '0 mi (Local)', miles: 0 },
  { label: '25 mi', miles: 25 },
  { label: '50 mi', miles: 50 },
  { label: '100 mi', miles: 100 },
  { label: '150 mi', miles: 150 },
];

export function MarketplacePage({ standalone = false }: { standalone?: boolean }) {
  const { user, settings, setSettings } = useAuth();
  const userId = user?.id;
  const location = useLocation();
  const navigationType = useNavigationType();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readMarketplaceFilters(searchParams);
  const { breed: selectedBreed, species: speciesFilter, sex, hasRoutes: onlyWithRoutes } = filters;
  const [q, setQ] = useState(filters.q);
  const [maxPrice, setMaxPrice] = useState(filters.maxPrice);
  const [onlyMine, setOnlyMine] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [closestFirst, setClosestFirst] = useState(false);
  const [savedSearch, setSavedSearch] = useState<{ query: string; ok: boolean } | null>(null);
  const [shareMode, setShareMode] = useState<'hidden' | 'copied' | 'manual'>('hidden');
  const filterQuery = writeMarketplaceFilters(filters).toString();
  const shareUrl = publicUrl(filterQuery ? `/marketplace?${filterQuery}` : '/marketplace');

  useEffect(() => { setQ(filters.q); }, [filters.q]);
  useEffect(() => { setMaxPrice(filters.maxPrice); }, [filters.maxPrice]);
  useEffect(() => { setShareMode('hidden'); }, [filterQuery]);

  function updateFilters(changes: Partial<MarketplaceFilters>) {
    const next = writeMarketplaceFilters({ ...filters, ...changes });
    if (next.toString() !== searchParams.toString()) setSearchParams(next);
  }

  async function copySearch() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareMode('copied');
    } catch {
      setShareMode('manual');
    }
  }
  const [data, setData] = useState<MarketplaceResponse>({ listings: [], breeds: [] });
  const [resultBuyerMatch, setResultBuyerMatch] = useState<BuyerMatch | null>(null);
  const [herdCache, setHerdCache] = useState<HerdCache | null>(null);
  const [herdRequestedFor, setHerdRequestedFor] = useState<string>();
  const [searchStatus, setSearchStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [searchVersion, setSearchVersion] = useState(0);
  const [settledQuery, setSettledQuery] = useState<string>();
  const [herdVersion, setHerdVersion] = useState(0);

  // Two-sided buyer location filter (optional — all for-sale listings from everyone are shown by default)
  const [buyerCity, setBuyerCity] = useState('');
  const [buyerCityVerified, setBuyerCityVerified] = useState(false);
  const [buyerLat, setBuyerLat] = useState<number | null>(null);
  const [buyerLon, setBuyerLon] = useState<number | null>(null);
  const [buyerMaxMiles, setBuyerMaxMiles] = useState(50);

  const hasActiveBuyerFilter = buyerCityVerified && Boolean(buyerCity.trim()) &&
    Number.isFinite(buyerLat) && Number.isFinite(buyerLon);
  const sort = closestFirst && hasActiveBuyerFilter ? 'closest' : filters.sort;
  const matchingBuyerCity = hasActiveBuyerFilter ? buyerCity.trim() : '';
  const matchingBuyerMaxMiles = hasActiveBuyerFilter ? buyerMaxMiles : null;

  // Available Routes Modal & Quick Listing Inquiry Modal
  const [routesModalListing, setRoutesModalListing] = useState<{ listing: MarketplaceListing; buyerMatch: BuyerMatch | null } | null>(null);
  const [messageModalTarget, setMessageModalTarget] = useState<MarketplaceMessageTarget | null>(null);
  const [inquiries, setInquiries] = useState<{ userId: string; sellersByRabbit: Map<string, string> } | null>(null);
  const [inquiryVersion, setInquiryVersion] = useState(0);
  useEffect(() => {
    const token = getToken();
    if (!userId || !token) return;
    const request = new AbortController();
    // Do not retain inquiry history in the shared/offline request cache.
    void fetch(apiUrl('/api/v1/community/messages/listing-inquiries'), {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: request.signal,
    }).then(async (response) => {
      if (!response.ok) return;
      const rows: Array<{ rabbitId: string; sellerUserId: string }> = await response.json();
      if (!Array.isArray(rows) || request.signal.aborted) return;
      setInquiries({ userId, sellersByRabbit: new Map(rows.map((row) => [row.rabbitId, row.sellerUserId])) });
    }).catch(() => { /* A failed lookup is not evidence of a sent message. */ });
    return () => request.abort();
  }, [userId, inquiryVersion]);

  useEffect(() => {
    if (!userId) return;
    const refresh = () => setInquiryVersion((version) => version + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [userId]);

  function hasSentInquiry(listing: MarketplaceListing) {
    return inquiries?.userId === userId && inquiries?.sellersByRabbit.get(listing.id) === listing.userId;
  }

  function markListingMessaged(rabbitId: string, sellerUserId: string) {
    if (!userId) return;
    setInquiries((previous) => ({
      userId,
      sellersByRabbit: new Map([
        ...(previous?.userId === userId ? previous.sellersByRabbit : []),
        [rabbitId, sellerUserId],
      ]),
    }));
    setInquiryVersion((version) => version + 1);
  }

  // Quick List / Edit Sale Listing Modal
  const [showListModal, setShowListModal] = useState(false);
  const editorDialogId = useId();
  const editorDialog = useRef<HTMLDialogElement>(null);
  const editorTrigger = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (!showListModal || !editorDialog.current) return;
    const dialog = editorDialog.current;
    const trigger = editorTrigger.current;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-listing-editor-close]')?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [showListModal]);

  const [listRabbitId, setListRabbitId] = useState('');
  const [listPriceDollars, setListPriceDollars] = useState('');
  const [listRouteMeetMiles, setListRouteMeetMiles] = useState('50');
  const [listSellerCity, setListSellerCity] = useState('');
  const [listSellerCityVerified, setListSellerCityVerified] = useState(false);
  const [listSellerLat, setListSellerLat] = useState<number | null>(null);
  const [listSellerLon, setListSellerLon] = useState<number | null>(null);
  const [listNotes, setListNotes] = useState('');
  const [listError, setListError] = useState('');
  const [listPhotos, setListPhotos] = useState<SellerPhoto[]>([]);
  const [photoWork, setPhotoWork] = useState<SellerPhotoWork[]>([]);
  const [photoPhase, setPhotoPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [photoReload, setPhotoReload] = useState(0);
  const [photoError, setPhotoError] = useState('');
  const [uploadingSalePhotos, setUploadingSalePhotos] = useState(false);
  const photoBusy = useRef(false);
  const [savingListing, setSavingListing] = useState(false);
  const listingBusy = useRef(false);
  const [draftOwner, setDraftOwner] = useState<string>();
  const [draftDirty, setDraftDirty] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [draftStorageError, setDraftStorageError] = useState(false);
  const listingScope = useRef('');
  listingScope.current = showListModal && userId && draftOwner === userId ? `${userId}:${listRabbitId}` : '';
  const [cardPhotoIdx, setCardPhotoIdx] = useState<Record<string, number>>({});
  const [listingUndo, setListingUndo] = useState<{ userId?: string; id: string; label: string; result: ListingActionResult } | null>(null);
  const [listingUndoStatus, setListingUndoStatus] = useState<{ userId: string | undefined; text: string } | null>(null);
  const [listingUndoError, setListingUndoError] = useState('');
  const [undoInProgress, setUndoInProgress] = useState(false);
  const undoBusy = useRef(false);

  useEffect(() => {
    if (showListModal && draftOwner !== userId) setShowListModal(false);
  }, [draftOwner, userId, showListModal]);

  useEffect(() => {
    if (!showListModal || !listRabbitId || userId !== draftOwner) return;
    const controller = new AbortController();
    setListPhotos([]);
    setPhotoError('');
    setPhotoPhase('loading');
    void apiFetch<SellerPhoto[]>(`/rabbits/${listRabbitId}/photos`, { signal: controller.signal, offlineCache: false })
      .then((next) => {
        if (!controller.signal.aborted) { setListPhotos(next); setPhotoPhase('ready'); }
      })
      .catch(() => {
        if (!controller.signal.aborted) setPhotoPhase('error');
      });
    return () => controller.abort();
  }, [showListModal, listRabbitId, draftOwner, userId, photoReload]);

  useEffect(() => {
    if (!showListModal || !userId || userId !== draftOwner || !draftDirty) return;
    setDraftStorageError(!writeSellerListingDraft(userId, {
      rabbitId: listRabbitId, priceDollars: listPriceDollars, routeMiles: listRouteMeetMiles,
      sellerCity: listSellerCity, sellerCityVerified: listSellerCityVerified,
      sellerLat: listSellerLat, sellerLon: listSellerLon, notes: listNotes,
      photoNames: photoWork.map(({ name }) => name),
    }));
  }, [showListModal, userId, draftOwner, draftDirty, listRabbitId, listPriceDollars, listRouteMeetMiles,
    listSellerCity, listSellerCityVerified, listSellerLat, listSellerLon, listNotes, photoWork]);

  async function uploadSelectedSalePhotos(items: SellerPhotoWork[]) {
    if (photoBusy.current || listingBusy.current || !listingScope.current || !items.length) return;
    const scope = listingScope.current;
    const id = listRabbitId;
    photoBusy.current = true;
    setUploadingSalePhotos(true);
    setPhotoError('');
    try {
      for (const item of items) {
        if (!item.file || listingScope.current !== scope) continue;
        setPhotoWork((previous) => previous.map((work) => work.id === item.id ? { ...work, state: 'uploading' } : work));
        try {
          const fd = new FormData();
          fd.append('photo', item.file);
          fd.append('tag', 'general');
          const photo = await apiFetch<SellerPhoto>(`/rabbits/${id}/photos`, { method: 'POST', body: fd });
          if (!photo?.id || !photo.photoUrl) throw new Error('Upload was not confirmed');
          if (listingScope.current !== scope) return;
          setListPhotos((previous) => [...previous.filter((entry) => entry.id !== photo.id), photo]);
          setPhotoWork((previous) => previous.filter((work) => work.id !== item.id));
          refreshListings();
        } catch {
          if (listingScope.current !== scope) return;
          setPhotoWork((previous) => previous.map((work) => work.id === item.id ? { ...work, state: 'failed' } : work));
        }
      }
    } finally {
      photoBusy.current = false;
      setUploadingSalePhotos(false);
    }
  }

  function handleUploadSalePhotos(files: FileList | null) {
    if (!files || !listRabbitId || photoBusy.current || listingBusy.current || photoPhase !== 'ready') return;
    const next = [...photoWork];
    const toUpload: SellerPhotoWork[] = [];
    let dropped = false;
    for (const file of Array.from(files)) {
      const existing = next.findIndex((item) => !item.file && item.name === file.name);
      const target = { id: existing >= 0 ? next[existing].id : crypto.randomUUID(), name: file.name, file, state: 'waiting' as const };
      if (existing >= 0) next[existing] = target;
      else if (listPhotos.length + next.length < 10) next.push(target);
      else { dropped = true; continue; }
      toUpload.push(target);
    }
    setDraftDirty(true);
    setPhotoWork(next);
    void uploadSelectedSalePhotos(toUpload);
    if (dropped) setPhotoError('Only ten photos can be uploaded or pending. Remove a pending selection to add more.');
  }

  async function handleDeleteSalePhoto(photoId: string) {
    if (!listRabbitId || photoBusy.current || listingBusy.current) return;
    const scope = listingScope.current;
    photoBusy.current = true;
    setUploadingSalePhotos(true);
    setPhotoError('');
    try {
      await apiFetch(`/rabbits/${listRabbitId}/photos/${photoId}`, { method: 'DELETE' });
      if (listingScope.current === scope) setListPhotos((prev) => prev.filter((p) => p.id !== photoId));
      refreshListings();
    } catch {
      if (listingScope.current === scope) setPhotoError('Could not remove that uploaded photo.');
    } finally {
      photoBusy.current = false;
      setUploadingSalePhotos(false);
    }
  }

  const params = new URLSearchParams();
  if (selectedBreed !== 'all') params.set('breed', selectedBreed);
  if (speciesFilter !== 'all') params.set('species', speciesFilter);
  if (sex !== 'all') params.set('sex', sex);
  if (Number(filters.maxPrice) > 0) params.set('maxPriceCents', String(Math.round(Number(filters.maxPrice) * 100)));
  if (onlyWithRoutes) params.set('hasRoutes', 'true');
  if (sort !== 'newest') params.set('sort', sort);
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (hasActiveBuyerFilter) {
    params.set('buyerCity', buyerCity.trim());
    if (buyerLat !== null && buyerLon !== null) {
      params.set('buyerLat', String(buyerLat));
      params.set('buyerLon', String(buyerLon));
    }
    params.set('buyerMaxMiles', String(buyerMaxMiles));
  }
  const marketplaceQuery = params.toString();

  useEffect(() => {
    const request = new AbortController();
    setSearchStatus('loading');
    void apiFetch<MarketplaceResponse>(`/public/marketplace?${marketplaceQuery}`, { signal: request.signal })
      .then((result) => {
        if (request.signal.aborted) return;
        if (!Array.isArray(result?.listings) || !Array.isArray(result?.breeds)) {
          setSearchStatus('error');
          return;
        }
        setData(result);
        setResultBuyerMatch(matchingBuyerMaxMiles !== null
          ? { city: matchingBuyerCity, maxMiles: matchingBuyerMaxMiles }
          : null);
        setSettledQuery(marketplaceQuery);
        setSearchStatus('ready');
      })
      .catch(() => {
        if (!request.signal.aborted) setSearchStatus('error');
      });
    return () => request.abort();
  }, [marketplaceQuery, searchVersion, matchingBuyerCity, matchingBuyerMaxMiles]);

  const scrollKey = `rabbittree_market_scroll:${location.key}:${filterQuery}`;
  const scrollEntry = useRef<{ key: string; restored: boolean } | null>(null);
  useEffect(() => {
    if (scrollEntry.current?.key !== scrollKey) scrollEntry.current = { key: scrollKey, restored: false };
    const saveScroll = () => {
      if (!scrollEntry.current?.restored || scrollEntry.current.key !== scrollKey) return;
      try { sessionStorage.setItem(scrollKey, String(window.scrollY)); } catch {}
    };
    window.addEventListener('scroll', saveScroll, { passive: true });
    return () => window.removeEventListener('scroll', saveScroll);
  }, [scrollKey]);

  useEffect(() => {
    const entry = scrollEntry.current;
    if (!entry || entry.key !== scrollKey || entry.restored) return;
    if (searchStatus !== 'ready' || settledQuery !== marketplaceQuery) return;
    const frame = window.requestAnimationFrame(() => {
      entry.restored = true;
      if (navigationType !== 'POP') return;
      try {
        const offset = sessionStorage.getItem(scrollKey);
        if (offset !== null) window.scrollTo(0, Number(offset));
      } catch {}
    });
    return () => window.cancelAnimationFrame(frame);
  }, [scrollKey, navigationType, searchStatus, settledQuery, marketplaceQuery]);

  const currentHerd = userId && herdCache?.userId === userId && herdCache.version === herdVersion
    ? herdCache
    : null;
  const myRabbits = currentHerd?.rabbits ?? [];
  useEffect(() => {
    if (!userId || userId !== herdRequestedFor) return;
    const request = new AbortController();
    void apiFetch<Rabbit[]>('/rabbits', { signal: request.signal })
      .then((mine) => {
        if (request.signal.aborted) return;
        setHerdCache({
          userId,
          version: herdVersion,
          rabbits: mine.filter((r) => ['active', 'junior', 'for_sale'].includes(r.status)),
          failed: false,
        });
      })
      .catch(() => {
        if (!request.signal.aborted) setHerdCache({ userId, version: herdVersion, rabbits: [], failed: true });
      });
    return () => request.abort();
  }, [userId, herdRequestedFor, herdVersion]);

  function refreshListings() {
    setSearchVersion((version) => version + 1);
  }

  function refreshListingState() {
    refreshListings();
    setHerdVersion((version) => version + 1);
  }

  function clearBuyerLocation() {
    setBuyerCity('');
    setBuyerCityVerified(false);
    setBuyerLat(null);
    setBuyerLon(null);
    setClosestFirst(false);
  }

  function applyMyTown() {
    if (!settings?.location || !Number.isFinite(settings.locationLat) || !Number.isFinite(settings.locationLon)) return;
    setBuyerCity(settings.location);
    setBuyerLat(settings.locationLat ?? null);
    setBuyerLon(settings.locationLon ?? null);
    setBuyerCityVerified(true);
    setClosestFirst(true);
  }

  function initSellerLocationFields() {
    setListSellerCity(settings?.location || '');
    setListSellerLat(settings?.locationLat ?? null);
    setListSellerLon(settings?.locationLon ?? null);
    setListSellerCityVerified(Boolean(settings?.location && settings?.locationLat !== null && settings?.locationLat !== undefined));
  }

  function restoreListingDraft(draft: SellerListingDraft) {
    setListRabbitId(draft.rabbitId);
    setListPriceDollars(draft.priceDollars);
    setListRouteMeetMiles(draft.routeMiles);
    setListSellerCity(draft.sellerCity);
    setListSellerCityVerified(draft.sellerCityVerified);
    setListSellerLat(draft.sellerLat);
    setListSellerLon(draft.sellerLon);
    setListNotes(draft.notes);
    setPhotoWork(draft.photoNames.map((name) => ({ id: crypto.randomUUID(), name, state: 'waiting' })));
    setRestoredDraft(true);
    setDraftDirty(true);
    setShowListModal(true);
  }

  function startListingEditor(restoreId?: string) {
    if (!userId) return false;
    setDraftOwner(userId);
    setDraftStorageError(false);
    setRestoredDraft(false);
    setDraftDirty(false);
    setPhotoWork([]);
    setPhotoPhase('loading');
    setListError('');
    const draft = readSellerListingDraft(userId);
    if (draft && (!restoreId || draft.rabbitId === restoreId)) {
      restoreListingDraft(draft);
      return true;
    }
    return false;
  }

  function closeListingEditor() {
    if (!photoBusy.current && !listingBusy.current) setShowListModal(false);
  }

  function openNewListingModal(trigger: HTMLButtonElement) {
    editorTrigger.current = trigger;
    setHerdRequestedFor(userId);
    if (startListingEditor()) return;
    const first = myRabbits[0];
    setListError('');
    setListRabbitId(first?.id || '');
    setListPriceDollars(first?.priceCents ? String(first.priceCents / 100) : '');
    const defaultMiles = first?.routeMeetMiles ?? settings?.maxRouteMeetMiles ?? 50;
    setListRouteMeetMiles(String(defaultMiles));
    setListNotes(first?.notes || '');
    initSellerLocationFields();
    setShowListModal(true);
  }

  function openEditListing(r: MarketplaceListing, trigger: HTMLButtonElement) {
    editorTrigger.current = trigger;
    setHerdRequestedFor(userId);
    if (startListingEditor(r.id)) return;
    setListError('');
    setListRabbitId(r.id);
    setListPriceDollars(r.priceCents ? String(r.priceCents / 100) : '');
    setListRouteMeetMiles(String(r.routeMeetMiles ?? r.effectiveRouteMeetMiles ?? settings?.maxRouteMeetMiles ?? 50));
    setListNotes(r.notes || '');
    initSellerLocationFields();
    setShowListModal(true);
  }

  async function handleSaveListing(e: React.FormEvent) {
    e.preventDefault();
    if (!myRabbits.some((rabbit) => rabbit.id === listRabbitId) || photoBusy.current || listingBusy.current || photoWork.length || photoPhase !== 'ready') return;
    if (!listSellerCity.trim() || (!listSellerCityVerified && (listSellerLat === null || listSellerLon === null))) {
      setListError('Please search and select your nearest city/town from the dropdown before listing this animal for sale.');
      return;
    }
    setListError('');

    const parsedMiles = listRouteMeetMiles.trim() === '' ? null : Math.max(0, Math.min(2000, Math.round(Number(listRouteMeetMiles))));

    listingBusy.current = true;
    setSavingListing(true);
    try {
      // If seller set or verified their pickup town here, update rabbitry settings so route matching uses exact coordinates
      if (
        settings &&
        (listSellerCity.trim() !== (settings.location || '') ||
          listSellerLat !== (settings.locationLat ?? null) ||
          listSellerLon !== (settings.locationLon ?? null))
      ) {
        const updatedSettings = await apiFetch<RabbitrySettings>('/settings', {
          method: 'PUT',
          body: JSON.stringify({
            location: listSellerCity.trim(),
            locationLat: listSellerLat,
            locationLon: listSellerLon,
          }),
        });
        setSettings(updatedSettings);
      }

      const confirmed = await apiFetch<Rabbit>(`/rabbits/${listRabbitId}`, {
        method: 'PUT',
        signal: new AbortController().signal,
        body: JSON.stringify({
          status: 'for_sale',
          isPublicForSale: true,
          priceCents: listPriceDollars ? Math.round(Number(listPriceDollars) * 100) : null,
          routeMeetMiles: parsedMiles,
          notes: listNotes,
        }),
      });
      if (confirmed?.id !== listRabbitId || confirmed.status !== 'for_sale' || !confirmed.isPublicForSale) throw new Error('The listing was not confirmed.');
      if (userId) discardSellerListingDraft(userId);
      setDraftDirty(false);
      setShowListModal(false);
      setListRabbitId('');
      setListPriceDollars('');
      setListNotes('');
      refreshListingState();

    } catch (error) {
      setListError(error instanceof Error ? error.message : 'Could not publish the listing. Your draft was kept.');
    } finally {
      listingBusy.current = false;
      setSavingListing(false);
    }
  }

  async function undoListingChange() {
    if (!listingUndo || listingUndo.userId !== userId || undoBusy.current) return;
    undoBusy.current = true;
    setUndoInProgress(true);
    setListingUndoError('');
    try {
      const response = await apiFetch<ListingActionResult>(`/rabbits/${listingUndo.id}/listing-status`, {
        method: 'POST', body: JSON.stringify({ action: 'undo', undo: listingUndo.result.undo }),
      });
      if (!response.discoverable) throw new Error('Restoring the public listing was not confirmed.');
      setListingUndo(null);
      setListingUndoStatus({ userId, text: `${listingUndo.label} is back on Marketplace.` });
      refreshListingState();
    } catch (error) {
      setListingUndoError(error instanceof Error ? error.message : 'Could not undo the listing change.');
    } finally {
      undoBusy.current = false;
      setUndoInProgress(false);
    }
  }

  const knownBreeds = new Set(ALL_BREEDS);
  const browseBreeds = [...ALL_BREEDS, ...data.breeds.map(({ breed }) => breed).filter((breed) => !knownBreeds.has(breed))];
  const visibleListings = onlyMine && user ? data.listings.filter((l) => l.userId === user.id) : data.listings;

  const content = (
    <div className="space-y-6">
      {listingUndo?.userId === userId && listingUndo && (
        <div className="rounded-xl border border-stone-200 bg-white p-3 text-sm">
          <p role="status">{listingUndo.label} is no longer public. Herd status: {listingUndo.result.status}.</p>
          {listingUndoError && <p role="alert" className="text-amber-900">{listingUndoError}</p>}
          <button type="button" disabled={undoInProgress} className="workspace-button mt-2" onClick={() => void undoListingChange()}>Undo listing change</button>
        </div>
      )}
      {listingUndoStatus?.userId === userId && listingUndoStatus && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm">{listingUndoStatus.text}</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Marketplace</h1>
          <p className="text-sm text-stone-600">
            Find breeding stock and show prospects, then arrange local pickup or transport.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user ? (
            <>
              <Link
                to="/deliveries?tab=trains"
                className="workspace-button"
              >
                <Truck size={16} /> Find transport
              </Link>
              <button
                onClick={event => openNewListingModal(event.currentTarget)}
                className="workspace-button workspace-button-primary"
              >
                <Plus size={16} /> List an animal
              </button>
            </>
          ) : (
            <Link
              to="/auth?mode=register"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
            >
              Sign Up to List or Message Sellers
            </Link>
          )}
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Breed Groups Sidebar */}
        <aside className="hidden lg:block lg:col-span-3 space-y-4">
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm text-[#1C241E] flex items-center gap-1.5">
                <Tag className="w-4 h-4 text-[#1B4332]" /> Shop by Breed
              </h2>
              {selectedBreed !== 'all' && (
                <button
                  onClick={() => updateFilters({ breed: 'all' })}
                  className="text-[11px] font-semibold text-[#1B4332] hover:underline cursor-pointer"
                >
                  All
                </button>
              )}
            </div>

            <select
              value={selectedBreed}
              onChange={(e) => updateFilters({ breed: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold bg-white"
            >
              <option value="all">🌐 All ARBA Breeds (Rabbits &amp; Cavies)</option>
              <optgroup label="🐇 ARBA Rabbit Breeds">
                {ARBA_BREEDS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </optgroup>
              <optgroup label="🐹 ARBA Cavy (Guinea Pig) Breeds">
                {ARBA_CAVY_BREEDS.map((b) => (
                  <option key={`cavy-${b}`} value={b}>
                    {b}
                  </option>
                ))}
              </optgroup>
            </select>

            <div className="space-y-1">
              <button
                onClick={() => updateFilters({ breed: 'all' })}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  selectedBreed === 'all' ? 'bg-[#1B4332] text-white' : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                <span>All Available Breeds</span>
                <span>{data.listings.length}</span>
              </button>
              {data.breeds.map((b) => (
                <button
                  key={b.breed}
                  onClick={() => updateFilters({ breed: b.breed })}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                    selectedBreed.toLowerCase() === b.breed.toLowerCase()
                      ? 'bg-[#1B4332] text-white'
                      : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <span className="truncate">{b.breed}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                      selectedBreed.toLowerCase() === b.breed.toLowerCase()
                        ? 'bg-white/20 text-white'
                        : 'bg-stone-100 text-stone-600'
                    }`}
                  >
                    {b.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Main Marketplace Listings Column */}
        <div className="min-w-0 lg:col-span-9 space-y-4">
          {/* Clean Search Bar + Optional Filters Dropdown */}
          {(() => {
            const activeFilterCount =
              (hasActiveBuyerFilter ? 1 : 0) +
              (selectedBreed !== 'all' ? 1 : 0) +
              (speciesFilter !== 'all' ? 1 : 0) +
              (sex !== 'all' ? 1 : 0) +
              (maxPrice.trim() ? 1 : 0) +
              (onlyWithRoutes ? 1 : 0) +
              (onlyMine ? 1 : 0) +
              (sort !== 'newest' && sort !== 'closest' ? 1 : 0);

            const resetAllFilters = () => {
              setMaxPrice('');
              setOnlyMine(false);
              setClosestFirst(false);
              clearBuyerLocation();
              updateFilters({
                breed: 'all',
                species: 'all',
                sex: 'all',
                maxPrice: '',
                hasRoutes: false,
                sort: 'newest',
              });
            };

            return (
              <div className="space-y-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateFilters({ q, maxPrice });
                    setSearchVersion((version) => version + 1);
                  }}
                  className="bg-white rounded-2xl border border-[#E5E2D8] p-2.5 flex items-center gap-2 shadow-xs"
                >
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search breed, color, rabbitry, city..."
                      className="w-full pl-9 pr-8 py-2 rounded-xl border border-stone-200 focus:border-[#1B4332] focus:outline-none text-sm"
                    />
                    {q && (
                      <button
                        type="button"
                        onClick={() => {
                          setQ('');
                          updateFilters({ q: '' });
                        }}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowFilters((v) => !v)}
                    aria-expanded={showFilters}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer shrink-0 ${
                      showFilters || activeFilterCount > 0
                        ? 'bg-[#EDF6F0] border-[#1B4332] text-[#1B4332]'
                        : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Filters</span>
                    {activeFilterCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-[#1B4332] text-white text-[10px] font-extrabold">
                        {activeFilterCount}
                      </span>
                    )}
                    {showFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    Search
                  </button>
                </form>

                {/* Active Filter Chips (only shown when filters are active & panel is collapsed) */}
                {!showFilters && activeFilterCount > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 px-1 text-[11px]">
                    {hasActiveBuyerFilter && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EDF6F0] border border-[#B7E4C7] text-[#1B4332] font-semibold">
                        <MapPin className="w-3 h-3" /> Within {buyerMaxMiles} mi of {buyerCity.split(',')[0]}
                      </span>
                    )}
                    {speciesFilter !== 'all' && (
                      <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 font-semibold">
                        {speciesFilter === 'cavy' ? '🐹 Cavies' : '🐇 Rabbits'}
                      </span>
                    )}
                    {selectedBreed !== 'all' && (
                      <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 font-semibold">
                        Breed: {selectedBreed}
                      </span>
                    )}
                    {sex !== 'all' && (
                      <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 font-semibold">
                        {sex === 'buck' ? 'Bucks / Boars' : 'Does / Sows'}
                      </span>
                    )}
                    {maxPrice && (
                      <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 font-semibold">
                        Max {maxPrice}
                      </span>
                    )}
                    {onlyWithRoutes && (
                      <span className="px-2.5 py-1 rounded-full bg-[#EDF6F0] text-[#1B4332] font-semibold">
                        Has Routes
                      </span>
                    )}
                    {onlyMine && (
                      <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 font-semibold">
                        My Listings
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="text-[#1B4332] font-bold hover:underline ml-1 cursor-pointer"
                    >
                      Clear all
                    </button>
                  </div>
                )}

                {/* Collapsible Optional Filters Dropdown */}
                {showFilters && (
                  <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4 shadow-sm space-y-4">
                    {/* Two-Sided Delivery & Local Pickup Town Filter */}
                    <div className="bg-[#EDF6F0]/70 rounded-xl border border-[#B7E4C7] p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-[#1B4332] flex items-center gap-1.5">
                          <Navigation className="w-3.5 h-3.5 shrink-0" />
                          {hasActiveBuyerFilter ? (
                            <span>
                              Local pickup and transport search near <strong>{buyerCity}</strong>
                            </span>
                          ) : (
                            <span>Location &amp; Pickup Radius (optional)</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {hasActiveBuyerFilter ? (
                            <button
                              type="button"
                              onClick={clearBuyerLocation}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-[11px] font-bold cursor-pointer"
                            >
                              <Globe className="w-3 h-3" /> Show All Locations
                            </button>
                          ) : user && settings?.location && Number.isFinite(settings.locationLat) && Number.isFinite(settings.locationLon) ? (
                            <button
                              type="button"
                              onClick={applyMyTown}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-[11px] font-bold cursor-pointer"
                            >
                              <MapPin className="w-3 h-3" /> Use My Town ({settings.location.split(',')[0]})
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex-1 min-w-[min(100%,180px)]">
                            <VerifiedPlaceInput
                              kind="city"
                              publicSearch={!user}
                              value={buyerCity}
                              verified={buyerCityVerified}
                              placeholder="Search your town (e.g. Cody, WY)"
                              onChange={(res) => {
                                setBuyerCity(res.value);
                                setBuyerCityVerified(res.verified);
                                setBuyerLat(res.lat ?? null);
                                setBuyerLon(res.lon ?? null);
                                setClosestFirst(res.verified);
                              }}
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-bold text-stone-700 whitespace-nowrap">Buyer radius:</span>
                            <input
                              type="number"
                              min="0"
                              max="2000"
                              aria-label="Buyer pickup radius in miles"
                              value={buyerMaxMiles}
                              onChange={(e) => setBuyerMaxMiles(Math.max(0, Math.min(2000, Number(e.target.value) || 0)))}
                              className="w-20 px-2.5 py-1.5 rounded-xl border border-stone-300 bg-white text-xs font-bold text-stone-800"
                            />
                            <span className="text-[11px] text-stone-600 font-semibold">mi</span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-stone-500 mr-1">
                            Quick Range:
                          </span>
                          {[
                            { label: '0 mi (Local)', miles: 0 },
                            { label: '25 mi', miles: 25 },
                            { label: '50 mi (Default)', miles: 50 },
                            { label: '100 mi', miles: 100 },
                            { label: '150 mi', miles: 150 },
                            { label: '250 mi', miles: 250 },
                          ].map((p) => (
                            <button
                              key={p.miles}
                              type="button"
                              onClick={() => setBuyerMaxMiles(p.miles)}
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer transition ${
                                buyerMaxMiles === p.miles
                                  ? 'bg-[#1B4332] text-white'
                                  : 'bg-white border border-stone-200 text-stone-700 hover:border-[#1B4332]'
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Animal & Sort Filters */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-stone-500 mb-1">Species</label>
                        <select
                          aria-label="Species"
                          value={speciesFilter}
                          onChange={(e) => updateFilters({ species: e.target.value as MarketplaceFilters['species'] })}
                          className="w-full px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs bg-white font-medium"
                        >
                          <option value="all">All Species</option>
                          <option value="rabbit">🐇 Rabbits</option>
                          <option value="cavy">🐹 Cavies (Guinea Pigs)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-stone-500 mb-1">ARBA Breed</label>
                        <select
                          aria-label="Breed"
                          className="w-full px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs bg-white font-medium"
                          value={selectedBreed}
                          onChange={(event) => updateFilters({ breed: event.target.value })}
                        >
                          <option value="all">
                            {speciesFilter === 'rabbit'
                              ? 'All ARBA Rabbit Breeds'
                              : speciesFilter === 'cavy'
                                ? 'All ARBA Cavy Breeds'
                                : 'All ARBA Breeds'}
                          </option>
                          {selectedBreed !== 'all' && !ALL_BREEDS.includes(selectedBreed) && (
                            <option value={selectedBreed}>{selectedBreed}</option>
                          )}
                          {speciesFilter !== 'cavy' && (
                            <optgroup label="🐇 ARBA Rabbit Breeds">
                              {ARBA_BREEDS.map((breed) => (
                                <option key={`rb-${breed}`} value={breed}>{breed}</option>
                              ))}
                            </optgroup>
                          )}
                          {speciesFilter !== 'rabbit' && (
                            <optgroup label="🐹 ARBA Cavy (Guinea Pig) Breeds">
                              {ARBA_CAVY_BREEDS.map((breed) => (
                                <option key={`cv-${breed}`} value={breed}>{breed}</option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-stone-500 mb-1">Sex</label>
                        <select
                          aria-label="Sex"
                          value={sex}
                          onChange={(e) => updateFilters({ sex: e.target.value as MarketplaceFilters['sex'] })}
                          className="w-full px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs bg-white font-medium"
                        >
                          <option value="all">All Sexes</option>
                          <option value="buck">Bucks / Boars</option>
                          <option value="doe">Does / Sows</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-stone-500 mb-1">Max price</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Any"
                          aria-label="Maximum price (listing currency)"
                          value={maxPrice}
                          onChange={(e) => setMaxPrice(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-stone-500 mb-1">Sort By</label>
                        <select
                          aria-label="Sort listings"
                          aria-describedby="marketplace-distance-explanation"
                          value={sort}
                          onChange={(e) => {
                            setClosestFirst(e.target.value === 'closest');
                            if (e.target.value !== 'closest') updateFilters({ sort: e.target.value as MarketplaceFilters['sort'] });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs bg-white font-medium"
                        >
                          <option value="closest" disabled={!hasActiveBuyerFilter}>Closest to Me</option>
                          <option value="newest">Newest Listed</option>
                          <option value="routes_desc">{hasActiveBuyerFilter ? 'Most Matching Routes' : 'Most Seller Route Options'}</option>
                          <option value="price_asc">Price: Low to High</option>
                          <option value="price_desc">Price: High to Low</option>
                        </select>
                      </div>
                    </div>

                    {/* Toggles, Saved/Share Search & Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332] bg-[#EDF6F0] px-2.5 py-1.5 rounded-xl cursor-pointer">
                          <input
                            type="checkbox"
                            checked={onlyWithRoutes}
                            onChange={(e) => updateFilters({ hasRoutes: e.target.checked })}
                            className="accent-[#1B4332]"
                          />
                          <Truck className="w-3.5 h-3.5" /> Has Routes
                        </label>
                        {user && (
                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={onlyMine}
                              onChange={(e) => setOnlyMine(e.target.checked)}
                              className="accent-[#1B4332]"
                            />
                            My Listings
                          </label>
                        )}
                        <button type="button" onClick={copySearch} className="px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer">
                          Copy search link
                        </button>
                        {userId && filterQuery && (
                          <button type="button" className="px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
                            onClick={() => {
                              try {
                                saveMarketplaceSearch(userId, filterQuery);
                                setSavedSearch({ query: filterQuery, ok: true });
                              } catch {
                                setSavedSearch({ query: filterQuery, ok: false });
                              }
                            }}>
                            Save this search
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {activeFilterCount > 0 && (
                          <button
                            type="button"
                            onClick={resetAllFilters}
                            className="px-3 py-1.5 rounded-xl border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold cursor-pointer"
                          >
                            Reset All
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            updateFilters({ q, maxPrice });
                            setSearchVersion((version) => version + 1);
                            setShowFilters(false);
                          }}
                          className="px-4 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
                        >
                          Apply Filters
                        </button>
                      </div>
                    </div>

                    {(savedSearch?.query === filterQuery || shareMode !== 'hidden') && (
                      <div className="space-y-1 text-xs text-stone-700">
                        {savedSearch?.query === filterQuery && (
                          <p role="status">
                            {savedSearch.ok ? <>Saved on this device. <Link className="underline" to="/shopping">Open saved searches</Link></> :
                              'Could not save this search on this device.'}
                          </p>
                        )}
                        {shareMode === 'copied' && <p role="status" className="text-[#1B4332]">Search link copied (buyer town and radius aren&apos;t included).</p>}
                        {shareMode === 'manual' && (
                          <label className="block font-semibold">
                            Copy this search link
                            <input readOnly value={shareUrl} onFocus={(event) => event.currentTarget.select()}
                              className="w-full mt-1 px-2 py-1 rounded border border-stone-300" />
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Listings Grid */}
          {searchStatus === 'loading' && (
            <div role="status" className="py-6 text-center text-sm text-stone-500">Loading available rabbits...</div>
          )}
          {searchStatus === 'error' && (
            <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-stone-800">
              <p>Could not load Marketplace results. {visibleListings.length > 0 && 'The results below are from your last successful search.'}</p>
              <button type="button" className="mt-2 font-semibold underline" onClick={() => setSearchVersion((version) => version + 1)}>
                Retry search
              </button>
            </div>
          )}
          {searchStatus === 'ready' && (
            <p role="status" className="sr-only">{visibleListings.length} Marketplace results.</p>
          )}
          {searchStatus === 'ready' && visibleListings.length === 0 && (
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center space-y-2">
              <ShoppingBag className="w-10 h-10 text-stone-300 mx-auto" />
              <p className="font-semibold text-stone-700">
                {hasActiveBuyerFilter
                  ? `No rabbits currently match your pickup or transport search near ${buyerCity}.`
                  : 'No rabbits currently listed for sale matching these filters.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {hasActiveBuyerFilter && (
                  <button
                    type="button"
                    onClick={clearBuyerLocation}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-bold cursor-pointer"
                  >
                    <Globe className="w-4 h-4" /> Show All Locations Nationwide
                  </button>
                )}
                {user && (
                  <button
                    onClick={event => openNewListingModal(event.currentTarget)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> List One of Your Rabbits
                  </button>
                )}
              </div>
            </div>
          )}
          <p id="marketplace-distance-explanation" className="text-xs text-stone-600">
            {!hasActiveBuyerFilter ? 'Choose a verified pickup town to compare distances. No device location is required.'
              : sort === 'closest' ? 'Nearest first by comparable pickup or route distance. Listings with unknown distance appear last.'
              : 'Closest to Me compares available pickup and route distances for your selected town.'}
          </p>
          {searchStatus !== 'loading' && visibleListings.length > 0 && (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleListings.map((r, index) => {
                const displayName = [r.prefix, r.name].filter(Boolean).join(' ') || 'Unnamed animal';
                const listingPrice = r.priceCents ? formatCurrency(r.priceCents, r.currency) : 'price on request';
                const inquirySent = hasSentInquiry(r);
                const actionDetail = `${displayName}, ${r.breed || (r.species === 'cavy' ? 'Cavy' : 'Rabbit')}, ${listingPrice}, listing ${index + 1}`;
                const isMine = user && r.userId === user.id;
                return (
                  <div
                    key={r.id}
                    className="bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden shadow-xs flex flex-col justify-between"
                  >
                    <div>
                      <div className="h-48 bg-stone-100 relative flex items-center justify-center overflow-hidden">
                        {(() => {
                          const gallery = r.photos?.length ? r.photos : r.photoUrl ? [r.photoUrl] : [];
                          const idx = Math.min(cardPhotoIdx[r.id] ?? 0, Math.max(0, gallery.length - 1));
                          const activeUrl = gallery[idx];
                          const galleryLabel = `Photos for ${actionDetail}`;
                          const position = `Photo ${idx + 1} of ${gallery.length} for ${displayName}, listing ${index + 1}`;
                          const changePhoto = (delta: number) => setCardPhotoIdx((previous) => {
                            const current = Math.min(previous[r.id] ?? 0, gallery.length - 1);
                            return { ...previous, [r.id]: (current + delta + gallery.length) % gallery.length };
                          });
                          if (!activeUrl) return <span className="text-5xl" aria-hidden="true">{r.species === 'cavy' ? '🐹' : '🐇'}</span>;
                          if (gallery.length === 1) return <img src={apiUrl(activeUrl)} alt={`Listing photo for ${displayName}`} className="h-full w-full object-cover" />;
                          return (
                            <div aria-label={galleryLabel} role="group" className="h-full w-full" onKeyDown={(event) => {
                              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                              if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                              event.preventDefault();
                              changePhoto(event.key === 'ArrowLeft' ? -1 : 1);
                            }}>
                              <img src={apiUrl(activeUrl)} alt={`Listing photo of ${displayName}`} className="h-full w-full object-cover" />
                              <button
                                type="button"
                                aria-label={`Previous photo for ${actionDetail}`}
                                onClick={() => changePhoto(-1)}
                                className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                              >
                                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Next photo for ${actionDetail}`}
                                onClick={() => changePhoto(1)}
                                className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                              >
                                <ChevronRight className="h-5 w-5" aria-hidden="true" />
                              </button>
                              <span aria-hidden="true" className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2 py-0.5 text-xs font-bold text-white">
                                {idx + 1} / {gallery.length}
                              </span>
                              <span role="status" aria-atomic="true" className="sr-only">{position}</span>
                            </div>
                          );
                        })()}
                        <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-xl bg-[#1B4332] text-white font-extrabold text-xs shadow">
                          {r.priceCents ? formatCurrency(r.priceCents, r.currency) : 'Contact for Price'}
                        </div>
                        <span
                          className={`absolute top-2.5 left-2.5 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            r.sex === 'buck'
                              ? 'bg-blue-100 text-blue-800'
                              : r.sex === 'doe'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-white/90 text-stone-700'
                          }`}
                        >
                          {r.species === 'cavy' ? '🐹 ' : ''}{formatSexLabel(r.sex, r.species)}
                        </span>
                      </div>

                      <div className="p-4 space-y-2">
                        <div>
                          <h3 className="font-bold text-base text-[#1C241E]">
                            {r.prefix ? `${r.prefix} ` : ''}{r.name}
                          </h3>
                          <p className="text-xs text-stone-600">
                            <strong>{r.breed || 'Rabbit'}</strong> • {r.variety || 'Unspecified'}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2 text-[11px] text-stone-500">
                          {r.dob && <span>DOB: {r.dob}</span>}
                          {r.weightGrams ? <span>• {formatWeight(r.weightGrams, r.weightUnit)}</span> : null}
                          {r.legsCount ? (
                            <span className="inline-flex items-center gap-0.5 text-amber-700 font-bold">
                              • <Award className="w-3 h-3" /> {r.legsCount} Leg{r.legsCount > 1 ? 's' : ''}
                            </span>
                          ) : null}
                        </div>

                        <div className="pt-1 text-xs text-stone-600 border-t border-stone-100">
                          <Link to={`/r/${r.rabbitrySlug}`} className="font-bold text-[#1B4332] hover:underline">
                            {r.rabbitryName}
                          </Link>
                          {r.rabbitreeNumber && (
                            <Link
                              to={`/rt/${r.rabbitreeNumber}`}
                              className="ml-1.5 px-1.5 py-0.5 rounded bg-[#EDF6F0] text-[#1B4332] font-mono text-[10px] font-bold"
                            >
                              {r.rabbitreeNumber}
                            </Link>
                          )}
                          {r.rabbitryLocation && (
                            <div className="text-[11px] text-stone-500 inline-flex items-center gap-1 ml-1.5">
                              <MapPin className="w-3 h-3" /> {r.rabbitryLocation}
                            </div>
                          )}
                        </div>

                        {/* Local Pickup Match Badge (when buyer location filter is active) */}
                        {resultBuyerMatch && r.isLocalPickupEligible && (
                          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] font-bold text-amber-900 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                              Local Pickup Available
                            </span>
                            {r.localPickupDistanceMiles !== null && r.localPickupDistanceMiles !== undefined && (
                              <span className="text-[10px] font-semibold text-amber-800">
                                {r.localPickupDistanceMiles} mi away
                              </span>
                            )}
                          </div>
                        )}

                        {resultBuyerMatch && r.closestComparisonMiles == null && (
                          <p className="text-xs text-stone-600">Distance unknown: no comparable pickup or route distance is available.</p>
                        )}

                        {/* Available Delivery Routes Badge & Seller Meet Distance */}
                        {r.availableRoutesCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => setRoutesModalListing({ listing: r, buyerMatch: resultBuyerMatch })}
                            className="w-full text-left rounded-xl bg-[#EDF6F0] hover:bg-[#D8F3DC] border border-[#B7E4C7] px-3 py-2 transition cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#1B4332]">
                                <Truck className="w-3.5 h-3.5 shrink-0" />
                                {resultBuyerMatch
                                  ? `${r.availableRoutesCount} route match${r.availableRoutesCount === 1 ? '' : 'es'} near ${resultBuyerMatch.city.split(',')[0]}`
                                  : `${r.availableRoutesCount} seller-side route option${r.availableRoutesCount === 1 ? '' : 's'}`}
                              </span>
                              <span className="text-[10px] font-bold text-[#1B4332] underline shrink-0">
                                View options
                              </span>
                            </div>
                            <div className="text-[11px] text-stone-600 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                Seller radius: <strong>{r.effectiveRouteMeetMiles} mi</strong>
                              </span>
                              {resultBuyerMatch ? (
                                <span>• Buyer search: <strong>{resultBuyerMatch.maxMiles} mi</strong> (route detours may apply)</span>
                              ) : (
                                <span>• Select your town to check for a match</span>
                              )}
                              <span>• next 3 weeks • contact route director to schedule</span>
                              {r.availableRoutes[0]?.feePerHoleCents !== null &&
                                r.availableRoutes[0]?.feePerHoleCents !== undefined && (
                                  <span className="font-semibold text-[#1B4332]">
                                    • {formatCurrency(r.availableRoutes[0].feePerHoleCents, r.currency)}/hole
                                  </span>
                                )}
                            </div>
                          </button>
                        ) : !r.isLocalPickupEligible ? (
                          <div className="rounded-xl bg-stone-50 border border-stone-200 px-3 py-2 text-[11px] text-stone-600 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5">
                              <Truck className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                              {r.effectiveRouteMeetMiles === 0 ? (
                                <span>Local pickup only</span>
                              ) : (
                                <span>
                                  No seller-side route options within <strong>{r.effectiveRouteMeetMiles} mi</strong>.
                                </span>
                              )}
                            </span>
                            {isMine && (
                              <button
                                type="button"
                                onClick={event => openEditListing(r, event.currentTarget)}
                                className="text-[10px] font-bold text-[#1B4332] hover:underline shrink-0 cursor-pointer"
                              >
                                Adjust / Pin
                              </button>
                            )}
                          </div>
                        ) : null}

                        {r.notes && <p className="text-xs text-stone-600 line-clamp-3">{r.notes}</p>}
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-2 flex flex-wrap gap-2">
                      {r.isPedigreePublic ? (
                        <Link
                          to={`/p/${r.shareToken}`}
                          target="_blank"
                          className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-[#EDF6F0] hover:bg-[#D8F3DC] text-[#1B4332] text-xs font-bold"
                        >
                          <GitFork className="w-3.5 h-3.5" /> 8-Gen Pedigree
                        </Link>
                      ) : (
                        <span className="flex-1 inline-flex items-center justify-center py-2 rounded-xl bg-stone-100 text-stone-500 text-[11px] font-semibold">
                          Pedigree on Request
                        </span>
                      )}
                      {isMine ? (
                        <>
                          <button
                            onClick={event => openEditListing(r, event.currentTarget)}
                            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
                            title="Edit price or notes"
                          >
                            <Pencil className="w-3.5 h-3.5" /> Edit
                          </button>
                          <MarketplaceListingActions id={r.id} label={displayName} onChanged={(result) => {
                            setListingUndo({ userId, id: r.id, label: displayName, result });
                            setListingUndoStatus(null);
                            setListingUndoError('');
                            refreshListingState();
                          }} />
                        </>
                      ) : user ? inquirySent ? (
                        <Link
                          to={`/community?tab=messages&message=${encodeURIComponent(r.userId)}&rabbit=${encodeURIComponent(r.id)}`}
                          aria-label={`Open conversation: ${actionDetail}`}
                          className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Open Conversation
                        </Link>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Message Seller: ${actionDetail}`}
                          onClick={() =>
                            setMessageModalTarget({
                              rabbitId: r.id,
                              rabbitName: `${r.prefix ? `${r.prefix} ` : ''}${r.name}`,
                              species: r.species,
                              breed: r.breed,
                              variety: r.variety,
                              sex: r.sex,
                              priceCents: r.priceCents,
                              currency: r.currency,
                              photoUrl: r.photoUrl,
                              sellerUserId: r.userId,
                              sellerName: r.rabbitryName,
                              sellerLocation: r.rabbitryLocation,
                              availableRoutesCount: r.availableRoutesCount,
                            })
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-bold cursor-pointer bg-[#1B4332] hover:bg-[#2D6A4F] text-white"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Message Seller
                        </button>
                      ) : (
                        <Link
                          to={`/r/${r.rabbitrySlug}`}
                          className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                        >
                          Contact Breeder
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* List / Edit Sale Listing Modal */}
      {showListModal && (
        <dialog
          ref={editorDialog}
          aria-labelledby={editorDialogId}
          onCancel={event => { event.preventDefault(); closeListingEditor(); }}
          onKeyDown={event => {
            if (event.key !== 'Tab') return;
            const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
              'button, input, select, textarea, a[href], summary'
            )).filter(element => !element.matches(':disabled') && element.tabIndex >= 0 && element.getClientRects().length > 0);
            const first = controls[0];
            const last = controls[controls.length - 1];
            if (!first || !last) return;
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first.focus();
            }
          }}
          className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 shadow-xl backdrop:bg-black/50 sm:p-6"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 id={editorDialogId} className="font-bold text-base text-[#1C241E]">List Rabbit on For-Sale Marketplace</h2>
              <button type="button" aria-label="Close listing editor" data-listing-editor-close disabled={uploadingSalePhotos || savingListing} onClick={closeListingEditor} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveListing} onChange={() => setDraftDirty(true)} className="space-y-3">
              {restoredDraft && <p role="status" className="text-sm text-emerald-800">Unfinished listing restored. It was not published.</p>}
              {draftStorageError && <p role="alert" className="text-sm text-amber-900">This device could not save the listing draft.</p>}
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1" htmlFor="marketplace-herd-select">Select Rabbit from Your Herd</label>
                <select
                  id="marketplace-herd-select"
                  required
                  disabled={!currentHerd || currentHerd.failed || myRabbits.length === 0 || uploadingSalePhotos || savingListing || photoWork.length > 0}
                  value={listRabbitId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setListRabbitId(id);
                    const rab = myRabbits.find((x) => x.id === id);
                    if (rab) {
                      setListPriceDollars(rab.priceCents ? String(rab.priceCents / 100) : '');
                      setListRouteMeetMiles(String(rab.routeMeetMiles ?? settings?.maxRouteMeetMiles ?? 50));
                      setListNotes(rab.notes || '');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                >
                  <option value="">
                    {!currentHerd ? 'Loading your herd…' : currentHerd.failed ? 'Could not load your herd' :
                      myRabbits.length === 0 ? 'No eligible animals in your herd' : 'Choose a rabbit…'}
                  </option>
                  {myRabbits.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.prefix ? `${r.prefix} ` : ''}{r.name} ({r.breed || 'Rabbit'} • {r.status})
                    </option>
                  ))}
                </select>
                {currentHerd?.failed && (
                  <button type="button" className="mt-1 text-xs font-semibold underline"
                    onClick={() => setHerdVersion((version) => version + 1)}>
                    Retry loading your herd
                  </button>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Asking Price ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 125"
                  value={listPriceDollars}
                  onChange={(e) => setListPriceDollars(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              {/* Delivery Route Meet Distance & Verified Pickup Town */}
              <div className="rounded-xl bg-[#EDF6F0]/60 border border-[#B7E4C7] p-3 space-y-2.5">
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-stone-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Number(listRouteMeetMiles) === 0}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setListRouteMeetMiles('0');
                      } else {
                        setListRouteMeetMiles(String(settings?.maxRouteMeetMiles && settings.maxRouteMeetMiles > 0 ? settings.maxRouteMeetMiles : 50));
                      }
                    }}
                    className="mt-0.5 rounded accent-[#1B4332]"
                  />
                  <div>
                    <div className="text-xs font-bold text-[#1C241E]">
                      Local Pickup Only (disable transport routes)
                    </div>
                    <div className="text-[11px] text-stone-500">
                      Turn this on if you only offer local pickup for this animal and do not want transport routes shown.
                    </div>
                  </div>
                </label>

                {Number(listRouteMeetMiles) > 0 && (
                <div>
                  <label className="block text-xs font-bold text-[#1B4332] mb-1 flex items-center gap-1">
                    <Navigation className="w-3.5 h-3.5" /> Max Miles You&apos;ll Drive to Meet a Delivery Route
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      max="2000"
                      value={listRouteMeetMiles}
                      onChange={(e) => setListRouteMeetMiles(e.target.value)}
                      placeholder="e.g. 50"
                      className="w-28 px-3 py-1.5 rounded-xl border border-stone-300 bg-white text-sm font-semibold"
                    />
                    <span className="text-xs text-stone-600">miles</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {ROUTE_MILE_PRESETS.filter((p) => p.miles > 0).map((p) => (
                      <button
                        key={p.miles}
                        type="button"
                        onClick={() => { setListRouteMeetMiles(String(p.miles)); setDraftDirty(true); }}
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                          Number(listRouteMeetMiles) === p.miles
                            ? 'bg-[#1B4332] text-white'
                            : 'bg-white border border-stone-200 text-stone-700 hover:border-[#1B4332]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Nearest City / Town * <span className="font-normal text-stone-500">(required for buyers &amp; route matching)</span>
                  </label>
                  <VerifiedPlaceInput
                    kind="city"
                    required
                    value={listSellerCity}
                    verified={listSellerCityVerified}
                    placeholder="Type and select your nearest city (e.g. Cody, WY)"
                    onChange={(res) => {
                      setListError('');
                      setDraftDirty(true);
                      setListSellerCity(res.value);
                      setListSellerCityVerified(res.verified);
                      setListSellerLat(res.lat ?? null);
                      setListSellerLon(res.lon ?? null);
                    }}
                  />
                  {listError && (
                    <div role="alert" className="mt-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                      {listError}
                    </div>
                  )}
                </div>
              </div>

              {listRabbitId && (
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-stone-700 inline-flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-[#1B4332]" />
                      Listing Photos ({listPhotos.length} / 10)
                    </span>
                    {photoPhase === 'ready' && listPhotos.length < 10 && (
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-[11px] font-bold cursor-pointer">
                        <Plus className="w-3 h-3" /> {uploadingSalePhotos ? 'Uploading...' : 'Add Photos'}
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          aria-label="Add listing photos"
                          disabled={uploadingSalePhotos || savingListing}
                          className="sr-only"
                          onChange={(e) => {
                            handleUploadSalePhotos(e.target.files);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                    )}
                  </div>
                  {photoPhase === 'loading' && <p role="status">Loading uploaded photos…</p>}
                  {photoPhase === 'error' && <p role="alert">Could not load the uploaded photos. <button type="button" className="underline" onClick={() => setPhotoReload((version) => version + 1)}>Retry photo loading</button></p>}
                  {photoError && <p role="alert">{photoError}</p>}
                  {photoWork.length > 0 && <ul aria-label="Pending listing photos" className="space-y-2">
                    {photoWork.map((item) => (
                      <li key={item.id} className="rounded border border-stone-200 bg-white p-2 text-xs">
                        <span className="break-all font-semibold">{item.name}</span>{' '}
                        <span role="status">{item.state === 'uploading' ? 'Uploading…' : item.state === 'failed' ? 'Upload not confirmed' : item.file ? 'Waiting to upload' : 'Choose this file again'}</span>
                        {!uploadingSalePhotos && !savingListing && (
                          <div className="mt-1 flex flex-wrap gap-2">
                            {item.file && item.state === 'failed' && <button type="button" className="workspace-button" onClick={() => void uploadSelectedSalePhotos([item])}>Retry {item.name}</button>}
                            <button type="button" className="workspace-button" onClick={() => setPhotoWork((previous) => previous.filter((work) => work.id !== item.id))}>Remove pending {item.name}</button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>}
                  {listPhotos.length > 0 ? (
                    <div className="grid grid-cols-5 gap-1.5">
                      {listPhotos.map((p) => (
                        <div key={p.id} className="relative aspect-square rounded-lg overflow-hidden border border-stone-200 bg-white">
                          <img src={apiUrl(p.photoUrl)} alt="" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            disabled={uploadingSalePhotos || savingListing}
                            onClick={() => void handleDeleteSalePhoto(p.id)}
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
                            title="Remove photo"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-stone-500">
                      Add up to 10 photos of this animal so buyers can flip through them on the Marketplace.
                    </p>
                  )}
                </div>
              )}

              {listRabbitId && (
                <RabbitRoutePinsEditor rabbitId={listRabbitId} onChanged={refreshListings} />
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Listing description and handoff details</label>
                <textarea
                  rows={3}
                  placeholder="Temperament, show potential, pedigree availability, show/transport options..."
                  value={listNotes}
                  onChange={(e) => setListNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" disabled={uploadingSalePhotos || savingListing} onClick={closeListingEditor} className="px-4 py-2 rounded-xl border border-stone-300 text-xs cursor-pointer">
                  Keep draft and close
                </button>
                {draftDirty && <button type="button" disabled={uploadingSalePhotos || savingListing} className="workspace-button" onClick={() => {
                  if (userId && discardSellerListingDraft(userId)) {
                    setDraftDirty(false);
                    setShowListModal(false);
                  } else setDraftStorageError(true);
                }}>Discard draft</button>}
                <button type="submit" disabled={!currentHerd || !myRabbits.some((r) => r.id === listRabbitId) ||
                  photoPhase !== 'ready' || photoWork.length > 0 || uploadingSalePhotos || savingListing}
                  className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
                  {savingListing ? 'Publishing…' : 'Publish Sale Listing'}
                </button>
              </div>
            </form>
          </div>
        </dialog>
      )}

      {/* Available Delivery Routes Modal */}
      {routesModalListing && (
        <AvailableRoutesModal
          rabbitId={routesModalListing.listing.id}
          rabbitName={`${routesModalListing.listing.prefix ? `${routesModalListing.listing.prefix} ` : ''}${routesModalListing.listing.name}`}
          rabbitPriceCents={routesModalListing.listing.priceCents}
          sellerName={routesModalListing.listing.rabbitryName}
          sellerLocation={routesModalListing.listing.rabbitryLocation}
          sellerUserId={routesModalListing.listing.userId}
          sellerSlug={routesModalListing.listing.rabbitrySlug}
          effectiveRouteMeetMiles={routesModalListing.listing.effectiveRouteMeetMiles}
          buyerCity={routesModalListing.buyerMatch?.city}
          buyerMaxMiles={routesModalListing.buyerMatch?.maxMiles}
          routes={routesModalListing.listing.availableRoutes}
          currency={routesModalListing.listing.currency}
          isSignedIn={Boolean(user)}
          isOwner={Boolean(user && user.id === routesModalListing.listing.userId)}
          hasDiscussedWithSeller={hasSentInquiry(routesModalListing.listing)}
          onMessageSeller={() => {
            const r = routesModalListing.listing;
            setRoutesModalListing(null);
            setMessageModalTarget({
              rabbitId: r.id,
              rabbitName: `${r.prefix ? `${r.prefix} ` : ''}${r.name}`,
              species: r.species,
              breed: r.breed,
              variety: r.variety,
              sex: r.sex,
              priceCents: r.priceCents,
              currency: r.currency,
              photoUrl: r.photoUrl,
              sellerUserId: r.userId,
              sellerName: r.rabbitryName,
              sellerLocation: r.rabbitryLocation,
              availableRoutesCount: r.availableRoutesCount,
            });
          }}
          onClose={() => setRoutesModalListing(null)}
        />
      )}

      {/* Facebook Marketplace-Style Quick Listing Message Modal */}
      {messageModalTarget && (
        <MarketplaceMessageModal
          target={messageModalTarget}
          onClose={() => setMessageModalTarget(null)}
          onSent={markListingMessaged}
        />
      )}
    </div>
  );

  if (!standalone) return content;

  return (
    <div className="min-h-screen bg-[#F6F5F0]">
      <header className="bg-[#1B4332] text-white py-4 px-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <Link to="/home" className="inline-flex items-center gap-2 font-bold text-sm">
            <ArrowLeft className="w-4 h-4" /> 🐇 RabbitTree Home
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/auth?mode=login" className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#D8F3DC] hover:bg-white/10">
              Sign In
            </Link>
            <Link to="/auth?mode=register" className="px-3.5 py-1.5 rounded-lg bg-[#D8F3DC] text-[#1B4332] text-xs font-bold">
              Sign Up Free
            </Link>
          </div>
        </div>
      </header>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">{content}</div>
    </div>
  );
}

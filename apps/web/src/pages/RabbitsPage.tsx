import { publicUrl } from '../lib/publicUrl';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, Award, Check, Copy, ExternalLink, Plus, ScanLine, Search, X } from 'lucide-react';
import {
  ARBA_BREEDS,
  ARBA_CAVY_BREEDS,
  formatCurrency,
  formatSexLabel,
  formatWeight,
  getBreedsForSpecies,
  getSpeciesTerms,
  lbsOzToGrams,
  lookupCavyVariety,
  lookupRabbitVariety,
  type PedigreeTransfer,
  type Rabbit,
  type Species,
} from '@rabbittree/shared';
import { apiFetch, apiUrl } from '../lib/api';
import { useTattooConfirmation } from '../components/TattooConfirmation';
import { useAuth } from '../context/AuthContext';
import { VarietyGenotypeFields } from '../components/VarietyGenotypeFields';
import { canSelectForBatch, HerdBatchActions } from '../components/HerdBatchActions';

const TRANSFER_STATUS_LABELS = {
  pending: 'Pending',
  accepted: 'Accepted',
  cancelled: 'Revoked',
  declined: 'Declined',
} satisfies Record<PedigreeTransfer['status'], string>;

type TransferFilter = 'all' | PedigreeTransfer['status'];

function readTransferFilter(value: string | null): TransferFilter {
  return value === 'pending' || value === 'accepted' || value === 'cancelled' || value === 'declined' ? value : 'all';
}

function TransferStatusFilter({ label, value, onChange }: {
  label: string; value: TransferFilter; onChange: (value: string) => void;
}) {
  return <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}
    className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm sm:w-auto">
    <option value="all">All statuses</option>
    {Object.entries(TRANSFER_STATUS_LABELS).map(([key, status]) => <option key={key} value={key}>{status}</option>)}
  </select>;
}

function TransferDate({ value }: { value: string }) {
  return <div className="text-stone-500">Created <time dateTime={value}>{value.slice(0, 10)}</time></div>;
}

const HERD_SORT = ['name', 'tattoo', 'age', 'cage'] as const;
type HerdSort = (typeof HERD_SORT)[number];
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function isHerdSort(value: string | null): value is HerdSort {
  return HERD_SORT.some((option) => option === value);
}

function animalName(rabbit: Pick<Rabbit, 'name' | 'prefix'>) {
  return [rabbit.prefix, rabbit.name].filter(Boolean).join(' ');
}

type ParentCandidate = Pick<Rabbit, 'id' | 'name' | 'prefix' | 'tattoo' | 'status' | 'sex' | 'species'>;
type HerdPage = { items: Rabbit[]; page: number; pages: number; total: number; hasCavies: boolean };

function readHerdSort(key: string): HerdSort {
  try {
    const saved = localStorage.getItem(key);
    if (isHerdSort(saved)) return saved;
  } catch { /* Browser storage is optional. */ }
  return 'name';
}

function parentOption(animal: ParentCandidate) {
  const status = animal.status === 'archived' ? 'Archived'
    : animal.status.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
  return [animalName(animal), animal.tattoo ? `#${animal.tattoo}` : 'No tattoo', status]
    .filter(Boolean).join(' · ');
}

function ParentChoice({ label, value, choices, onChange }: {
  label: string; value: string; choices: ParentCandidate[]; onChange: (value: string) => void;
}) {
  const [query, setQuery] = useState('');
  const search = query.trim().toLocaleLowerCase();
  const ordered = [...choices].sort((a, b) => natural.compare(animalName(a), animalName(b)) || natural.compare(a.id, b.id));
  const matched = ordered.filter((animal) => animal.id === value || parentOption(animal).toLocaleLowerCase().includes(search));
  return <div className="min-w-0 space-y-1">
    <label className="block text-xs font-semibold text-stone-700">
      Search {label.toLowerCase()}
      <input value={query} onChange={(e) => setQuery(e.target.value)}
        className="block w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
    </label>
    <label className="block text-xs font-semibold text-stone-700">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="block w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white">
        <option value="">— Unknown / Add later on pedigree —</option>
        {matched.map((animal) => <option key={animal.id} value={animal.id}>{parentOption(animal)}</option>)}
      </select>
    </label>
    {search && !matched.some((animal) => parentOption(animal).toLocaleLowerCase().includes(search)) &&
      <p role="status" className="text-xs text-stone-600">No matching animals.</p>}
  </div>;
}

function newAnimalDefaults(species: Species, prefix: string, breederName: string) {
  return ({
    species,
    prefix: prefix,
    name: '',
    breederName: breederName,
    tattoo: '',
    registrationNumber: '',
    gcNumber: '',
    sex: 'doe' as 'buck' | 'doe' | 'unknown',
    breed: species === 'cavy' ? 'American' : 'Holland Lop',
    variety: '',
    genotype: '',
    dob: '',
    cage: '',
    weightLbs: '',
    weightOz: '',
    status: 'active' as Rabbit['status'],
    sireId: '',
    damId: '',
    isPedigreePublic: true,
    notes: '',
  });
}

type NewAnimalDraft = ReturnType<typeof newAnimalDefaults>;

function readNewAnimalDraft(key: string): NewAnimalDraft | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return null;
    const candidate = saved as Record<string, unknown>;
    if (candidate.species !== 'rabbit' && candidate.species !== 'cavy') return null;
    if (!['buck', 'doe', 'unknown'].includes(String(candidate.sex))) return null;
    if (!['active', 'junior', 'for_sale', 'sold', 'butchered', 'archived'].includes(String(candidate.status))) return null;
    const template = newAnimalDefaults(candidate.species, '', '');
    const keys = Object.keys(template) as (keyof NewAnimalDraft)[];
    if (keys.some((key) => typeof candidate[key] !== typeof template[key])) return null;
    return Object.fromEntries(keys.map((key) => [key, candidate[key]])) as NewAnimalDraft;
  } catch {
    return null;
  }
}

export function RabbitsPage() {
  const { user } = useAuth();
  return user ? <AccountRabbitsPage key={user.id} accountId={user.id} /> : null;
}

function AccountRabbitsPage({ accountId }: { accountId: string }) {
  const { settings } = useAuth();
  const { saveWithTattooConfirmation, tattooConfirmationDialog } = useTattooConfirmation();
  const [tattooSaveError, setTattooSaveError] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const [herd, setHerd] = useState<HerdPage>({ items: [], page: 1, pages: 1, total: 0, hasCavies: false });
  const [herdError, setHerdError] = useState('');
  const [allBreeders, setAllBreeders] = useState<ParentCandidate[]>([]);
  const [parentError, setParentError] = useState('');
  const [parentRetry, setParentRetry] = useState(0);
  const [batchMode, setBatchMode] = useState(false);
  const [batchSelected, setBatchSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const location = useLocation();
  const navigationType = useNavigationType();
  const q = (searchParams.get('q') || '').slice(0, 120);
  const requestedPage = searchParams.get('page') || '1';
  const requestedSpecies = searchParams.get('species');
  const speciesFilter = requestedSpecies === 'cavy' || requestedSpecies === 'rabbit' ? requestedSpecies : 'all';
  const requestedSex = searchParams.get('sex');
  const sex = requestedSex === 'buck' || requestedSex === 'doe' ? requestedSex : 'all';
  const requestedStatus = searchParams.get('status');
  const status = requestedStatus && ['active', 'junior', 'for_sale', 'sold', 'butchered', 'archived'].includes(requestedStatus) ? requestedStatus : 'all';
  const activeDashboardHerd = searchParams.get('dashboard') === 'active-herd';
  const includeExternal = !activeDashboardHerd && searchParams.get('includeExternal') === 'true';
  const sortPreferenceKey = `rabbittree:herd-sort:${accountId}`;
  const urlSort = searchParams.get('sort');
  const sort = isHerdSort(urlSort) ? urlSort : readHerdSort(sortPreferenceKey);
  const requestSequence = useRef(0);
  const restoredHistoryKey = useRef<string | null>(null);
  const scrollKey = `rabbittree:herd-scroll:${accountId}:${location.key}`;

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (['dashboard', 'q', 'species', 'sex', 'status', 'includeExternal', 'sort'].includes(key)) next.delete('page');
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  }

  function chooseSort(value: string) {
    if (!isHerdSort(value)) return;
    try { localStorage.setItem(sortPreferenceKey, value); }
    catch { /* The URL still preserves the choice. */ }
    updateParam('sort', value);
  }

  function rememberHerdScroll() {
    try { sessionStorage.setItem(scrollKey, String(window.scrollY)); }
    catch { /* Navigation still works without session storage. */ }
  }
  const [showNew, setShowNew] = useState(searchParams.get('new') === '1');
  const defaultSpecies: Species = settings?.speciesMode === 'cavies' ? 'cavy' : 'rabbit';
  const terms = getSpeciesTerms(settings?.speciesMode);
  const [transfers, setTransfers] = useState<{ incoming: PedigreeTransfer[]; sent: PedigreeTransfer[] }>({
    incoming: [],
    sent: [],
  });
  const showTransfers = searchParams.get('transfers') === '1';
  const incomingFilter = readTransferFilter(searchParams.get('incomingStatus'));
  const sentFilter = readTransferFilter(searchParams.get('sentStatus'));
  const incomingTransfers = transfers.incoming.filter((t) => incomingFilter === 'all' || t.status === incomingFilter);
  const sentTransfers = transfers.sent.filter((t) => sentFilter === 'all' || t.status === sentFilter);
  const [transfersLoaded, setTransfersLoaded] = useState(false);
  const [transferLoadFailed, setTransferLoadFailed] = useState(false);
  const [transferActionError, setTransferActionError] = useState('');
  const transferAction = useRef<string | null>(null);
  const [updatingTransfer, setUpdatingTransfer] = useState<string | null>(null);
  const [copiedTransferId, setCopiedTransferId] = useState<string | null>(null);
  const [genotypeError, setGenotypeError] = useState('');

  const freshForm = (species = defaultSpecies) => newAnimalDefaults(species, settings?.prefix || '', settings?.name || '');
  const draftKey = `rabbittree:herd-create-draft:v1:${accountId}`;
  const [form, setForm] = useState(() => freshForm());
  const [formBaseline, setFormBaseline] = useState(() => JSON.stringify(freshForm()));
  const [pendingDraft, setPendingDraft] = useState(() => readNewAnimalDraft(draftKey));
  const [draftStorageFailed, setDraftStorageFailed] = useState(false);
  const lastWrittenDraft = useRef<string | null>(null);
  const serialized = JSON.stringify(form);
  const formDirty = serialized !== formBaseline;

  useEffect(() => {
    if (!showNew || pendingDraft) return;
    try {
      if (formDirty) {
        localStorage.setItem(draftKey, serialized);
        lastWrittenDraft.current = serialized;
      } else if (lastWrittenDraft.current) {
        // If every edit was undone, remove only the draft this form wrote.
        if (localStorage.getItem(draftKey) === lastWrittenDraft.current) localStorage.removeItem(draftKey);
        lastWrittenDraft.current = null;
      }
      setDraftStorageFailed(false);
    } catch {
      setDraftStorageFailed(true);
    }
  }, [draftKey, showNew, pendingDraft, formDirty, serialized]);

  function closeAnimalForm() {
    setShowNew(false);
    if (searchParams.has('new')) updateParam('new', '');
  }

  function restartAnimalForm(species = defaultSpecies) {
    const next = freshForm(species);
    setForm(next);
    setFormBaseline(JSON.stringify(next));
    setTattooSaveError('');
    setGenotypeError('');
  }

  function clearAnimalDraft() {
    try {
      localStorage.removeItem(draftKey);
      lastWrittenDraft.current = null;
      setDraftStorageFailed(false);
      setPendingDraft(null);
      restartAnimalForm(form.species);
      return true;
    } catch {
      setDraftStorageFailed(true);
      return false;
    }
  }

  function restoreAnimalDraft() {
    if (!pendingDraft) return;
    const draft = pendingDraft;
    const baseline = freshForm(draft.species);
    setForm(draft);
    setFormBaseline(JSON.stringify(baseline));
    setPendingDraft(null);
  }

  async function load() {
    const generation = ++requestSequence.current;
    setLoading(true);
    try {
      setHerdError('');
      const qs = new URLSearchParams({ sort, page: requestedPage });
      if (q.trim()) qs.set('q', q);
      if (speciesFilter !== 'all') qs.set('species', speciesFilter);
      if (sex !== 'all') qs.set('sex', sex);
      if (status !== 'all') qs.set('status', status);
      if (activeDashboardHerd) qs.set('scope', 'active-herd');
      if (includeExternal) qs.set('includeExternal', 'true');
      const [result, xfr] = await Promise.all([
        apiFetch<HerdPage>(`/rabbits/herd-page?${qs.toString()}`),
        apiFetch<{ incoming: PedigreeTransfer[]; sent: PedigreeTransfer[] }>('/transfers').catch(() => null),
      ]);
      if (generation !== requestSequence.current) return;
      setHerd(result);
      if (xfr) {
        setTransfers(xfr);
        setTransfersLoaded(true);
      }
      setTransferLoadFailed(!xfr);
    } catch (error) {
      if (generation === requestSequence.current) setHerdError(error instanceof Error ? error.message : 'Could not load the Herd.');
    } finally {
      if (generation === requestSequence.current) setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    const timer = window.setTimeout(() => void load(), 120);
    return () => { window.clearTimeout(timer); requestSequence.current++; };
  }, [speciesFilter, sex, status, includeExternal, requestedPage, q, sort, activeDashboardHerd]);

  useEffect(() => {
    if (!showNew) return;
    const controller = new AbortController();
    setParentError('');
    void apiFetch<ParentCandidate[]>('/rabbits/herd-parent-choices', { signal: controller.signal })
      .then((choices) => { if (!controller.signal.aborted) setAllBreeders(choices); })
      .catch(() => { if (!controller.signal.aborted) setParentError('Could not load parent choices.'); });
    return () => controller.abort();
  }, [showNew, parentRetry]);

  useEffect(() => {
    if (loading || navigationType !== 'POP' || restoredHistoryKey.current === scrollKey) return;
    const frame = requestAnimationFrame(() => {
      restoredHistoryKey.current = scrollKey;
      try {
        const raw = sessionStorage.getItem(scrollKey);
        if (raw !== null && Number.isFinite(Number(raw))) window.scrollTo(0, Number(raw));
      } catch { /* Storage may be disabled. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [loading, navigationType, scrollKey]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const matchedColor =
      form.species === 'cavy'
        ? lookupCavyVariety(form.variety)
        : lookupRabbitVariety(form.variety);
    if (
      form.variety.trim().length > 0 &&
      !matchedColor &&
      !form.genotype.trim()
    ) {
      setGenotypeError('Please enter a genotype for this unknown or developing color.');
      return;
    }
    setGenotypeError('');

    const lbs = Number(form.weightLbs || 0);
    const oz = Number(form.weightOz || 0);
    const weightGrams = lbs > 0 || oz > 0 ? lbsOzToGrams(lbs, oz) : null;

    setTattooSaveError('');
    const saved = await saveWithTattooConfirmation((allowDuplicateTattoo) => apiFetch('/rabbits', {
      method: 'POST',
      body: JSON.stringify({
        allowDuplicateTattoo,
        species: form.species,
        prefix: form.prefix,
        name: form.name,
        breederName: form.breederName,
        tattoo: form.tattoo,
        registrationNumber: form.registrationNumber,
        gcNumber: form.gcNumber,
        sex: form.sex,
        breed: form.breed,
        variety: form.variety,
        genotype: form.genotype,
        dob: form.dob || null,
        cage: form.cage,
        weightGrams,
        status: form.status,
        sireId: form.sireId || null,
        damId: form.damId || null,
        priceCents: null,
        isPublicForSale: false,
        isPedigreePublic: form.isPedigreePublic,
        notes: form.notes,
      }),
    })).catch((error: unknown) => {
      setTattooSaveError(error instanceof Error ? error.message : 'Could not save the animal. Please try again.');
      return null;
    });
    if (!saved) return;

    clearAnimalDraft();
    closeAnimalForm();
    load();
  }

  const pendingIncoming = transfers.incoming.filter((t) => t.status === 'pending');

  async function changeTransfer(transferId: string, action: 'cancel' | 'decline') {
    if (transferAction.current) return;
    if (!confirm(action === 'cancel' ? 'Revoke this pending pedigree transfer?' : 'Decline this incoming pedigree transfer?')) return;
    transferAction.current = transferId;
    setUpdatingTransfer(transferId);
    setTransferActionError('');
    try {
      await apiFetch(`/transfers/${transferId}/${action}`, { method: 'POST' });
      await load();
    } catch (error) {
      setTransferActionError(error instanceof Error ? error.message : 'Could not update this transfer.');
    } finally {
      transferAction.current = null;
      setUpdatingTransfer(null);
    }
  }

  function copyTransferLink(t: PedigreeTransfer) {
    navigator.clipboard.writeText(publicUrl(`/transfer/${t.transferToken}`));
    setCopiedTransferId(t.id);
    setTimeout(() => setCopiedTransferId(null), 2000);
  }

  const eligibleParents = allBreeders.filter((r) => (r.species || 'rabbit') === form.species);
  const bucks = eligibleParents.filter((r) => r.sex === 'buck');
  const does = eligibleParents.filter((r) => r.sex === 'doe');

  function openAddModal(species: Species) {
    restartAnimalForm(species);
    setPendingDraft(readNewAnimalDraft(draftKey));
    setShowNew(true);
  }

  const filtered = herd.items;

  const filteredRabbits = filtered.filter((r) => (r.species || 'rabbit') === 'rabbit');
  const filteredCavies = filtered.filter((r) => r.species === 'cavy');

  const showRabbitSection = speciesFilter !== 'cavy' && (herd.pages === 1 || filteredRabbits.length > 0);
  const showCavySection = speciesFilter !== 'rabbit' && (herd.pages === 1 || filteredCavies.length > 0);
  const caviesFirst = settings?.speciesMode === 'cavies';

  const renderAnimalCard = (r: Rabbit) => (
    <div key={r.id} className="flex min-w-0 gap-2">
      {batchMode && canSelectForBatch(r) && (
        <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-stone-300 bg-white">
          <input type="checkbox" checked={batchSelected.has(r.id)} disabled={batchSelected.size >= 50 && !batchSelected.has(r.id)}
            aria-label={`Select ${r.prefix ? `${r.prefix} ` : ''}${r.name}${r.tattoo ? ` (#${r.tattoo})` : ''}`}
            onChange={(event) => {
              const choice = event.currentTarget.checked;
              setBatchSelected((previous) => {
                const next = new Set(previous);
                if (choice && next.size < 50) next.add(r.id);
                if (!choice) next.delete(r.id);
                return next;
              });
            }}
            className="size-5 accent-[#1B4332]" />
        </label>
      )}
      <Link
      to={`/rabbits/${r.id}`}
      onClick={rememberHerdScroll}
      className={`group flex-1 self-stretch min-w-0 bg-white rounded-2xl border hover:shadow-md transition p-3.5 sm:p-4 flex gap-3 ${
        r.species === 'cavy'
          ? 'border-amber-200/80 hover:border-amber-600'
          : 'border-[#E5E2D8] hover:border-[#1B4332]'
      }`}
    >
      <div className="w-16 h-16 rounded-xl bg-stone-100 overflow-hidden shrink-0 flex items-center justify-center border border-stone-200">
        {r.photoUrl ? (
          <img src={apiUrl(r.photoUrl)} alt={r.name} className="w-full h-full object-cover" />
        ) : (
          <span className="text-2xl">
            {r.species === 'cavy' ? '🐹' : r.sex === 'buck' ? '♂️' : r.sex === 'doe' ? '♀️' : '🐇'}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-bold text-sm text-[#1C241E] group-hover:text-[#1B4332] truncate">
              {r.prefix ? `${r.prefix} ` : ''}
              {r.name}
            </div>
            <div className="text-xs text-stone-500 truncate">
              {r.breed || 'Unspecified'} • {r.variety || '—'}
            </div>
          </div>
          <span
            className={`shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
              r.sex === 'buck'
                ? 'bg-blue-100 text-blue-800'
                : r.sex === 'doe'
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-stone-100 text-stone-600'
            }`}
          >
            {r.species === 'cavy' ? '🐹 ' : ''}{formatSexLabel(r.sex, r.species)}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          {r.tattoo && (
            <span className="min-w-0 max-w-full [overflow-wrap:anywhere] font-mono bg-stone-100 text-stone-700 px-1.5 py-0.5 rounded">
              #{r.tattoo}
            </span>
          )}
          {r.cage && (
            <span className="min-w-0 max-w-full [overflow-wrap:anywhere] bg-stone-100 text-stone-600 px-1.5 py-0.5 rounded">Cage {r.cage}</span>
          )}
          {r.weightGrams ? (
            <span className="text-stone-600">{formatWeight(r.weightGrams, settings?.weightUnit)}</span>
          ) : null}
          {r.legsCount ? (
            <span className="inline-flex items-center gap-0.5 bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-semibold">
              <Award className="w-3 h-3" /> {r.legsCount}
            </span>
          ) : null}
          {r.status === 'for_sale' && (
            <span className="bg-emerald-100 text-emerald-800 font-semibold px-1.5 py-0.5 rounded">
              For Sale {r.priceCents ? formatCurrency(r.priceCents, settings?.currency) : ''}
            </span>
          )}
        </div>
      </div>
      </Link>
    </div>
  );

  const rabbitsSection = showRabbitSection ? (
    <section key="rabbits-section" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E5E2D8]">
        <div className="flex items-center gap-2">
          <span className="text-lg">🐇</span>
          <h2 className="font-bold text-base text-[#1C241E]">Rabbits</h2>
          <span className="px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332] text-xs font-bold">
            {filteredRabbits.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => openAddModal('rabbit')}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add Rabbit
        </button>
      </div>
      {filteredRabbits.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-8 text-center">
          <p className="text-stone-600 text-sm font-medium">No rabbits matching your filter.</p>
          <button
            type="button"
            onClick={() => openAddModal('rabbit')}
            className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Rabbit
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRabbits.map(renderAnimalCard)}
        </div>
      )}
    </section>
  ) : null;

  const caviesSection = showCavySection ? (
    <section key="cavies-section" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-200/80">
        <div className="flex items-center gap-2">
          <span className="text-lg">🐹</span>
          <h2 className="font-bold text-base text-[#1C241E]">Cavies (Guinea Pigs)</h2>
          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
            {filteredCavies.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => openAddModal('cavy')}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add Cavy
        </button>
      </div>
      {filteredCavies.length === 0 ? (
        <div className="bg-amber-50/40 rounded-2xl border border-amber-200/70 p-8 text-center">
          <p className="text-stone-600 text-sm font-medium">No cavies matching your filter.</p>
          <button
            type="button"
            onClick={() => openAddModal('cavy')}
            className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Cavy
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCavies.map(renderAnimalCard)}
        </div>
      )}
    </section>
  ) : null;

  return (
    <div className="space-y-5">
      {tattooConfirmationDialog}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Herd</h1>
          <p className="text-sm text-stone-600">
            {filteredRabbits.length} rabbit{filteredRabbits.length === 1 ? '' : 's'} • {filteredCavies.length} cav{filteredCavies.length === 1 ? 'y' : 'ies'} matching your filter
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={batchMode} onClick={() => {
            if (batchMode) setBatchSelected(new Set());
            setBatchMode(!batchMode);
          }} className="workspace-button">
            {batchMode ? 'Done selecting' : 'Select animals'}
          </button>
          <button
            onClick={() => updateParam('transfers', showTransfers ? '' : '1')}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border text-sm font-semibold shadow-xs cursor-pointer ${
              showTransfers || pendingIncoming.length > 0
                ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-950'
                : 'bg-white hover:bg-stone-50 border-[#E5E2D8] text-[#1C241E]'
            }`}
          >
            <ArrowRightLeft className="w-4 h-4 text-[#1B4332]" /> Pedigree Transfers
            {pendingIncoming.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-[#1C241E] text-[11px] font-extrabold">
                {pendingIncoming.length}
              </span>
            )}
          </button>
          <Link
            to="/ocr-import"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-stone-50 border border-[#E5E2D8] text-[#1C241E] text-sm font-semibold shadow-xs"
          >
            <ScanLine className="w-4 h-4 text-[#1B4332]" /> OCR Photo Import
          </Link>
          <button
            onClick={() => openAddModal('rabbit')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" /> Add Rabbit
          </button>
          <button
            onClick={() => openAddModal('cavy')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" /> Add Cavy
          </button>
        </div>
      </div>

      {activeDashboardHerd && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
        <span>Dashboard filter: active, junior, or for sale animals in your herd.</span>
        <button type="button" onClick={() => updateParam('dashboard', '')} className="workspace-button">Clear dashboard herd filter</button>
      </div>}
      <HerdBatchActions active={batchMode} selected={batchSelected} setSelected={setBatchSelected} visible={filtered}
        onChanged={() => { void load(); }} onClose={() => { setBatchMode(false); setBatchSelected(new Set()); }} />

      {/* Incoming Pending Pedigree Transfers Alert Banner */}
      {pendingIncoming.length > 0 && !showTransfers && (
        <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-200 text-amber-950 flex items-center justify-center shrink-0">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm text-amber-950">
                You have {pendingIncoming.length} incoming pedigree transfer{pendingIncoming.length > 1 ? 's' : ''} ready to claim!
              </div>
              <div className="text-xs text-amber-900">
                {pendingIncoming[0].sellerRabbitryName} sent you{' '}
                <strong>
                  {pendingIncoming[0].rabbitPrefix ? `${pendingIncoming[0].rabbitPrefix} ` : ''}
                  {pendingIncoming[0].rabbitName}
                </strong>{' '}
                with {pendingIncoming[0].ancestorsCount} pedigree ancestor{pendingIncoming[0].ancestorsCount === 1 ? '' : 's'}
                {pendingIncoming[0].photosCount > 0
                  ? ` & ${pendingIncoming[0].photosCount} growth photo${pendingIncoming[0].photosCount === 1 ? '' : 's'}`
                  : ''}.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={`/transfer/${pendingIncoming[0].transferToken}`}
              className="px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
            >
              Review &amp; Accept →
            </Link>
            <button
              onClick={() => updateParam('transfers', '1')}
              className="px-3 py-2 rounded-xl bg-white border border-amber-300 text-amber-950 text-xs font-semibold cursor-pointer"
            >
              View All
            </button>
          </div>
        </div>
      )}

      {/* Pedigree Transfers Drawer Panel (Incoming & Sent) */}
      {showTransfers && (
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-base text-[#1C241E] flex items-center gap-1.5">
                <ArrowRightLeft className="w-4 h-4 text-[#1B4332]" /> Pedigree Transfers
              </h2>
              <p className="text-xs text-stone-500">
                Accept incoming rabbits &amp; full lineages from sellers, or copy/manage transfer links for rabbits you&apos;ve sold.
              </p>
            </div>
            <button type="button" aria-label="Close pedigree transfers" onClick={() => updateParam('transfers', '')} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          {transferLoadFailed && (
            <p role="alert" className="text-xs text-red-700">Could not refresh pedigree transfers.{' '}
              <button type="button" className="font-semibold underline" onClick={() => void load().catch(() => {})}>Retry transfers</button>
            </p>
          )}
          {transferActionError && <p role="alert" className="text-xs text-red-700">{transferActionError}</p>}
          {!transfersLoaded && !transferLoadFailed && <p role="status" className="text-xs text-stone-600">Loading pedigree transfers…</p>}
          {transfersLoaded && <div className="grid md:grid-cols-2 gap-4">
            {/* Incoming */}
            <section aria-label="Incoming transfers" className="min-w-0 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Incoming ({incomingTransfers.length}{incomingFilter !== 'all' ? ` of ${transfers.incoming.length}` : ''})
              </h3>
              <TransferStatusFilter label="Filter incoming transfers by status" value={incomingFilter}
                onChange={(value) => updateParam('incomingStatus', value)} />
              {incomingTransfers.length === 0 ? (
                <div className="rounded-xl bg-stone-50 p-4 text-xs text-stone-500">
                  {incomingFilter === 'all' ? 'No incoming pedigree transfers yet.' : 'No incoming transfers match this status.'}
                </div>
              ) : (
                incomingTransfers.map((t) => (
                  <div key={t.id} className="rounded-xl border border-stone-200 p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 basis-[min(9rem,100%)] [overflow-wrap:anywhere]">
                        <div className="font-bold text-[#1C241E]">
                          {t.rabbitPrefix ? `${t.rabbitPrefix} ` : ''}{t.rabbitName}
                        </div>
                        <div className="text-stone-500">
                          From {t.sellerRabbitryName} • {t.ancestorsCount} ancestors
                          {t.photosCount > 0 ? ` • ${t.photosCount} photos` : ''}
                        </div>
                        <TransferDate value={t.createdAt} />
                      </div>
                      <span
                        className={`max-w-full rounded-full px-2 py-0.5 text-[10px] font-bold uppercase [overflow-wrap:anywhere] ${
                          t.status === 'pending'
                            ? 'bg-amber-100 text-amber-900'
                            : t.status === 'accepted'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {TRANSFER_STATUS_LABELS[t.status]}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/transfer/${t.transferToken}`}
                        className="inline-flex max-w-full min-w-0 items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B4332] text-white font-bold"
                      >
                        {t.status === 'pending' ? 'Review & Accept' : 'View Transfer'} <ExternalLink className="w-3 h-3" />
                      </Link>
                      {t.status === 'pending' && (
                        <button
                          type="button" disabled={updatingTransfer !== null} onClick={() => void changeTransfer(t.id, 'decline')}
                          className="px-2.5 py-1 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
                        >
                          Decline
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </section>

            {/* Sent */}
            <section aria-label="Sent transfers" className="min-w-0 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Sent ({sentTransfers.length}{sentFilter !== 'all' ? ` of ${transfers.sent.length}` : ''})
              </h3>
              <TransferStatusFilter label="Filter sent transfers by status" value={sentFilter}
                onChange={(value) => updateParam('sentStatus', value)} />
              {sentTransfers.length === 0 ? (
                <div className="rounded-xl bg-stone-50 p-4 text-xs text-stone-500">
                  {sentFilter === 'all' ? 'No outgoing transfers yet. Open any rabbit to start a transfer.' : 'No sent transfers match this status.'}
                </div>
              ) : (
                sentTransfers.map((t) => (
                  <div key={t.id} className="rounded-xl border border-stone-200 p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 basis-[min(9rem,100%)] [overflow-wrap:anywhere]">
                        <div className="font-bold text-[#1C241E]">
                          {t.rabbitPrefix ? `${t.rabbitPrefix} ` : ''}{t.rabbitName}
                        </div>
                        <div className="text-stone-500">
                          To {t.recipientRabbitryName || t.buyerName || t.buyerEmail || 'Shareable Link'} •{' '}
                          {t.ancestorsCount} ancestors
                          {t.photosCount > 0 ? ` • ${t.photosCount} photos` : ''}
                        </div>
                        <TransferDate value={t.createdAt} />
                      </div>
                      <span
                        className={`max-w-full rounded-full px-2 py-0.5 text-[10px] font-bold uppercase [overflow-wrap:anywhere] ${
                          t.status === 'pending'
                            ? 'bg-amber-100 text-amber-900'
                            : t.status === 'accepted'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {TRANSFER_STATUS_LABELS[t.status]}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {t.status === 'pending' && <button type="button"
                        onClick={() => copyTransferLink(t)}
                        className="inline-flex max-w-full min-w-0 items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EDF6F0] text-[#1B4332] font-bold cursor-pointer"
                      >
                        {copiedTransferId === t.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedTransferId === t.id ? 'Copied!' : 'Copy Claim Link'}
                      </button>}
                      <Link
                        to={`/transfer/${t.transferToken}`}
                        className="inline-flex max-w-full min-w-0 items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50"
                      >
                        Open <ExternalLink className="w-3 h-3" />
                      </Link>
                      {t.status === 'pending' && (
                        <button
                          type="button" disabled={updatingTransfer !== null} onClick={() => void changeTransfer(t.id, 'cancel')}
                          className="px-2.5 py-1 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </section>
          </div>}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            maxLength={120}
            onChange={(e) => updateParam('q', e.target.value)}
            placeholder="Search name, tattoo, breed, variety, cage..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
          />
        </div>
        {(settings?.speciesMode === 'both' || speciesFilter !== 'all' || herd.hasCavies) && (
          <select
            aria-label="Filter by species"
            value={speciesFilter}
            onChange={(e) => updateParam('species', e.target.value)}
            className="max-w-full min-w-0 px-3 py-2 rounded-xl border border-stone-200 text-sm bg-white font-medium"
          >
            <option value="all">All Species</option>
            <option value="rabbit">🐇 Rabbits</option>
            <option value="cavy">🐹 Cavies</option>
          </select>
        )}
        <select
          aria-label="Filter by sex"
          value={sex}
          onChange={(e) => updateParam('sex', e.target.value)}
          className="max-w-full min-w-0 px-3 py-2 rounded-xl border border-stone-200 text-sm bg-white"
        >
          <option value="all">All Sexes</option>
          <option value="buck">{terms.maleLabel}s (Male)</option>
          <option value="doe">{terms.femaleLabel}s (Female)</option>
        </select>
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => updateParam('status', e.target.value)}
          className="max-w-full min-w-0 px-3 py-2 rounded-xl border border-stone-200 text-sm bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Breeder</option>
          <option value="junior">Junior / Keeper</option>
          <option value="for_sale">For Sale</option>
          <option value="sold">Sold</option>
          <option value="butchered">Butchered</option>
          <option value="archived">Archived</option>
        </select>
        <label className="flex items-center gap-2 text-xs font-medium text-stone-600">
          Sort by
          <select value={sort} onChange={(e) => chooseSort(e.target.value)}
            className="max-w-full min-w-0 px-3 py-2 rounded-xl border border-stone-200 text-sm bg-white">
            <option value="name">Name</option>
            <option value="tattoo">Tattoo</option>
            <option value="age">Age (oldest first)</option>
            <option value="cage">Cage</option>
          </select>
        </label>
        <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 cursor-pointer">
          <input
            type="checkbox"
            checked={includeExternal}
            disabled={activeDashboardHerd}
            onChange={(e) => updateParam('includeExternal', e.target.checked ? 'true' : '')}
            className="accent-[#1B4332]"
          />
          Show pedigree-only ancestors
        </label>
      </div>

      {/* Distinct Rabbits & Cavies Sections on the Same Herd Page */}
      {loading ? (
        <div role="status" className="py-12 text-center text-stone-500 text-sm">Loading herd...</div>
      ) : herdError ? (
        <p role="alert" className="text-sm text-red-700">{herdError}{' '}
          <button type="button" className="font-semibold underline" onClick={() => void load()}>Retry Herd</button>
        </p>
      ) : (
        <div className="space-y-8">
          <p role="status" className="text-sm text-stone-600">Showing {herd.items.length} of {herd.total} animals</p>
          {caviesFirst ? (
            <>
              {caviesSection}
              {rabbitsSection}
            </>
          ) : (
            <>
              {rabbitsSection}
              {caviesSection}
            </>
          )}
          {herd.pages > 1 && (
            <nav aria-label="Herd pagination" className="flex flex-wrap items-center justify-center gap-3">
              <button type="button" className="workspace-button" disabled={herd.page === 1}
                onClick={() => updateParam('page', String(herd.page - 1))}>Previous page</button>
              <span className="text-sm text-stone-700">Page {herd.page} of {herd.pages}</span>
              <button type="button" className="workspace-button" disabled={herd.page === herd.pages}
                onClick={() => updateParam('page', String(herd.page + 1))}>Next page</button>
            </nav>
          )}
        </div>
      )}

      {/* Create Rabbit Modal */}
      {showNew && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-xl border border-[#E5E2D8]">
            <div className="sticky top-0 bg-white px-6 py-4 border-b border-stone-200 flex items-center justify-between">
              <h2 className="font-bold text-lg text-[#1C241E]">
                Add New {form.species === 'cavy' ? 'Cavy (Guinea Pig)' : 'Rabbit'}
              </h2>
              <button
                onClick={closeAnimalForm}
                aria-label={formDirty ? 'Close and keep animal draft' : 'Close new animal form'}
                className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {draftStorageFailed && <p role="alert" className="px-6 pt-3 text-sm text-red-700">This browser could not update the saved draft. Keep the form open to avoid losing edits.</p>}
            {pendingDraft ? (
              <div className="p-6 space-y-3">
                <p role="status" className="text-sm font-semibold">You have an unsaved animal draft on this device.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={restoreAnimalDraft} className="workspace-button workspace-button-primary">Restore draft</button>
                  <button type="button" onClick={clearAnimalDraft} className="workspace-button">Discard draft</button>
                </div>
              </div>
            ) : <form onSubmit={handleCreate} className="p-6 space-y-4">
              {tattooSaveError && <p role="alert" className="text-sm text-red-700">{tattooSaveError}</p>}
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'rabbit', label: '🐇 Rabbit', defaultBreed: 'Holland Lop' },
                  { id: 'cavy', label: '🐹 Cavy (Guinea Pig)', defaultBreed: 'American' },
                ].map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        species: sp.id as Species,
                        sireId: f.species === sp.id ? f.sireId : '',
                        damId: f.species === sp.id ? f.damId : '',
                        breed:
                          sp.id === 'cavy' && ARBA_BREEDS.includes(f.breed) && !ARBA_CAVY_BREEDS.includes(f.breed)
                            ? sp.defaultBreed
                            : sp.id === 'rabbit' && ARBA_CAVY_BREEDS.includes(f.breed) && !ARBA_BREEDS.includes(f.breed)
                              ? sp.defaultBreed
                              : f.breed,
                      }))
                    }
                    className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                      form.species === sp.id
                        ? 'bg-[#1B4332] text-white border-[#1B4332]'
                        : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Prefix</label>
                  <input
                    value={form.prefix}
                    onChange={(e) => setForm({ ...form, prefix: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Name *</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={form.species === 'cavy' ? 'e.g. Pippin' : 'e.g. Clover'}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    {form.species === 'cavy' ? 'ARBA Ear Tag #' : 'Ear Tattoo / ID'}
                  </label>
                  <input
                    value={form.tattoo}
                    onChange={(e) => setForm({ ...form, tattoo: e.target.value })}
                    placeholder={form.species === 'cavy' ? 'e.g. CV104' : 'e.g. MB08'}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Breeder Name / Rabbitry (shown on pedigree)</label>
                <input
                  value={form.breederName}
                  onChange={(e) => setForm({ ...form, breederName: e.target.value })}
                  placeholder={settings?.name || 'e.g. Meadowbrook Rabbitry'}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Sex</label>
                  <select
                    value={form.sex}
                    onChange={(e) => setForm({ ...form, sex: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="doe">{form.species === 'cavy' ? 'Sow (Female)' : 'Doe (Female)'}</option>
                    <option value="buck">{form.species === 'cavy' ? 'Boar (Male)' : 'Buck (Male)'}</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Breed</label>
                  <input
                    list="arba-breeds"
                    value={form.breed}
                    onChange={(e) => setForm({ ...form, breed: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                  <datalist id="arba-breeds">
                    {getBreedsForSpecies(form.species).map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={form.dob}
                    onChange={(e) => setForm({ ...form, dob: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Cage #</label>
                  <input
                    value={form.cage}
                    onChange={(e) => setForm({ ...form, cage: e.target.value })}
                    placeholder="A-05"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>

              <VarietyGenotypeFields
                species={form.species}
                variety={form.variety}
                genotype={form.genotype}
                genotypeError={genotypeError}
                onChange={({ variety, genotype }) => {
                  setForm((prev) => ({ ...prev, variety, genotype }));
                  if (genotype.trim()) setGenotypeError('');
                }}
              />

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Weight (lbs)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.weightLbs}
                    onChange={(e) => setForm({ ...form, weightLbs: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Weight (oz)</label>
                  <input
                    type="number"
                    min="0"
                    max="15.9"
                    step="0.1"
                    value={form.weightOz}
                    onChange={(e) => setForm({ ...form, weightOz: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="active">Active Breeder</option>
                    <option value="junior">Junior / Keeper</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {parentError && <p role="alert" className="sm:col-span-2 text-sm text-red-700">{parentError}{' '}
                  <button type="button" className="font-semibold underline" onClick={() => setParentRetry((n) => n + 1)}>Retry parent choices</button>
                </p>}
                <ParentChoice key={`sire-${form.species}`} label="Sire (Father)" value={form.sireId}
                  choices={bucks} onChange={(sireId) => setForm((f) => ({ ...f, sireId }))} />
                <ParentChoice key={`dam-${form.species}`} label="Dam (Mother)" value={form.damId}
                  choices={does} onChange={(damId) => setForm((f) => ({ ...f, damId }))} />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Type, temperament, coat density, ear carriage..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={form.isPedigreePublic}
                  onChange={(e) => setForm({ ...form, isPedigreePublic: e.target.checked })}
                  className="accent-[#1B4332]"
                />
                Allow public pedigree sharing (uncheck to keep this {form.species === 'cavy' ? "cavy's" : "rabbit's"} pedigree Private)
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeAnimalForm}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-sm font-medium cursor-pointer"
                >
                  {formDirty ? 'Keep draft and close' : 'Cancel'}
                </button>
                {formDirty && <button type="button" className="workspace-button" onClick={() => { if (clearAnimalDraft()) closeAnimalForm(); }}>Discard draft</button>}
                <button
                  type="submit"
                  className={`px-5 py-2 rounded-xl text-white text-sm font-semibold cursor-pointer ${
                    form.species === 'cavy'
                      ? 'bg-amber-700 hover:bg-amber-800'
                      : 'bg-[#1B4332] hover:bg-[#2D6A4F]'
                  }`}
                >
                  {form.species === 'cavy' ? 'Save Cavy' : 'Save Rabbit'}
                </button>
              </div>
            </form>}
          </div>
        </div>
      )}
    </div>
  );
}

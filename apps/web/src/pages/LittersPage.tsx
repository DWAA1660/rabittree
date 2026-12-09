import { localDateKey } from '@rabbittree/shared';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Baby, Plus, X } from 'lucide-react';
import { addDays, getSpeciesTerms, type BreedChainTemplate, type Litter, type Rabbit, type Species } from '@rabbittree/shared';
import { ApiError, apiFetch, discardOfflineWrite, getOfflineQueue, isOfflineQueued, type OfflineQueuedResult } from '../lib/api';
import { useAuth } from '../context/AuthContext';

type LoadingPhase = 'loading' | 'ready' | 'error';

function useLitterResource<T>(path: string) {
  const [state, setState] = useState<{ path: string; phase: LoadingPhase; items: T[] }>({
    path, phase: 'loading', items: [],
  });
  const request = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    request.current?.abort();
    const next = new AbortController();
    request.current = next;
    setState((previous) => ({ path, phase: 'loading', items: previous.path === path ? previous.items : [] }));
    try {
      const items = await apiFetch<T[]>(path, { signal: next.signal });
      if (!next.signal.aborted) setState({ path, phase: 'ready', items });
    } catch {
      if (!next.signal.aborted) setState((previous) => ({ ...previous, phase: 'error' }));
    }
  }, [path]);
  useEffect(() => {
    void reload();
    return () => request.current?.abort();
  }, [reload]);
  return state.path === path ? { ...state, reload } : { phase: 'loading' as const, items: [] as T[], reload };
}

function ResourceNotice({ phase, subject, stale, reload }: {
  phase: LoadingPhase; subject: string; stale: boolean; reload: () => Promise<void>;
}) {
  if (phase === 'ready') return null;
  return phase === 'loading'
    ? <p role="status" className="text-sm text-stone-600">Loading {subject}…</p>
    : <div className="rounded-xl border border-amber-200 p-2 text-sm">
        <p role="alert">Could not load {subject}.{stale ? ' Showing the last loaded results.' : ''}</p>
        <button type="button" className="workspace-button mt-1" onClick={() => void reload()}>Retry {subject}</button>
      </div>;
}

function parentAvailable(animal: Rabbit | undefined) {
  return Boolean(animal && ['active', 'junior', 'for_sale'].includes(animal.status));
}

function parentChoiceLabel(animal: Rabbit) {
  const name = [animal.prefix, animal.name].filter(Boolean).join(' ');
  const tattoo = animal.tattoo ? ` (${animal.tattoo})` : '';
  const status = animal.status.replaceAll('_', ' ');
  return `${name}${tattoo}${parentAvailable(animal) ? '' : ` · ${status} (unavailable)`}`;
}

export function LittersPage() {
  const { settings } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedStatus = searchParams.get('status');
  const statusFilter = requestedStatus && ['active', 'bred', 'palpated', 'kindled', 'weaned', 'missed', 'archived'].includes(requestedStatus) ? requestedStatus : 'all';
  function setStatusFilter(status: string) {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      if (status === 'all') next.delete('status');
      else next.set('status', status);
      return next;
    });
  }
  const litterList = useLitterResource<Litter>(`/litters?status=${statusFilter === 'active' ? 'all' : statusFilter}`);
  const herd = useLitterResource<Rabbit>('/rabbits');
  const templates = useLitterResource<BreedChainTemplate>('/breed-chains');
  const litters = statusFilter === 'active'
    ? litterList.items.filter(litter => ['bred', 'palpated', 'kindled'].includes(litter.status))
    : litterList.items;
  const { items: rabbits } = herd;
  const { items: chains } = templates;
  const [showNew, setShowNew] = useState(searchParams.get('new') === '1');
  const [banner, setBanner] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const saveInFlight = useRef(false);

  const rememberedParents = useRef<Partial<Record<Species, { sireId: string; damId: string }>>>({});
  const [parentNotice, setParentNotice] = useState('');

  const defaultSpecies: Species = settings?.speciesMode === 'cavies' ? 'cavy' : 'rabbit';
  const terms = getSpeciesTerms(settings?.speciesMode);

  const [form, setForm] = useState({
    species: defaultSpecies as Species,
    sireId: '',
    damId: '',
    bredDate: localDateKey(undefined, settings?.timeZone ?? undefined),
    fallOffs: 2,
    cage: '',
    chainTemplateId: '',
    notes: '',
  });

  useEffect(() => {
    const def = chains.find((c) => c.isDefault) || chains[0];
    if (def) setForm((f) => f.chainTemplateId ? f : { ...f, chainTemplateId: def.id });
  }, [chains]);

  function chooseSpecies(next: Species) {
    if (next === form.species) return;
    rememberedParents.current[form.species] = { sireId: form.sireId, damId: form.damId };
    const previous = rememberedParents.current[next];
    function restore(id: string | undefined, sex: Rabbit['sex']) {
      return id && parentAvailable(rabbits.find((animal) => animal.id === id && animal.species === next && animal.sex === sex)) ? id : '';
    }
    const sireId = restore(previous?.sireId, 'buck');
    const damId = restore(previous?.damId, 'doe');
    const matchingChain = next === 'cavy' ? chains.find((c) => c.name.toLowerCase().includes('cavy'))
      : chains.find((c) => c.isDefault && !c.name.toLowerCase().includes('cavy')) || chains[0];
    setForm((current) => ({ ...current, species: next, sireId, damId, chainTemplateId: matchingChain?.id ?? current.chainTemplateId }));
    if (!sireId || !damId) {
      setParentNotice(!sireId && !damId ? 'Choose a sire and dam for the selected species.' :
        !sireId ? 'Choose a replacement sire for the selected species.' : 'Choose a replacement dam for the selected species.');
    } else {
      setParentNotice('Your previously selected parents for this species were restored.');
    }
  }

  function closeBreedingForm() {
    if (saveInFlight.current) return;
    setSaveError('');
    setShowNew(false);
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete('new');
      return next;
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    // Lock immediately, before React has rendered the disabled form.
    if (saveInFlight.current || (herd.phase !== 'ready' && !rabbits.length)) return;
    const validParent = (id: string, sex: Rabbit['sex']) =>
      parentAvailable(rabbits.find((animal) => animal.id === id && animal.species === form.species && animal.sex === sex));
    if (!validParent(form.sireId, 'buck') || !validParent(form.damId, 'doe')) {
      setParentNotice('Select available parents of the matching species before recording breeding.');
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    setSaveError('');
    const body = JSON.stringify({
      species: form.species,
      sireId: form.sireId || null,
      damId: form.damId || null,
      bredDate: form.bredDate,
      fallOffs: Number(form.fallOffs),
      cage: form.cage,
      chainTemplateId: form.chainTemplateId || null,
      notes: form.notes,
    });
    const existingIds = new Set(getOfflineQueue().map((write) => write.id));
    let res: { litter: Litter; generatedTasksCount: number } | OfflineQueuedResult;
    try {
      res = await apiFetch('/litters', { method: 'POST', body });
      if (isOfflineQueued(res)) {
        const failureId = res.id;
        const failed = getOfflineQueue().find((write) => write.id === failureId)?.failure;
        if (failed) {
          setSaveError(failed);
          return;
        }
      }
    } catch (error) {
      const rejection = error instanceof ApiError ? error.responseBody : null;
      if (error instanceof ApiError && error.status === 400 && error.message === 'Invalid litter data' &&
          rejection && typeof rejection === 'object' && 'details' in rejection &&
          rejection.details && typeof rejection.details === 'object' &&
          'fieldErrors' in rejection.details && 'formErrors' in rejection.details) {
        // The litter route reports schema validation before writing anything.
        // Retain the form draft, but don't keep two ways to retry this rejection.
        const rejected = getOfflineQueue().find((write) => (
          !existingIds.has(write.id) && write.path === '/litters' &&
          write.method === 'POST' && write.body === body && write.failure
        ));
        if (rejected) {
          try { discardOfflineWrite(rejected.id); }
          catch { /* Preserve the rejected outbox entry if storage is unavailable. */ }
        }
      }
      setSaveError(error instanceof Error ? `Could not record breeding: ${error.message}` : 'Could not record breeding. Try again.');
      return;
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
    closeBreedingForm();
    const confirmation = isOfflineQueued(res)
      ? '' // The outbox tracks queued creations through confirmation.
      : `Litter ${res.litter.code} created with ${res.generatedTasksCount} automated Breed Chain task${res.generatedTasksCount === 1 ? '' : 's'}!`;
    setBanner(confirmation);
    void litterList.reload();
  }

  const bucks = rabbits.filter((r) => r.sex === 'buck' && (form.species ? r.species === form.species : true));
  const does = rabbits.filter((r) => r.sex === 'doe' && (form.species ? r.species === form.species : true));
  const formTerms = getSpeciesTerms(form.species);
  const projectedDue = form.bredDate ? addDays(form.bredDate, form.species === 'cavy' ? 68 : 31) : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">
            Litters &amp; {settings?.speciesMode === 'cavies' ? 'Pups' : 'Breedings'}
          </h1>
          <p className="text-sm text-stone-600">
            Track conception, gestation ({terms.gestationDays}-day{settings?.speciesMode === 'both' ? ' rabbit / 68-day cavy' : ''}), {terms.offspringPlural.toLowerCase()} growth curves, and promotions.
          </p>
        </div>
        <button
          onClick={() => setShowNew(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Record Breeding
        </button>
      </div>

      {banner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-medium flex justify-between items-center">
          <span>{banner}</span>
          <button onClick={() => setBanner('')} className="text-emerald-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {statusFilter === 'active' && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
        <span>Dashboard filter: bred, palpated, or kindled litters.</span>
        <button type="button" onClick={() => setStatusFilter('all')} className="workspace-button">Clear dashboard litters filter</button>
      </div>}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {['all', 'active', 'bred', 'palpated', 'kindled', 'weaned', 'missed', 'archived'].map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize cursor-pointer ${
              statusFilter === st ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <ResourceNotice phase={litterList.phase} subject="litters" stale={Boolean(litters.length)} reload={litterList.reload} />
      {litters.length === 0 ? (litterList.phase === 'ready' ? (
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center">
          <Baby className="w-10 h-10 text-stone-300 mx-auto mb-2" />
          <p className="text-stone-600 font-medium">No litters in this view yet.</p>
        </div>
      ) : null) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {litters.map((l) => (
            <Link
              key={l.id}
              to={`/litters/${l.id}`}
              className="bg-white rounded-2xl border border-[#E5E2D8] hover:border-[#1B4332] hover:shadow-md transition p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-base text-[#1C241E]">
                  {l.species === 'cavy' ? '🐹 ' : ''}{l.code}
                </span>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {l.palpationResult === 'positive' && (
                    <span className="text-[10.5px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                      Palpation: Positive
                    </span>
                  )}
                  {l.palpationResult === 'negative' && (
                    <span className="text-[10.5px] font-bold uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                      Palpation: Negative
                    </span>
                  )}
                  <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#D8F3DC] text-[#1B4332]">
                    {l.status}
                  </span>
                </div>
              </div>
              <div className="text-sm font-medium text-stone-700">
                <span className="text-blue-700">
                  {l.sireNameSnapshot || (l.species === 'cavy' ? 'Unknown Boar' : 'Unknown Buck')}
                </span>{' '}
                ×{' '}
                <span className="text-rose-700">
                  {l.damNameSnapshot || (l.species === 'cavy' ? 'Unknown Sow' : 'Unknown Doe')}
                </span>
              </div>
              <div className="text-xs text-stone-500">
                {l.breed || 'Mixed'} {l.cage ? `• Cage ${l.cage}` : ''}
              </div>
              <div className="pt-2 border-t border-stone-100 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <div className="text-stone-400">Bred</div>
                  <div className="font-semibold text-stone-800">{l.bredDate}</div>
                </div>
                <div>
                  <div className="text-stone-400">
                    {l.kindleDate ? (l.species === 'cavy' ? 'Birthed' : 'Kindled') : 'Due Date'}
                  </div>
                  <div className="font-semibold text-stone-800">{l.kindleDate || l.expectedDueDate || '—'}</div>
                </div>
                <div>
                  <div className="text-stone-400">{l.species === 'cavy' ? 'Pups' : 'Kits'}</div>
                  <div className="font-semibold text-stone-800">
                    {l.kindleDate ? `${l.aliveCount ?? l.bornAlive} alive` : `${l.fallOffs} matings`}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* New Breeding Modal */}
      {showNew && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold text-lg text-[#1C241E]">Record Breeding & Start Breed Chain</h2>
              <button
                onClick={closeBreedingForm}
                type="button"
                aria-label="Close breeding form"
                disabled={saving}
                className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5">
              {saveError && <p role="alert" className="text-sm text-red-800">{saveError}</p>}
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'rabbit', label: '🐇 Rabbit (31-day gestation)' },
                  { id: 'cavy', label: '🐹 Cavy (68-day gestation)' },
                ].map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    disabled={saving}
                    aria-pressed={form.species === sp.id}
                    onClick={() => chooseSpecies(sp.id as Species)}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                      form.species === sp.id
                        ? 'bg-[#1B4332] text-white border-[#1B4332]'
                        : 'bg-white text-stone-700 border-stone-300'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
              <ResourceNotice phase={herd.phase} subject="parent choices" stale={Boolean(rabbits.length)} reload={herd.reload} />
              {parentNotice && <p role="status" className="text-sm text-stone-700">{parentNotice}</p>}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="breeding-sire" className="block text-xs font-semibold text-blue-700 mb-1">
                    Sire ({formTerms.maleLabel})
                  </label>
                  <select
                    required
                    disabled={saving}
                    id="breeding-sire"
                    value={form.sireId}
                    onChange={(e) => { setParentNotice(''); setForm({ ...form, sireId: e.target.value }); }}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="">Select {formTerms.maleLabel.toLowerCase()}...</option>
                    {bucks.map((b) => (
                      <option key={b.id} value={b.id} disabled={!parentAvailable(b)}>{parentChoiceLabel(b)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="breeding-dam" className="block text-xs font-semibold text-rose-700 mb-1">
                    Dam ({formTerms.femaleLabel})
                  </label>
                  <select
                    required
                    disabled={saving}
                    id="breeding-dam"
                    value={form.damId}
                    onChange={(e) => { setParentNotice(''); setForm({ ...form, damId: e.target.value }); }}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="">Select {formTerms.femaleLabel.toLowerCase()}...</option>
                    {does.map((d) => (
                      <option key={d.id} value={d.id} disabled={!parentAvailable(d)}>{parentChoiceLabel(d)}</option>
                    ))}
                  </select>
                </div>
              </div>
              {projectedDue && (
                <div className="text-xs px-3 py-2 rounded-xl bg-[#EDF6F0] text-[#1B4332] font-medium">
                  Estimated {form.species === 'cavy' ? 'farrowing / birth' : 'kindling'} date ({formTerms.gestationDays} days):{' '}
                  <strong>{projectedDue}</strong>
                </div>
              )}

              {form.species === 'cavy' && (
                <div className="text-xs px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
                  🐹 <strong>Cavy Pairing Note:</strong> Cavies do not have fall-offs or palpation — sows are placed in the boar&apos;s cage for 1–2 days (or longer for harem breeding), with a ~68-day gestation.
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    {form.species === 'cavy' ? "Placed in Boar's Cage" : 'Bred Date'}
                  </label>
                  <input
                    type="date"
                    required
                    disabled={saving}
                    value={form.bredDate}
                    onChange={(e) => setForm({ ...form, bredDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    {form.species === 'cavy' ? 'Days with Boar' : 'Fall-offs'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={form.species === 'cavy' ? '30' : '10'}
                    disabled={saving}
                    value={form.fallOffs}
                    onChange={(e) => setForm({ ...form, fallOffs: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Cage #</label>
                  <input
                    disabled={saving}
                    value={form.cage}
                    onChange={(e) => setForm({ ...form, cage: e.target.value })}
                    placeholder={form.species === 'cavy' ? "Boar's or sow's cage" : 'Auto from doe'}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>

              <ResourceNotice phase={templates.phase} subject="breed chain templates" stale={Boolean(chains.length)} reload={templates.reload} />
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Automated Breed Chain</label>
                <select
                  disabled={saving}
                  value={form.chainTemplateId || 'none'}
                  onChange={(e) => setForm({ ...form, chainTemplateId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                >
                  {chains.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.steps.length} scheduled milestones)
                    </option>
                  ))}
                  <option value="none">No automated tasks</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  disabled={saving}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Receptivity, breeding notes..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeBreedingForm}
                  disabled={saving}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || (herd.phase !== 'ready' && !rabbits.length)}
                  className="px-5 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? 'Recording breeding…' : 'Record Breeding'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import { EditAnimalParentChoice } from '../components/EditAnimalParentChoice';
import { localDateKey } from '@rabbittree/shared';
import { publicUrl } from '../lib/publicUrl';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ArrowRightLeft,
  Award,
  Camera,
  Copy,
  Download,
  Globe,
  Lock,
  Pencil,
  Scale,
  Truck,
  ScanLine,
  Trash2,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ARBA_BREEDS,
  ARBA_CAVY_BREEDS,
  formatCurrency,
  formatRabbitAge,
  formatSexLabel,
  formatWeight,
  getBreedsForSpecies,
  gramsToLbsOz,
  lbsOzToGrams,
  lookupCavyVariety,
  lookupRabbitVariety,
  type HealthRecord,
  type Litter,
  type PedigreeAnalysis,
  type PedigreeNode,
  type PelletLog,
  type PelletUnit,
  type Rabbit,
  type RabbitPhoto,
  type ShowRecord,
  type Species,
  type WeightLog,
} from '@rabbittree/shared';
import { ApiError, apiFetch, apiUrl } from '../lib/api';
import { useTattooConfirmation } from '../components/TattooConfirmation';
import { useAuth } from '../context/AuthContext';
import { getOfflineQueue, getOfflineSavedWrites, isOfflineQueued, subscribeOfflineQueue } from '../lib/api';
import { PedigreeCertificate } from '../components/PedigreeCertificate';
import { SellTransferModal } from '../components/SellTransferModal';
import { RabbitPhotoLog } from '../components/RabbitPhotoLog';
import { RabbitRoutePinsEditor } from '../components/RabbitRoutePinsEditor';
import { VarietyGenotypeFields } from '../components/VarietyGenotypeFields';

interface RabbitDetailPayload {
  rabbit: Rabbit;
  weights: WeightLog[];
  pelletLogs?: PelletLog[];
  litters: Litter[];
  health: HealthRecord[];
  shows: ShowRecord[];
  offspring: Rabbit[];
  photos: RabbitPhoto[];
  financials: { incomeCents: number; expenseCents: number; netCents: number };
}

function OffspringDirectory({ offspring }: { offspring: Rabbit[] }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'recent' | 'oldest'>('recent');
  const headingId = React.useId();
  const search = query.trim().toLocaleLowerCase();
  const visible = offspring.filter((animal) => [animal.name, animal.prefix, animal.tattoo, `${animal.prefix || ''} ${animal.name}`]
    .some((value) => value?.toLocaleLowerCase().includes(search)))
    .sort((a, b) => {
      if (!a.dob && b.dob) return 1;
      if (a.dob && !b.dob) return -1;
      return ((a.dob || '').localeCompare(b.dob || '') * (sort === 'recent' ? -1 : 1))
        || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
    });
  return (
    <section aria-labelledby={headingId} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3">
      <h2 id={headingId} className="font-bold text-base">Registered Offspring ({offspring.length})</h2>
      {offspring.length === 0 ? (
        <p className="text-sm text-stone-500">No promoted offspring in herd yet.</p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs font-semibold">Search offspring
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder="Name or tattoo" className="mt-1 block w-full rounded-lg border border-stone-300 p-2" />
            </label>
            <label className="text-xs font-semibold">Sort offspring
              <select value={sort} onChange={(e) => setSort(e.target.value as 'recent' | 'oldest')}
                className="mt-1 block w-full rounded-lg border border-stone-300 p-2">
                <option value="recent">Newest birth first</option><option value="oldest">Oldest birth first</option>
              </select>
            </label>
          </div>
          <p role="status" className="text-xs text-stone-600">{visible.length} of {offspring.length} shown</p>
          {visible.length === 0 ? <div className="text-sm">
            <p>No offspring match this search.</p>
            <button type="button" className="workspace-button mt-2" onClick={() => setQuery('')}>Clear offspring search</button>
          </div> : (
            <ul className="space-y-2">
              {visible.map((o) => <li key={o.id}>
                <Link to={`/rabbits/${o.id}`}
                  className="flex items-center justify-between p-3 rounded-xl border border-stone-200 hover:border-[#1B4332]">
                  <div>
                    <div className="font-semibold text-sm">{o.prefix ? `${o.prefix} ` : ''}{o.name}</div>
                    <div className="text-xs text-stone-500">{o.variety || o.breed} • {o.dob || '—'}</div>
                  </div>
                  <span className="text-xs font-mono bg-stone-100 px-2 py-0.5 rounded">{o.tattoo || '—'}</span>
                </Link>
              </li>)}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

export function RabbitDetailPage() {
  const { id } = useParams();
  return <RabbitProfile key={id} id={id} />;
}

const PROFILE_PHOTO_TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
};
const PROFILE_PHOTO_ACCEPT = [...new Set(Object.values(PROFILE_PHOTO_TYPES))].join(',');
const PROFILE_PHOTO_MAX_BYTES = 8 * 1024 * 1024;

function RabbitProfile({ id }: { id?: string }) {
  const navigate = useNavigate();
  const { settings } = useAuth();
  const { saveWithTattooConfirmation, tattooConfirmationDialog } = useTattooConfirmation();
  const [tattooSaveError, setTattooSaveError] = useState('');
  const [data, setData] = useState<RabbitDetailPayload | null>(null);
  const [profileState, setProfileState] = useState<'loading' | 'ready' | 'missing' | 'unavailable'>('loading');
  const [relatedError, setRelatedError] = useState(false);
  const [herdUnavailable, setHerdUnavailable] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const [pedigree, setPedigree] = useState<{ tree: PedigreeNode; analysis: PedigreeAnalysis; shareToken: string } | null>(null);
  const [generations, setGenerations] = useState(4);
  const [tab, setTab] = useState<'overview' | 'pedigree' | 'photos' | 'weights' | 'litters' | 'records'>('overview');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [pedigreeShareTarget, setPedigreeShareTarget] = useState<{ rabbitId: string; makePublic: boolean } | null>(null);
  const [pedigreeShareSaving, setPedigreeShareSaving] = useState(false);
  const [pedigreeShareError, setPedigreeShareError] = useState('');
  const [pedigreeShareStatus, setPedigreeShareStatus] = useState('');
  const [pedigreeCopy, setPedigreeCopy] = useState<'idle' | 'copying' | 'copied' | 'manual'>('idle');
  const pedigreeCopySequence = React.useRef(0);
  const pedigreeShareRequest = React.useRef<AbortController | null>(null);
  const pedigreeShareDialog = React.useRef<HTMLDialogElement>(null);
  const pedigreeShareTrigger = React.useRef<HTMLButtonElement>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoUploadError, setPhotoUploadError] = useState('');
  const [photoPreviewInvalid, setPhotoPreviewInvalid] = useState(false);
  const [photoProgress, setPhotoProgress] = useState<'idle' | 'uploading' | 'saved'>('idle');
  const photoRequestRef = useRef<AbortController | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => photoRequestRef.current?.abort(), []);
  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview('');
      return;
    }
    const preview = URL.createObjectURL(photoFile);
    setPhotoPreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [photoFile]);

  // Weight modal / edit state
  const [weightLbs, setWeightLbs] = useState('');
  const [weightOz, setWeightOz] = useState('');
  const [weightDate, setWeightDate] = useState(localDateKey(undefined, settings?.timeZone ?? undefined));
  const [weightNote, setWeightNote] = useState('');
  const [editingWeightId, setEditingWeightId] = useState<string | null>(null);
  const [savingWeight, setSavingWeight] = useState(false);
  const [weightSaveError, setWeightSaveError] = useState('');
  const [weightSaveStatus, setWeightSaveStatus] = useState('');
  const [queuedWeight, setQueuedWeight] = useState<{ id: string; signature: string } | null>(null);
  const weightSubmitPending = useRef(false);
  const weightProfileMounted = useRef(false);
  const weightFieldId = React.useId();
  const weightGrams = lbsOzToGrams(Number(weightLbs || 0), Number(weightOz || 0));
  const weightBody = JSON.stringify({ weightGrams, recordedAt: weightDate, notes: weightNote });
  const weightPath = `/rabbits/${encodeURIComponent(id || '')}/weights${editingWeightId ? '/' + encodeURIComponent(editingWeightId) : ''}`;
  const weightMethod = editingWeightId ? 'PUT' : 'POST';
  const weightSignature = JSON.stringify([weightPath, weightMethod, weightBody]);
  const sameQueuedWeight = queuedWeight?.signature === weightSignature;

  useEffect(() => {
    weightProfileMounted.current = true;
    return () => { weightProfileMounted.current = false; };
  }, []);

  const [weightDeleteTarget, setWeightDeleteTarget] = useState<WeightLog | null>(null);
  const [weightDeleteError, setWeightDeleteError] = useState('');
  const [weightDeleting, setWeightDeleting] = useState(false);
  const [weightDeleteStatus, setWeightDeleteStatus] = useState('');
  const weightDeleteDialog = React.useRef<HTMLDialogElement>(null);
  const weightDeleteTrigger = React.useRef<HTMLButtonElement | null>(null);
  const weightDeleteRequest = React.useRef<AbortController | null>(null);
  const weightHistoryHeading = React.useRef<HTMLHeadingElement>(null);

  // Pellet intake state
  const [pelletTargetOz, setPelletTargetOz] = useState('');
  const [savingPelletTarget, setSavingPelletTarget] = useState(false);
  const [pelletAmount, setPelletAmount] = useState('');
  const [pelletUnit, setPelletUnit] = useState<PelletUnit>('oz');
  const [pelletDate, setPelletDate] = useState(localDateKey(undefined, settings?.timeZone ?? undefined));
  const [pelletNote, setPelletNote] = useState('');
  const [pelletSaving, setPelletSaving] = useState(false);
  const [pelletError, setPelletError] = useState('');
  const [pelletStatus, setPelletStatus] = useState('');
  const [queuedPellet, setQueuedPellet] = useState<{ id: string; body: string } | null>(null);
  const pelletWritePending = useRef(false);
  const pelletProfileMounted = useRef(false);
  const [pelletToRemove, setPelletToRemove] = useState<PelletLog | null>(null);
  const [pelletRemoving, setPelletRemoving] = useState(false);
  const [pelletRemovalError, setPelletRemovalError] = useState('');
  const pelletRemovePending = useRef(false);
  const pelletRemoveDialog = useRef<HTMLDialogElement>(null);
  const pelletForm = useRef<HTMLFormElement>(null);
  const pelletRemoveTrigger = useRef<HTMLButtonElement | null>(null);
  const pelletRemoveTitle = React.useId();
  const pelletPath = `/rabbits/${encodeURIComponent(id || '')}/pellets`;
  const pelletBody = JSON.stringify({ amount: Number(pelletAmount), unit: pelletUnit, recordedAt: pelletDate, notes: pelletNote });
  const sameQueuedPellet = queuedPellet?.body === pelletBody;

  useEffect(() => {
    pelletProfileMounted.current = true;
    return () => { pelletProfileMounted.current = false; };
  }, []);

  useEffect(() => {
    const dialog = pelletRemoveDialog.current;
    if (pelletToRemove && dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [pelletToRemove]);

  // Full Edit Rabbit modal state
  const [allRabbits, setAllRabbits] = useState<Rabbit[]>([]);
  const [showEditRabbit, setShowEditRabbit] = useState(false);
  const [editForm, setEditForm] = useState<any>(null);
  const [editGenotypeError, setEditGenotypeError] = useState('');
  const [showTransferModal, setShowTransferModal] = useState(false);

  // Inline ancestor modal
  const [ancestorTarget, setAncestorTarget] = useState<{ childId: string; role: 'sire' | 'dam' } | null>(null);
  const ancestorDialog = useRef<HTMLDialogElement>(null);
  const ancestorTitle = useRef<HTMLHeadingElement>(null);
  const ancestorClose = useRef<HTMLButtonElement>(null);
  const ancestorSubmit = useRef<HTMLButtonElement>(null);
  const ancestorOpener = useRef<HTMLButtonElement | null>(null);
  const [ancestorForm, setAncestorForm] = useState({
    prefix: '',
    name: '',
    breederName: '',
    tattoo: '',
    variety: '',
    genotype: '',
    registrationNumber: '',
    gcNumber: '',
  });

  async function load() {
    requestRef.current?.abort();
    if (!id) {
      setProfileState('missing');
      return;
    }
    const request = new AbortController();
    requestRef.current = request;
    const options = { signal: request.signal, offlineCache: false };
    const path = `/rabbits/${encodeURIComponent(id)}`;
    setProfileState('loading');
    try {
      const [detail, ped, allList] = await Promise.all([
        apiFetch<RabbitDetailPayload>(path, options),
        apiFetch<{ tree: PedigreeNode; analysis: PedigreeAnalysis; shareToken: string }>(
          `${path}/pedigree?generations=${generations}`, options
        ).catch(() => null),
        apiFetch<Rabbit[]>('/rabbits?includeExternal=true', options).catch(() => null),
      ]);
      if (request.signal.aborted) return;
      setData(detail);
      setPelletTargetOz(detail.rabbit.dailyPelletOz == null ? '' : String(detail.rabbit.dailyPelletOz));
      setPedigree(ped);
      setAllRabbits(allList ?? []);
      setRelatedError(!ped || !allList);
      setHerdUnavailable(!allList);
      setProfileState('ready');
      void QRCode.toDataURL(publicUrl(`/rabbits/${detail.rabbit.id}`), { width: 160, margin: 1 })
        .then((qr) => { if (!request.signal.aborted) setQrDataUrl(qr); })
        .catch(() => { if (!request.signal.aborted) setQrDataUrl(''); });
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof ApiError && error.status === 404) {
        setData(null);
        setProfileState('missing');
      } else {
        setProfileState('unavailable');
      }
    }
  }

  useEffect(() => {
    void load();
    return () => requestRef.current?.abort();
  }, [id, generations]);

  function chooseProfilePhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || photoRequestRef.current) return;
    setPhotoProgress('idle');
    setPhotoUploadError('');
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const expectedType = Object.hasOwn(PROFILE_PHOTO_TYPES, extension) ? PROFILE_PHOTO_TYPES[extension] : '';
    if (!expectedType || (file.type && file.type !== expectedType)) {
      setPhotoUploadError('Choose a JPEG, PNG, WebP, or GIF photo.');
      return;
    }
    if (!file.size || file.size > PROFILE_PHOTO_MAX_BYTES) {
      setPhotoUploadError('Choose a non-empty photo no larger than 8 MB.');
      return;
    }
    setPhotoPreviewInvalid(false);
    setPhotoFile(file);
  }

  async function uploadProfilePhoto() {
    if (!id || !photoFile || !photoPreview || photoPreviewInvalid || photoRequestRef.current) return;
    const controller = new AbortController();
    photoRequestRef.current = controller;
    setPhotoProgress('uploading');
    setPhotoUploadError('');
    const form = new FormData();
    form.append('photo', photoFile);
    try {
      const result = await apiFetch<{ photoUrl: string }>(`/rabbits/${encodeURIComponent(id)}/photo`, {
        method: 'POST', body: form, signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!result?.photoUrl) throw new Error('The server did not confirm a new profile photo.');
      setData(previous => previous ? { ...previous, rabbit: { ...previous.rabbit, photoUrl: result.photoUrl } } : previous);
      setPhotoFile(null);
      setPhotoProgress('saved');
      void load();
    } catch (error) {
      if (controller.signal.aborted) return;
      setPhotoProgress('idle');
      setPhotoUploadError(error instanceof Error ? error.message : 'The photo could not be uploaded.');
    } finally {
      if (photoRequestRef.current === controller) photoRequestRef.current = null;
    }
  }

  function openEditRabbitModal() {
    if (!data) return;
    const r = data.rabbit;
    const wt = r.weightGrams ? gramsToLbsOz(r.weightGrams) : { lbs: 0, oz: 0 };
    setEditForm({
      species: r.species || 'rabbit',
      prefix: r.prefix,
      name: r.name,
      breederName: r.breederName || '',
      tattoo: r.tattoo,
      registrationNumber: r.registrationNumber,
      gcNumber: r.gcNumber,
      sex: r.sex,
      breed: r.breed,
      variety: r.variety,
      genotype: r.genotype,
      dob: r.dob || '',
      acquiredDate: r.acquiredDate || '',
      weightLbs: r.weightGrams ? String(wt.lbs) : '',
      weightOz: r.weightGrams ? String(wt.oz) : '',
      cage: r.cage,
      status: r.status,
      sireId: r.sireId || '',
      damId: r.damId || '',
      routeMeetMiles:
        r.routeMeetMiles !== null && r.routeMeetMiles !== undefined
          ? String(r.routeMeetMiles)
          : '',
      notes: r.notes,
    });
    setEditGenotypeError('');
    setShowEditRabbit(true);
  }

  async function handleSaveEditRabbit(e: React.FormEvent) {
    e.preventDefault();
    if (!data || !editForm) return;
    const matchedEditColor =
      (editForm.species || 'rabbit') === 'cavy'
        ? lookupCavyVariety(editForm.variety)
        : lookupRabbitVariety(editForm.variety);
    if (
      String(editForm.variety || '').trim().length > 0 &&
      !matchedEditColor &&
      !String(editForm.genotype || '').trim()
    ) {
      setEditGenotypeError('Please enter a genotype for this unknown or developing color.');
      return;
    }
    setEditGenotypeError('');
    const lbs = Number(editForm.weightLbs || 0);
    const oz = Number(editForm.weightOz || 0);
    const weightGrams = lbs > 0 || oz > 0 ? lbsOzToGrams(lbs, oz) : null;

    setTattooSaveError('');
    const saved = await saveWithTattooConfirmation((allowDuplicateTattoo) => apiFetch(`/rabbits/${data.rabbit.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        allowDuplicateTattoo,
        species: editForm.species || 'rabbit',
        prefix: editForm.prefix,
        name: editForm.name,
        breederName: editForm.breederName,
        tattoo: editForm.tattoo,
        registrationNumber: editForm.registrationNumber,
        gcNumber: editForm.gcNumber,
        sex: editForm.sex,
        breed: editForm.breed,
        variety: editForm.variety,
        genotype: editForm.genotype,
        dob: editForm.dob || null,
        acquiredDate: editForm.acquiredDate || null,
        weightGrams,
        cage: editForm.cage,
        status: editForm.status,
        sireId: editForm.sireId || null,
        damId: editForm.damId || null,
        routeMeetMiles:
          editForm.routeMeetMiles === '' || editForm.routeMeetMiles === undefined
            ? null
            : Math.max(0, Math.min(2000, Math.round(Number(editForm.routeMeetMiles)))),
        notes: editForm.notes,
      }),
    })).catch((error: unknown) => {
      setTattooSaveError(error instanceof Error ? error.message : 'Could not save the animal. Please try again.');
      return null;
    });
    if (!saved) return;
    setShowEditRabbit(false);
    load();
  }

  function resetWeightForm() {
    setEditingWeightId(null);
    setWeightLbs('');
    setWeightOz('');
    setWeightDate(localDateKey(undefined, settings?.timeZone ?? undefined));
    setWeightNote('');
  }

  useEffect(() => {
    if (!queuedWeight) return;
    function reconcileWeightQueue() {
      if (!queuedWeight || !weightProfileMounted.current) return;
      const pending = getOfflineQueue().find((write) => write.id === queuedWeight.id);
      if (pending) {
        if (pending.failure) {
          setWeightSaveStatus('');
          setWeightSaveError(`${pending.failure} Check this weight in the offline outbox before retrying.`);
        } else {
          setWeightSaveError('');
          setWeightSaveStatus('Weight queued on this device. It has not been confirmed by the server.');
        }
        return;
      }
      setQueuedWeight(null);
      if (getOfflineSavedWrites().some((write) => write.id === queuedWeight.id)) {
        if (sameQueuedWeight) resetWeightForm();
        setWeightSaveError('');
        setWeightSaveStatus('Weight saved.');
        void load();
      } else {
        setWeightSaveStatus('');
        setWeightSaveError('This weight is no longer queued. Check the log before saving it again.');
      }
    }
    const unsubscribe = subscribeOfflineQueue(reconcileWeightQueue);
    reconcileWeightQueue();
    return unsubscribe;
  }, [queuedWeight, sameQueuedWeight]);

  async function handleLogWeight(e: React.FormEvent) {
    e.preventDefault();
    if (!id || weightSubmitPending.current || weightDeleteRequest.current || sameQueuedWeight) return;
    if (!Number.isFinite(weightGrams) || weightGrams <= 0 || !weightDate) {
      setWeightSaveError('Enter a weight above zero and a date.');
      setWeightSaveStatus('');
      return;
    }
    weightSubmitPending.current = true;
    setSavingWeight(true);
    setWeightSaveError('');
    setWeightSaveStatus('');
    try {
      // Do not abort on navigation: the durable outbox must be allowed to
      // reconcile delivery of the original profile's weight request.
      const result = await apiFetch<WeightLog>(weightPath, { method: weightMethod, body: weightBody });
      if (!weightProfileMounted.current) return;
      if (isOfflineQueued(result)) {
        const pending = getOfflineQueue().find((write) => write.id === result.id);
        if (pending?.failure) {
          setWeightSaveError(`${pending.failure} Check this weight in the offline outbox before retrying.`);
        } else {
          setWeightSaveStatus('Weight queued on this device. It has not been confirmed by the server.');
        }
        setQueuedWeight({ id: result.id, signature: weightSignature });
        return;
      }
      setQueuedWeight(null);
      resetWeightForm();
      setWeightSaveStatus('Weight saved.');
      void load();
    } catch (error) {
      if (!weightProfileMounted.current) return;
      const pending = getOfflineQueue().find((write) =>
        write.path === weightPath && write.method === weightMethod && write.body === weightBody,
      );
      setWeightSaveError(error instanceof Error ? error.message : 'Could not save this weight.');
      if (pending) setQueuedWeight({ id: pending.id, signature: weightSignature });
    } finally {
      weightSubmitPending.current = false;
      if (weightProfileMounted.current) setSavingWeight(false);
    }
  }

  function startEditWeight(w: WeightLog) {
    if (weightSubmitPending.current || weightDeleteRequest.current) return;
    const { lbs, oz } = gramsToLbsOz(w.weightGrams);
    setWeightSaveError('');
    setWeightSaveStatus('');
    setEditingWeightId(w.id);
    setWeightLbs(String(lbs));
    setWeightOz(String(oz));
    setWeightDate(w.recordedAt);
    setWeightNote(w.notes);
  }

  useEffect(() => {
    setWeightDeleteTarget(null);
    setWeightDeleteError('');
    setWeightDeleteStatus('');
    setWeightDeleting(false);
    return () => {
      weightDeleteRequest.current?.abort();
      weightDeleteRequest.current = null;
    };
  }, [id]);

  useEffect(() => {
    const dialog = weightDeleteDialog.current;
    if (weightDeleteTarget && dialog && !dialog.open) dialog.showModal();
  }, [weightDeleteTarget]);

  function askDeleteWeight(weight: WeightLog, trigger: HTMLButtonElement) {
    if (weightSubmitPending.current || weightDeleteRequest.current) return;
    weightDeleteTrigger.current = trigger;
    setWeightDeleteError('');
    setWeightDeleteStatus('');
    setWeightDeleteTarget(weight);
  }

  function closeWeightDeletion(restoreFocus: boolean) {
    weightDeleteDialog.current?.close();
    setWeightDeleteTarget(null);
    setWeightDeleteError('');
    if (restoreFocus) weightDeleteTrigger.current?.focus();
    else weightHistoryHeading.current?.focus();
  }

  async function deleteWeight() {
    if (!id || !weightDeleteTarget || weightSubmitPending.current || weightDeleteRequest.current) return;
    const target = weightDeleteTarget;
    const request = new AbortController();
    weightDeleteRequest.current = request;
    setWeightDeleting(true);
    setWeightDeleteError('');
    try {
      await apiFetch(`/rabbits/${id}/weights/${target.id}`, {
        method: 'DELETE',
        // Require a live acknowledgement; don't queue this destructive action.
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      setData((current) => current?.rabbit.id === id
        ? { ...current, weights: current.weights.filter((weight) => weight.id !== target.id) } : current);
      if (editingWeightId === target.id) {
        setEditingWeightId(null);
        setWeightLbs('');
        setWeightOz('');
        setWeightNote('');
        setWeightDate(localDateKey(undefined, settings?.timeZone ?? undefined));
      }
      closeWeightDeletion(false);
      setWeightDeleteStatus('Weight measurement deleted.');
    } catch (error) {
      if (!request.signal.aborted) {
        setWeightDeleteError(error instanceof Error ? `Could not delete the measurement: ${error.message}` : 'Could not delete the measurement. Try again or cancel.');
      }
    } finally {
      if (weightDeleteRequest.current === request) {
        weightDeleteRequest.current = null;
        setWeightDeleting(false);
      }
    }
  }

  async function saveDailyPelletTarget(overrideOz?: number | null) {
    if (!id) return;
    setSavingPelletTarget(true);
    try {
      const value =
        overrideOz !== undefined
          ? overrideOz
          : pelletTargetOz.trim() === ''
            ? null
            : Math.max(0, Math.min(100, Number(pelletTargetOz)));
      await apiFetch(`/rabbits/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ dailyPelletOz: value }),
      });
      load();
    } finally {
      setSavingPelletTarget(false);
    }
  }

  useEffect(() => {
    if (!queuedPellet) return;
    function reconcilePelletWrite() {
      if (!queuedPellet || !pelletProfileMounted.current) return;
      const pending = getOfflineQueue().find((write) => write.id === queuedPellet.id);
      if (pending) {
        setPelletError(pending.failure ? `${pending.failure} Check this feeding log in the offline outbox before retrying.` : '');
        setPelletStatus(pending.failure ? '' : 'Feeding log queued on this device. The server has not confirmed it.');
        return;
      }
      setQueuedPellet(null);
      if (getOfflineSavedWrites().some((write) => write.id === queuedPellet.id)) {
        if (sameQueuedPellet) {
          setPelletAmount('');
          setPelletNote('');
        }
        setPelletError('');
        setPelletStatus('Feeding log saved.');
        void load();
      } else {
        setPelletStatus('');
        setPelletError('This feeding log is no longer queued. Check the recent log before trying again.');
      }
    }
    const unsubscribe = subscribeOfflineQueue(reconcilePelletWrite);
    reconcilePelletWrite();
    return unsubscribe;
  }, [queuedPellet, sameQueuedPellet]);

  async function handleLogPellets(e: React.FormEvent) {
    e.preventDefault();
    if (!id || pelletWritePending.current || sameQueuedPellet) return;
    const amount = Number(pelletAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 5000 || !pelletDate) {
      setPelletStatus('');
      setPelletError('Enter a feeding amount above zero and up to 5000, plus the feeding date.');
      return;
    }
    pelletWritePending.current = true;
    setPelletSaving(true);
    setPelletError('');
    setPelletStatus('');
    try {
      const result = await apiFetch<PelletLog>(pelletPath, { method: 'POST', body: pelletBody });
      if (!pelletProfileMounted.current) return;
      if (isOfflineQueued(result)) {
        setQueuedPellet({ id: result.id, body: pelletBody });
        return;
      }
      setQueuedPellet(null);
      setPelletAmount('');
      setPelletNote('');
      setPelletStatus('Feeding log saved.');
      void load();
    } catch (error) {
      if (!pelletProfileMounted.current) return;
      setPelletError(error instanceof Error ? error.message : 'Could not save this feeding log.');
      const pending = getOfflineQueue().find((write) =>
        write.method === 'POST' && write.path === pelletPath && write.body === pelletBody,
      );
      if (pending) setQueuedPellet({ id: pending.id, body: pelletBody });
    } finally {
      pelletWritePending.current = false;
      if (pelletProfileMounted.current) setPelletSaving(false);
    }
  }

  function cancelPelletRemoval() {
    if (pelletRemovePending.current) return;
    pelletRemoveDialog.current?.close();
    setPelletToRemove(null);
    pelletRemoveTrigger.current?.focus();
  }

  async function confirmPelletRemoval() {
    if (!id || !pelletToRemove || pelletRemovePending.current) return;
    const selected = pelletToRemove;
    pelletRemovePending.current = true;
    setPelletRemoving(true);
    setPelletRemovalError('');
    try {
      // Do not silently replay removal later; require live confirmation.
      const signal = new AbortController().signal;
      await apiFetch(`${pelletPath}/${encodeURIComponent(selected.id)}`, { method: 'DELETE', signal });
      if (!pelletProfileMounted.current) return;
      setData((previous) => previous ? { ...previous, pelletLogs: previous.pelletLogs?.filter((entry) => entry.id !== selected.id) } : previous);
      pelletRemovePending.current = false;
      pelletRemoveDialog.current?.close();
      setPelletToRemove(null);
      pelletForm.current?.focus();
      setPelletStatus('Feeding log removed.');
      void load();
    } catch (error) {
      if (pelletProfileMounted.current) {
        setPelletRemovalError(error instanceof Error ? error.message : 'Could not remove this feeding log. The entry is still shown.');
      }
    } finally {
      pelletRemovePending.current = false;
      if (pelletProfileMounted.current) setPelletRemoving(false);
    }
  }

  useEffect(() => {
    const dialog = ancestorDialog.current;
    if (!ancestorTarget || !dialog || dialog.open) return;
    dialog.showModal();
    ancestorTitle.current?.focus({ preventScroll: true });
  }, [ancestorTarget]);

  function dismissAncestor() {
    ancestorDialog.current?.close();
    setAncestorTarget(null);
    const opener = ancestorOpener.current;
    ancestorOpener.current = null;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }

  async function handleAddAncestor(e: React.FormEvent) {
    e.preventDefault();
    if (!ancestorTarget) return;
    await apiFetch(`/rabbits/${ancestorTarget.childId}/parent`, {
      method: 'POST',
      body: JSON.stringify({
        role: ancestorTarget.role,
        ...ancestorForm,
      }),
    });
    dismissAncestor();
    setAncestorForm({ prefix: '', name: '', breederName: '', tattoo: '', variety: '', genotype: '', registrationNumber: '', gcNumber: '' });
    load();
  }

  useEffect(() => {
    setPedigreeShareTarget(null);
    setPedigreeShareSaving(false);
    setPedigreeShareError('');
    setPedigreeShareStatus('');
    setPedigreeCopy('idle');
    return () => {
      pedigreeCopySequence.current++;
      pedigreeShareRequest.current?.abort();
      pedigreeShareRequest.current = null;
    };
  }, [id]);

  useEffect(() => {
    const dialog = pedigreeShareDialog.current;
    if (pedigreeShareTarget && dialog && !dialog.open) dialog.showModal();
  }, [pedigreeShareTarget]);

  function reviewPedigreeSharing() {
    if (!data || pedigreeShareRequest.current) return;
    setPedigreeShareError('');
    setPedigreeShareStatus('');
    setPedigreeShareTarget({ rabbitId: data.rabbit.id, makePublic: !data.rabbit.isPedigreePublic });
  }

  function closePedigreeSharingReview() {
    pedigreeShareDialog.current?.close();
    setPedigreeShareTarget(null);
    setPedigreeShareError('');
    pedigreeShareTrigger.current?.focus();
  }

  async function savePedigreeSharing() {
    if (!pedigreeShareTarget || pedigreeShareRequest.current) return;
    const { rabbitId, makePublic } = pedigreeShareTarget;
    const request = new AbortController();
    pedigreeShareRequest.current = request;
    pedigreeCopySequence.current++;
    setPedigreeCopy('idle');
    setPedigreeShareSaving(true);
    setPedigreeShareError('');
    try {
      const updated = await apiFetch<Rabbit>(`/rabbits/${rabbitId}`, {
        method: 'PUT',
        // Privacy changes require live confirmation and must not replay later from the outbox.
        signal: request.signal,
        body: JSON.stringify({ isPedigreePublic: makePublic }),
      });
      if (request.signal.aborted) return;
      if (updated.id !== rabbitId || updated.isPedigreePublic !== makePublic) {
        throw new Error('The server did not confirm the requested setting.');
      }
      setData((current) => current?.rabbit.id === rabbitId
        ? { ...current, rabbit: { ...current.rabbit, isPedigreePublic: updated.isPedigreePublic } } : current);
      closePedigreeSharingReview();
      setPedigreeShareStatus(makePublic ? 'Public pedigree sharing is on.' : 'Public pedigree sharing is off.');
    } catch (error) {
      if (!request.signal.aborted) {
        setPedigreeShareError(error instanceof Error ? `Could not change sharing: ${error.message}` : 'Could not change sharing. Try again.');
      }
    } finally {
      if (pedigreeShareRequest.current === request) {
        pedigreeShareRequest.current = null;
        setPedigreeShareSaving(false);
      }
    }
  }

  async function handleDelete() {
    if (!data || !confirm(`Delete ${data.rabbit.name}? This cannot be undone.`)) return;
    await apiFetch(`/rabbits/${data.rabbit.id}`, { method: 'DELETE' });
    navigate('/rabbits');
  }

  function exportPedigreeJson() {
    if (!pedigree || !data) return;
    const blob = new Blob([JSON.stringify({ pedigree: pedigree.tree }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.rabbit.name.toLowerCase().replace(/\s+/g, '-')}-pedigree.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyShareLink() {
    if (!pedigree?.shareToken || !data?.rabbit.isPedigreePublic || pedigreeShareRequest.current) return;
    const sequence = ++pedigreeCopySequence.current;
    setPedigreeCopy('copying');
    try {
      await navigator.clipboard.writeText(publicUrl(`/p/${pedigree.shareToken}`));
      if (pedigreeCopySequence.current === sequence) setPedigreeCopy('copied');
    } catch {
      if (pedigreeCopySequence.current === sequence) setPedigreeCopy('manual');
    }
  }

  const weightFeedback = (
    <>
      {weightSaveError && <p role="alert" className="text-sm text-red-800">{weightSaveError}</p>}
      {weightSaveStatus && <p role="status" className="text-sm text-stone-700">{weightSaveStatus}</p>}
      {savingWeight && <p role="status" className="text-sm text-stone-700">Saving weight…</p>}
    </>
  );

  if (!data) {
    return (
      <section className="space-y-3 py-12 text-center text-stone-700">
        {profileState === 'loading' && <p role="status">Loading rabbit profile…</p>}
        {profileState === 'missing' && <h1 className="font-semibold">Rabbit profile not found</h1>}
        {profileState === 'unavailable' && <>
          <p role="alert">Could not load this rabbit profile.</p>
          <button type="button" className="workspace-button" onClick={() => void load()}>Retry rabbit profile</button>
        </>}
        <div><Link to="/rabbits" className="text-sm underline">Back to Herd</Link></div>
      </section>
    );
  }

  const { rabbit, weights, pelletLogs = [], litters, health, shows, offspring, photos = [], financials } = data;
  const fullName = `${rabbit.prefix ? `${rabbit.prefix} ` : ''}${rabbit.name}`;
  const exactAge = formatRabbitAge(rabbit.dob);

  const weightChartData = weights.map((w) => ({
    date: w.recordedAt,
    grams: w.weightGrams,
  }));

  // Compute weight change & growth/loss velocity (oz/day & oz/week)
  const weightTrend = (() => {
    if (weights.length < 2) return null;
    const prev = weights[weights.length - 2];
    const curr = weights[weights.length - 1];
    const first = weights[0];
    const msPerDay = 86400000;
    const recentDays = Math.max(1, Math.round((new Date(curr.recordedAt).getTime() - new Date(prev.recordedAt).getTime()) / msPerDay));
    const recentDeltaGrams = curr.weightGrams - prev.weightGrams;
    const recentDeltaOz = recentDeltaGrams / 28.349523125;
    const recentOzPerDay = recentDeltaOz / recentDays;
    const recentOzPerWeek = recentOzPerDay * 7;

    const totalDays = Math.max(1, Math.round((new Date(curr.recordedAt).getTime() - new Date(first.recordedAt).getTime()) / msPerDay));
    const totalDeltaOz = (curr.weightGrams - first.weightGrams) / 28.349523125;
    const overallOzPerDay = totalDeltaOz / totalDays;

    return {
      recentDays,
      recentDeltaOz,
      recentOzPerDay,
      recentOzPerWeek,
      totalDays,
      totalDeltaOz,
      overallOzPerDay,
    };
  })();

  const pelletAvgOz = (() => {
    if (pelletLogs.length === 0) return null;
    const recent = pelletLogs.slice(-7);
    const sum = recent.reduce((acc, p) => acc + p.amountOz, 0);
    return Number((sum / recent.length).toFixed(2));
  })();

  return (
    <div className="space-y-6">
      {tattooConfirmationDialog}
      {profileState === 'unavailable' || relatedError ? (
        <div className="no-print rounded-xl border border-amber-200 p-3">
          <p role="alert">{profileState === 'unavailable' ? 'Could not refresh this profile. Showing the last loaded record.' : 'Could not load some related profile information.'}</p>
          <button type="button" className="workspace-button mt-2" onClick={() => void load()}>Retry rabbit profile</button>
        </div>
      ) : null}
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <Link to="/rabbits" className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-[#1B4332]">
          <ArrowLeft className="w-4 h-4" /> Back to Herd
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={openEditRabbitModal}
            disabled={herdUnavailable || profileState !== 'ready'}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit Rabbit
          </button>
          <Link to={`/deliveries?newHandoff=1&rabbitId=${encodeURIComponent(rabbit.id)}`} className="workspace-button">
            <Truck size={16} /> Schedule handoff
          </Link>
          <button
            onClick={() => setShowTransferModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" /> Sell &amp; Transfer Pedigree
          </button>
          <button
            onClick={handleDelete}
            className="p-2 rounded-xl text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
            title="Delete rabbit"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Hero Profile Header */}
      <div className="no-print bg-white rounded-2xl border border-[#E5E2D8] p-5 flex flex-col sm:flex-row items-start gap-5">
        <div className="w-full max-w-60 shrink-0 space-y-2 sm:w-48">
          <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border border-stone-200 bg-stone-100">
            {rabbit.photoUrl ? (
              <img src={apiUrl(rabbit.photoUrl)} alt={`Current profile photo of ${fullName}`} className="h-full w-full object-cover" />
            ) : (
              <span className="text-4xl">{rabbit.sex === 'buck' ? '♂️' : rabbit.sex === 'doe' ? '♀️' : '🐇'}</span>
            )}
          </div>
          <input ref={photoInputRef} type="file" accept={PROFILE_PHOTO_ACCEPT}
            aria-label="Choose profile photo file" onChange={chooseProfilePhoto} hidden />
          <button type="button" className="workspace-button" disabled={photoProgress === 'uploading'}
            onClick={() => photoInputRef.current?.click()}>
            <Camera aria-hidden="true" className="h-4 w-4" /> Choose photo
          </button>
          <p className="text-xs text-stone-600">JPEG, PNG, WebP, or GIF up to 8 MB.</p>
          {photoFile && photoPreview && (
            <div className="space-y-2 rounded-lg border border-stone-200 p-2">
              {!photoPreviewInvalid && <img key={photoPreview} src={photoPreview} alt="Selected photo preview"
                className="max-h-28 w-full rounded object-contain" onError={() => {
                  setPhotoPreviewInvalid(true);
                  setPhotoUploadError('This file could not be previewed. Choose another photo.');
                }} />}
              <p className="break-all text-xs">{photoFile.name}</p>
              <div className="flex flex-wrap gap-1">
                <button type="button" className="workspace-button"
                  disabled={photoPreviewInvalid || photoProgress === 'uploading'}
                  onClick={() => void uploadProfilePhoto()}>
                  {photoProgress === 'uploading' ? 'Uploading…' : photoUploadError ? 'Retry upload' : 'Upload photo'}
                </button>
                <button type="button" className="workspace-button" disabled={photoProgress === 'uploading'}
                  onClick={() => { setPhotoFile(null); setPhotoUploadError(''); setPhotoPreviewInvalid(false); }}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          {photoUploadError && <p role="alert" className="text-sm text-red-800">{photoUploadError}</p>}
          <p role="status" className="text-sm text-stone-700">
            {photoProgress === 'uploading' ? 'Uploading profile photo…' : photoProgress === 'saved' ? 'Profile photo saved.' : ''}
          </p>
        </div>

        <div className="w-full min-w-0 flex-1 [overflow-wrap:anywhere] sm:w-auto">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 max-w-full text-2xl font-bold text-[#1C241E]">{fullName}</h1>
            <span
              className={`text-xs font-bold uppercase px-2.5 py-0.5 rounded-full ${
                rabbit.sex === 'buck'
                  ? 'bg-blue-100 text-blue-800'
                  : rabbit.sex === 'doe'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-stone-100 text-stone-700'
              }`}
            >
              {rabbit.species === 'cavy' ? '🐹 ' : ''}{formatSexLabel(rabbit.sex, rabbit.species)}
            </span>
            <span className="text-xs font-semibold uppercase px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700">
              {rabbit.status.replace('_', ' ')}
            </span>
            {rabbit.legsCount ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                <Award className="w-3.5 h-3.5" /> {rabbit.legsCount} ARBA Leg{rabbit.legsCount > 1 ? 's' : ''}
              </span>
            ) : null}
          </div>

          <p className="text-sm text-stone-600 mt-1">
            {rabbit.breed || 'Unspecified Breed'} • {rabbit.variety || 'Unspecified Variety'}
          </p>

          <div className="mt-3 flex flex-wrap gap-3 text-xs text-stone-600">
            {rabbit.breederName && <span>Breeder: <strong className="text-stone-900">{rabbit.breederName}</strong></span>}
            {rabbit.tattoo && (
              <span>
                {rabbit.species === 'cavy' ? 'Ear Tag' : 'Tattoo'}:{' '}
                <strong className="font-mono text-stone-900">{rabbit.tattoo}</strong>
              </span>
            )}
            {rabbit.cage && <span>Cage: <strong className="text-stone-900">{rabbit.cage}</strong></span>}
            {rabbit.dob && <span>DOB: <strong className="text-stone-900">{rabbit.dob}</strong></span>}
            {exactAge && <span>Age: <strong className="text-stone-900">{exactAge}</strong></span>}
            <span>Weight: <strong className="text-stone-900">{formatWeight(rabbit.weightGrams, settings?.weightUnit)}</strong></span>
            {rabbit.genotype && (
              <span className="font-mono bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded">
                {rabbit.genotype}
              </span>
            )}
          </div>
        </div>

        {qrDataUrl && (
          <div className="hidden sm:flex flex-col items-center p-2 rounded-xl border border-stone-200 bg-stone-50">
            <img src={qrDataUrl} alt="Cage QR" className="w-20 h-20" />
            <span className="text-[10px] text-stone-500 mt-1">Cage QR</span>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="no-print flex gap-1 overflow-x-auto no-scrollbar bg-white rounded-2xl border border-[#E5E2D8] p-1.5">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'pedigree', label: 'Pedigree (4–8 Gen)' },
          { id: 'photos', label: `Photo Log (${photos.length})` },
          { id: 'weights', label: `Weights (${weights.length})` },
          { id: 'litters', label: `Litters & Offspring (${litters.length})` },
          { id: 'records', label: `Health & Shows (${health.length + shows.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap cursor-pointer transition ${
              tab === t.id ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {tab === 'overview' && (
        <div className="grid md:grid-cols-3 gap-5">
          <div className="md:col-span-2 bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
            <h2 className="font-bold text-base text-[#1C241E]">Breeder Details</h2>
            <dl className="grid sm:grid-cols-2 gap-3 text-sm">
              {exactAge && (
                <div className="p-3 rounded-xl bg-stone-50">
                  <dt className="text-xs text-stone-500">Age</dt>
                  <dd className="font-semibold mt-0.5">
                    {exactAge}{' '}
                    <span className="text-xs font-normal text-stone-500">(DOB: {rabbit.dob})</span>
                  </dd>
                </div>
              )}
              <div className="p-3 rounded-xl bg-stone-50">
                <dt className="text-xs text-stone-500">Sire (Father)</dt>
                <dd className="font-semibold mt-0.5">
                  {rabbit.sireId ? (
                    <Link to={`/rabbits/${rabbit.sireId}`} className="text-blue-700 hover:underline">
                      {rabbit.sireName || 'View Sire'}
                    </Link>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="p-3 rounded-xl bg-stone-50">
                <dt className="text-xs text-stone-500">Dam (Mother)</dt>
                <dd className="font-semibold mt-0.5">
                  {rabbit.damId ? (
                    <Link to={`/rabbits/${rabbit.damId}`} className="text-rose-700 hover:underline">
                      {rabbit.damName || 'View Dam'}
                    </Link>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="p-3 rounded-xl bg-stone-50">
                <dt className="text-xs text-stone-500">ARBA Reg # / GC #</dt>
                <dd className="font-semibold mt-0.5">
                  {rabbit.registrationNumber || '—'} / {rabbit.gcNumber || '—'}
                </dd>
              </div>
              <div className="p-3 rounded-xl bg-stone-50">
                <dt className="text-xs text-stone-500">Origin / Acquired</dt>
                <dd className="font-semibold mt-0.5 capitalize">
                  {rabbit.origin.replace('_', ' ')} {rabbit.acquiredDate ? `(${rabbit.acquiredDate})` : ''}
                </dd>
              </div>
            </dl>
            {rabbit.notes && (
              <div>
                <div className="text-xs font-semibold text-stone-500 uppercase mb-1">Breeder Notes</div>
                <p className="text-sm text-stone-700 whitespace-pre-wrap bg-stone-50 p-3 rounded-xl">
                  {rabbit.notes}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
              <h2 className="font-bold text-base text-[#1C241E] mb-3">Breeder Profitability</h2>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-stone-500">Revenue</span>
                  <span className="font-semibold text-emerald-700">
                    {formatCurrency(financials.incomeCents, settings?.currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Expenses</span>
                  <span className="font-semibold text-red-600">
                    {formatCurrency(financials.expenseCents, settings?.currency)}
                  </span>
                </div>
                <div className="pt-2 border-t border-stone-200 flex justify-between font-bold">
                  <span>Net ROI</span>
                  <span className={financials.netCents >= 0 ? 'text-emerald-700' : 'text-red-600'}>
                    {formatCurrency(financials.netCents, settings?.currency)}
                  </span>
                </div>
              </div>
            </div>

            {pedigree && (
              <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-2">
                <h2 className="font-bold text-base text-[#1C241E]">Pedigree Metrics</h2>
                <div className="flex justify-between text-sm">
                  <span className="text-stone-500">Wright COI</span>
                  <span className="font-bold">{pedigree.analysis.coiPercent}%</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-stone-500">4-Gen Completeness</span>
                  <span className="font-bold">{pedigree.analysis.completenessPercent}%</span>
                </div>
                <button
                  onClick={() => setTab('pedigree')}
                  className="w-full mt-2 py-2 rounded-xl bg-[#EDF6F0] text-[#1B4332] text-xs font-bold cursor-pointer"
                >
                  Open Interactive Pedigree →
                </button>
              </div>
            )}
          </div>

          {/* Weight Tracking & Growth Rate Chart + Pellet Intake Tracker */}
          <div className="lg:col-span-3 grid lg:grid-cols-2 gap-4">
            {/* Weight Tracking & Growth Rate Card */}
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-base text-[#1C241E] flex items-center gap-1.5">
                    <Scale className="w-4 h-4 text-[#1B4332]" /> Weight Tracking &amp; Growth Rate
                  </h2>
                  <p className="text-xs text-stone-500">
                    Current: <strong className="text-stone-800">{formatWeight(rabbit.weightGrams, settings?.weightUnit)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('weights')}
                  className="text-xs font-bold text-[#1B4332] hover:underline cursor-pointer"
                >
                  Full Weight History →
                </button>
              </div>

              {weightTrend ? (
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-100">
                    <div className="text-[10px] font-semibold uppercase text-stone-500">Latest Change</div>
                    <div
                      className={`font-bold text-sm mt-0.5 ${
                        weightTrend.recentDeltaOz > 0.05
                          ? 'text-emerald-700'
                          : weightTrend.recentDeltaOz < -0.05
                            ? 'text-red-600'
                            : 'text-stone-700'
                      }`}
                    >
                      {weightTrend.recentDeltaOz >= 0 ? '+' : ''}
                      {weightTrend.recentDeltaOz.toFixed(1)} oz
                    </div>
                    <div className="text-[10px] text-stone-500">over {weightTrend.recentDays}d</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-100">
                    <div className="text-[10px] font-semibold uppercase text-stone-500">Pace (Daily)</div>
                    <div
                      className={`font-bold text-sm mt-0.5 ${
                        weightTrend.recentOzPerDay > 0.01
                          ? 'text-emerald-700'
                          : weightTrend.recentOzPerDay < -0.01
                            ? 'text-red-600'
                            : 'text-stone-700'
                      }`}
                    >
                      {weightTrend.recentOzPerDay >= 0 ? '+' : ''}
                      {weightTrend.recentOzPerDay.toFixed(2)} oz/d
                    </div>
                    <div className="text-[10px] text-stone-500">
                      {weightTrend.recentOzPerWeek >= 0 ? '+' : ''}
                      {weightTrend.recentOzPerWeek.toFixed(1)} oz/wk
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-100">
                    <div className="text-[10px] font-semibold uppercase text-stone-500">Overall Avg</div>
                    <div
                      className={`font-bold text-sm mt-0.5 ${
                        weightTrend.overallOzPerDay > 0.01
                          ? 'text-emerald-700'
                          : weightTrend.overallOzPerDay < -0.01
                            ? 'text-red-600'
                            : 'text-stone-700'
                      }`}
                    >
                      {weightTrend.overallOzPerDay >= 0 ? '+' : ''}
                      {weightTrend.overallOzPerDay.toFixed(2)} oz/d
                    </div>
                    <div className="text-[10px] text-stone-500">
                      {weightTrend.totalDeltaOz >= 0 ? '+' : ''}
                      {weightTrend.totalDeltaOz.toFixed(1)} oz ({weightTrend.totalDays}d)
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-stone-500 bg-stone-50 rounded-xl px-3 py-2">
                  Log at least 2 weigh-ins to see daily &amp; weekly weight gain/loss rate.
                </div>
              )}

              {weightChartData.length > 0 ? (
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={weightChartData} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E2D8" />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} tickFormatter={(value: number) => formatWeight(value, settings?.weightUnit)} domain={['auto', 'auto']} />
                      <Tooltip
                        formatter={(value: unknown) => [formatWeight(Number(value), settings?.weightUnit), 'Weight']}
                        contentStyle={{ fontSize: 12, borderRadius: 10 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="grams"
                        stroke="#1B4332"
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: '#1B4332' }}
                        activeDot={{ r: 5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-32 flex items-center justify-center rounded-xl border border-dashed border-stone-200 text-xs text-stone-400">
                  No weigh-ins recorded yet. Log a weight below to start tracking growth.
                </div>
              )}

              <form aria-label="Quick weight log" aria-busy={savingWeight} onSubmit={handleLogWeight} className="grid grid-cols-12 gap-2 pt-2 border-t border-stone-100">
                <div className="col-span-12">{weightFeedback}</div>
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="lbs"
                  aria-label="Pounds"
                  disabled={savingWeight}
                  value={weightLbs}
                  onChange={(e) => setWeightLbs(e.target.value)}
                  className="col-span-3 px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs"
                />
                <input
                  type="number"
                  min="0"
                  max="15.9"
                  step="0.1"
                  placeholder="oz"
                  aria-label="Ounces"
                  disabled={savingWeight}
                  value={weightOz}
                  onChange={(e) => setWeightOz(e.target.value)}
                  className="col-span-3 px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs"
                />
                <input
                  type="date"
                  aria-label="Weight date"
                  disabled={savingWeight}
                  value={weightDate}
                  onChange={(e) => setWeightDate(e.target.value)}
                  className="col-span-4 px-2 py-1.5 rounded-xl border border-stone-300 text-xs"
                />
                <button
                  type="submit"
                  disabled={savingWeight || sameQueuedWeight}
                  className="col-span-2 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
                >
                  {savingWeight ? 'Saving…' : editingWeightId ? 'Update' : 'Log'}
                </button>
              </form>
            </div>

            {/* Pellet Intake Tracker Card */}
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">
                  <h2 className="font-bold text-base text-[#1C241E]">Pellet Intake</h2>
                  <p className="text-xs text-stone-500">
                    Daily ration target &amp; logged feedings for {rabbit.name}
                  </p>
                </div>
                {pelletAvgOz !== null && (
                  <span className="px-2.5 py-1 rounded-full bg-[#EDF6F0] text-[#1B4332] text-xs font-bold">
                    Avg: {pelletAvgOz} oz/day
                  </span>
                )}
              </div>

              {/* Daily Ration Target */}
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-100 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-700">Daily Pellet Ration (oz/day)</span>
                  <div className="flex flex-wrap items-center gap-1">
                    {[2, 4, 6, 8].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setPelletTargetOz(String(preset));
                          saveDailyPelletTarget(preset);
                        }}
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                          rabbit.dailyPelletOz === preset
                            ? 'bg-[#1B4332] text-white border-[#1B4332]'
                            : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
                        }`}
                      >
                        {preset} oz
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.25"
                    placeholder="e.g. 4.5"
                    value={pelletTargetOz}
                    onChange={(e) => setPelletTargetOz(e.target.value)}
                    className="w-28 px-2.5 py-1.5 rounded-xl border border-stone-300 bg-white text-xs"
                  />
                  <span className="text-xs text-stone-500">
                    oz/day
                    {pelletTargetOz && Number(pelletTargetOz) > 0
                      ? ` (~${(Number(pelletTargetOz) / 4.5).toFixed(2)} cups)`
                      : ''}
                  </span>
                  <button
                    type="button"
                    disabled={savingPelletTarget}
                    onClick={() => saveDailyPelletTarget()}
                    className="ml-auto px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {savingPelletTarget ? 'Saving...' : 'Save Target'}
                  </button>
                </div>
              </div>

              {/* Log Pellet Feeding Form */}
              <form ref={pelletForm} tabIndex={-1} aria-label="Feeding log form" aria-busy={pelletSaving} onSubmit={handleLogPellets} className="space-y-2">
                {pelletError && <p role="alert" className="text-sm text-red-800">{pelletError}</p>}
                {pelletStatus && <p role="status" className="text-sm text-stone-700">{pelletStatus}</p>}
                {pelletSaving && <p role="status" className="text-sm text-stone-700">Saving feeding log…</p>}
                <div className="grid grid-cols-12 gap-2">
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    required
                    placeholder="Amount"
                    aria-label="Feeding amount"
                    disabled={pelletSaving}
                    value={pelletAmount}
                    onChange={(e) => setPelletAmount(e.target.value)}
                    className="col-span-3 px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs"
                  />
                  <select
                    aria-label="Feeding unit"
                    disabled={pelletSaving}
                    value={pelletUnit}
                    onChange={(e) => setPelletUnit(e.target.value as PelletUnit)}
                    className="col-span-3 px-2 py-1.5 rounded-xl border border-stone-300 text-xs bg-white"
                  >
                    <option value="oz">oz</option>
                    <option value="cups">cups</option>
                    <option value="g">grams</option>
                  </select>
                  <input
                    type="date"
                    aria-label="Feeding date"
                    disabled={pelletSaving}
                    value={pelletDate}
                    onChange={(e) => setPelletDate(e.target.value)}
                    className="col-span-4 px-2 py-1.5 rounded-xl border border-stone-300 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={pelletSaving || sameQueuedPellet}
                    className="col-span-2 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
                  >
                    {pelletSaving ? 'Saving…' : 'Log'}
                  </button>
                </div>
                <input
                  placeholder="Optional note (e.g. finished all, left 1/4, switched to 18% protein)..."
                  aria-label="Feeding note"
                  disabled={pelletSaving}
                  value={pelletNote}
                  onChange={(e) => setPelletNote(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs"
                />
              </form>

              {pelletToRemove && (
                <dialog ref={pelletRemoveDialog} aria-labelledby={pelletRemoveTitle}
                  className="m-auto w-11/12 max-w-md space-y-3 rounded-2xl bg-white p-5 backdrop:bg-black/50"
                  onCancel={(event) => { event.preventDefault(); cancelPelletRemoval(); }}>
                  <h3 className="font-bold" id={pelletRemoveTitle}>Remove this feeding log?</h3>
                  <p className="text-sm">Remove {pelletToRemove.amount} {pelletToRemove.unit} recorded on {pelletToRemove.recordedAt}?</p>
                  <p className="text-sm text-stone-600">The weekly view and recent list update after the server confirms removal.</p>
                  {pelletRemovalError && <p role="alert" className="text-sm text-red-800">{pelletRemovalError}</p>}
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" autoFocus disabled={pelletRemoving} onClick={cancelPelletRemoval} className="workspace-button">Keep feeding log</button>
                    <button type="button" disabled={pelletRemoving} onClick={() => void confirmPelletRemoval()}
                      className="rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                      {pelletRemoving ? 'Removing…' : 'Remove feeding log'}
                    </button>
                  </div>
                </dialog>
              )}

              {/* Recent Pellet Intake Logs */}
              <div className="space-y-1.5 max-h-40 overflow-y-auto pt-1">
                {pelletLogs.length === 0 ? (
                  <p className="text-xs text-stone-400 text-center py-4">
                    No pellet feedings logged yet.
                  </p>
                ) : (
                  [...pelletLogs]
                    .reverse()
                    .slice(0, 8)
                    .map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-stone-50 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-stone-800">
                            {p.amount} {p.unit}
                          </span>
                          {p.unit !== 'oz' && (
                            <span className="text-stone-400 ml-1">({p.amountOz} oz)</span>
                          )}
                          <span className="text-stone-500 ml-2">{p.recordedAt}</span>
                          {p.notes && <span className="text-stone-500 ml-2 italic truncate">· {p.notes}</span>}
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove feeding log: ${p.amount} ${p.unit} on ${p.recordedAt}`}
                          onClick={(e) => {
                            pelletRemoveTrigger.current = e.currentTarget;
                            setPelletRemovalError('');
                            setPelletToRemove(p);
                          }}
                          className="p-1 rounded hover:bg-red-50 text-stone-400 hover:text-red-600 cursor-pointer shrink-0"
                          title="Delete entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pedigree Tab (Printable ARBA 4-Gen + Up to 8-Gen Digital Web) */}
      {tab === 'pedigree' && pedigree && (
        <div className="space-y-4">
          <div className="no-print bg-white rounded-2xl border border-[#E5E2D8] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-stone-600">Generations:</span>
                {[3, 4, 5, 6, 8].map((g) => (
                  <button
                    key={g}
                    onClick={() => setGenerations(g)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      generations === g ? 'bg-[#1B4332] text-white' : 'bg-stone-100 text-stone-700'
                    }`}
                  >
                    {g}-Gen
                  </button>
                ))}
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 font-semibold">
                COI: {pedigree.analysis.coiPercent}%
              </span>
              <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 font-semibold">
                4-Gen Complete: {pedigree.analysis.completenessPercent}%
              </span>
            </div>

            <div className="space-y-1 text-sm">
              <p className="font-semibold">
                {rabbit.isPedigreePublic ? 'Signed-out access: on' : 'Signed-out access: off'}
              </p>
              <p className="text-stone-600">
                {rabbit.isPedigreePublic
                  ? 'Anyone with the public pedigree link can open it without signing in.'
                  : 'The owner can still view this pedigree; signed-out visitors cannot open it.'}
              </p>
              {pedigreeShareStatus && <p role="status" className="text-[#1B4332]">{pedigreeShareStatus}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" ref={pedigreeShareTrigger} onClick={reviewPedigreeSharing}
                className="workspace-button min-h-10">
                {rabbit.isPedigreePublic ? <Lock aria-hidden="true" className="w-3.5 h-3.5" /> : <Globe aria-hidden="true" className="w-3.5 h-3.5" />}
                {rabbit.isPedigreePublic ? 'Turn off public sharing' : 'Make pedigree public'}
              </button>
              <Link
                to={`/ocr-import?rabbitId=${rabbit.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#B7E4C7] bg-[#EDF6F0] text-[#1B4332] text-xs font-bold hover:bg-[#D8F3DC]"
              >
                <ScanLine className="w-3.5 h-3.5" /> Scan Pedigree Photo (OCR)
              </Link>
              {rabbit.isPedigreePublic && pedigree.shareToken && (
                <button type="button" onClick={() => void copyShareLink()} disabled={pedigreeCopy === 'copying' || pedigreeShareSaving}
                  className="workspace-button min-h-10">
                  <Copy aria-hidden="true" className="w-3.5 h-3.5" /> {pedigreeCopy === 'copying' ? 'Copying…' : 'Copy public pedigree link'}
                </button>
              )}
              <button
                onClick={() => setShowTransferModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer Pedigree to Buyer
              </button>
              <button
                onClick={exportPedigreeJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Transfer JSON
              </button>
            </div>
            {rabbit.isPedigreePublic && pedigree.shareToken && pedigreeCopy === 'copied' && <p role="status" className="text-sm">Public link copied.</p>}
            {rabbit.isPedigreePublic && pedigree.shareToken && pedigreeCopy === 'manual' && (
              <div className="min-w-0 w-full space-y-1">
                <p role="alert" className="text-sm text-stone-700">Could not copy automatically. Select and copy the link below.</p>
                <input readOnly aria-label="Public pedigree link" value={publicUrl(`/p/${pedigree.shareToken}`)}
                  onFocus={(event) => event.currentTarget.select()} className="w-full min-w-0 rounded border px-2 py-2 text-xs" />
              </div>
            )}
          </div>

          <PedigreeCertificate
            rabbit={rabbit}
            tree={pedigree.tree}
            analysis={pedigree.analysis}
            generations={generations}
            weightUnit={settings?.weightUnit}
            rabbitry={settings}
            onAddParent={(childId, role, trigger) => {
              ancestorOpener.current = trigger;
              setAncestorTarget({ childId, role });
            }}
            onBeforePrint={() => {
              if (generations > 4) setGenerations(4);
            }}
          />
        </div>
      )}

      {/* Photo Log Tab */}
      {tab === 'photos' && (
        <RabbitPhotoLog rabbit={rabbit} photos={photos} onChanged={load} />
      )}

      {/* Weights Tab */}
      {tab === 'weights' && (
        <div className="grid lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
              <h2 ref={weightHistoryHeading} tabIndex={-1} className="font-bold text-base mb-4">Weight Growth History</h2>
              {weightDeleteStatus && <p role="status" className="mb-3 text-sm text-stone-700">{weightDeleteStatus}</p>}
              {weightChartData.length === 0 ? (
                <p className="text-sm text-stone-500 py-8 text-center">No weights logged yet.</p>
              ) : (
                <div className="h-64" aria-hidden="true">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={weightChartData} accessibilityLayer={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} width={76} tickFormatter={(value: number) => formatWeight(value, settings?.weightUnit)} />
                      <Tooltip formatter={(value: unknown) => [formatWeight(Number(value), settings?.weightUnit), 'Weight']} />
                      <Line type="monotone" dataKey="grams" stroke="#1B4332" strokeWidth={2.5} dot={{ r: 4 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {weights.length > 0 && (
              <section className="min-w-0 rounded-2xl border border-[#E5E2D8] bg-white px-3 py-4 sm:px-5">
                <table className="w-full table-fixed text-left text-xs">
                  <caption className="mb-3 text-left">
                    <span className="block text-base font-bold text-[#1C241E]">Weight measurements</span>
                    <span className="mt-1 block text-stone-600">The same weigh-ins as the chart, from oldest to newest.</span>
                  </caption>
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-700">
                      <th scope="col" className="w-[28%] py-2 pr-1">Date</th>
                      <th scope="col" className="w-[24%] py-2 pr-1">Weight</th>
                      <th scope="col" className="w-[29%] py-2 pr-1">Notes</th>
                      <th scope="col" className="w-[19%] py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {weights.map((w) => (
                      <tr key={w.id} className="align-top">
                        <th scope="row" className="break-words py-3 pr-1.5 font-semibold">
                          <time dateTime={w.recordedAt}>{w.recordedAt}</time>
                        </th>
                        <td className="break-words py-3 pr-1.5 font-semibold text-[#1C241E]">
                          {formatWeight(w.weightGrams, settings?.weightUnit)}
                        </td>
                        <td className="break-words py-3 pr-1.5 text-stone-600">{w.notes || '—'}</td>
                        <td className="py-1.5">
                          <div className="flex flex-wrap justify-end gap-1">
                            <button type="button" disabled={savingWeight} onClick={() => startEditWeight(w)}
                              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 focus-visible:outline-2 disabled:opacity-50"
                              title="Edit weight" aria-label={`Edit weight recorded ${w.recordedAt}`}>
                              <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" disabled={savingWeight} onClick={(event) => askDeleteWeight(w, event.currentTarget)}
                              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-stone-600 hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 disabled:opacity-50"
                              title="Delete weight" aria-label={`Delete weight recorded ${w.recordedAt}`}>
                              <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 h-fit">
            <h2 className="font-bold text-base mb-3 flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#1B4332]" /> {editingWeightId ? 'Edit Weight Log' : 'Log Weight'}
            </h2>
            <form aria-label="Weight log form" aria-busy={savingWeight} onSubmit={handleLogWeight} className="space-y-3">
              {weightFeedback}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor={weightFieldId + '-pounds'} className="block text-xs font-semibold text-stone-700 mb-1">Pounds</label>
                  <input
                    type="number"
                    min="0"
                    id={weightFieldId + '-pounds'}
                    disabled={savingWeight}
                    value={weightLbs}
                    onChange={(e) => setWeightLbs(e.target.value)}
                    placeholder="3"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor={weightFieldId + '-ounces'} className="block text-xs font-semibold text-stone-700 mb-1">Ounces</label>
                  <input
                    type="number"
                    min="0"
                    max="15.9"
                    step="0.1"
                    id={weightFieldId + '-ounces'}
                    disabled={savingWeight}
                    value={weightOz}
                    onChange={(e) => setWeightOz(e.target.value)}
                    placeholder="12"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label htmlFor={weightFieldId + '-date'} className="block text-xs font-semibold text-stone-700 mb-1">Date</label>
                <input
                  type="date"
                  id={weightFieldId + '-date'}
                  disabled={savingWeight}
                  value={weightDate}
                  onChange={(e) => setWeightDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label htmlFor={weightFieldId + '-notes'} className="block text-xs font-semibold text-stone-700 mb-1">Notes</label>
                <input
                  id={weightFieldId + '-notes'}
                  disabled={savingWeight}
                  value={weightNote}
                  onChange={(e) => setWeightNote(e.target.value)}
                  placeholder="Pre-show check"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div className="flex gap-2">
                {editingWeightId && (
                  <button
                    type="button"
                    disabled={savingWeight}
                    onClick={resetWeightForm}
                    className="px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingWeight || sameQueuedWeight}
                  className="flex-1 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-semibold cursor-pointer"
                >
                  {savingWeight ? 'Saving…' : editingWeightId ? 'Update Weight' : 'Save Weight'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Litters & Offspring Tab */}
      {tab === 'litters' && (
        <div className="grid md:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
            <h2 className="font-bold text-base mb-3">Litters ({litters.length})</h2>
            {litters.length === 0 ? (
              <p className="text-sm text-stone-500">No litters recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {litters.map((l) => (
                  <Link
                    key={l.id}
                    to={`/litters/${l.id}`}
                    className="block p-3 rounded-xl border border-stone-200 hover:border-[#1B4332]"
                  >
                    <div className="flex justify-between text-sm font-semibold">
                      <span>{l.code}</span>
                      <span className="text-xs uppercase text-[#1B4332]">{l.status}</span>
                    </div>
                    <div className="text-xs text-stone-600 mt-0.5">
                      {l.sireNameSnapshot} × {l.damNameSnapshot}
                    </div>
                    <div className="text-xs text-stone-500 mt-1">
                      Bred {l.bredDate} • Born alive: {l.bornAlive}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <OffspringDirectory key={rabbit.id} offspring={offspring} />
        </div>
      )}

      {/* Health & Shows Tab */}
      {tab === 'records' && (
        <div className="grid md:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
            <h2 className="font-bold text-base mb-3">Health Records ({health.length})</h2>
            {health.length === 0 ? (
              <p className="text-sm text-stone-500">No health logs for this rabbit.</p>
            ) : (
              <div className="space-y-2.5">
                {health.map((h) => (
                  <div key={h.id} className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-sm">
                    <div className="flex justify-between font-semibold">
                      <span>{h.title}</span>
                      <span className="text-xs text-stone-500">{h.date}</span>
                    </div>
                    {h.medication && <div className="text-xs text-stone-600 mt-1">{h.medication} ({h.dosage})</div>}
                    {h.withdrawalDays ? (
                      <div className="text-xs text-amber-700 font-semibold mt-1">
                        Withdrawal: {h.withdrawalDays} days
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
            <h2 className="font-bold text-base mb-3">Show History ({shows.length})</h2>
            {shows.length === 0 ? (
              <p className="text-sm text-stone-500">No shows logged for this rabbit.</p>
            ) : (
              <div className="space-y-2.5">
                {shows.map((s) => (
                  <div key={s.id} className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-sm">
                    <div className="flex justify-between items-center font-semibold">
                      <span>{s.showName}</span>
                      {s.wonLeg && (
                        <span className="text-[11px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-bold">
                          LEG WON
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-stone-600 mt-0.5">
                      {s.showDate} • {s.placement} ({s.rabbitClass}) • Judge: {s.judge || '—'}
                    </div>
                    {s.remarks && <div className="text-xs text-stone-500 italic mt-1">&ldquo;{s.remarks}&rdquo;</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Rabbit Modal */}
      {showEditRabbit && editForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-xl border border-[#E5E2D8]">
            <div className="sticky top-0 bg-white px-6 py-4 border-b border-stone-200 flex items-center justify-between z-10">
              <h2 className="min-w-0 font-bold text-lg text-[#1C241E] [overflow-wrap:anywhere]">Edit {rabbit.name}</h2>
              <button
                type="button"
                onClick={() => setShowEditRabbit(false)}
                className="ml-2 shrink-0 p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditRabbit} className="p-6 space-y-4">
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
                      setEditForm((f: any) => ({
                        ...f,
                        species: sp.id as Species,
                        breed:
                          sp.id === 'cavy' && ARBA_BREEDS.includes(f.breed) && !ARBA_CAVY_BREEDS.includes(f.breed)
                            ? sp.defaultBreed
                            : sp.id === 'rabbit' && ARBA_CAVY_BREEDS.includes(f.breed) && !ARBA_BREEDS.includes(f.breed)
                              ? sp.defaultBreed
                              : f.breed,
                      }))
                    }
                    className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                      (editForm.species || 'rabbit') === sp.id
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
                    value={editForm.prefix}
                    onChange={(e) => setEditForm({ ...editForm, prefix: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Name *</label>
                  <input
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    placeholder={editForm.species === 'cavy' ? 'e.g. Pippin' : 'e.g. Clover'}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    {editForm.species === 'cavy' ? 'ARBA Ear Tag #' : 'Ear Tattoo / ID'}
                  </label>
                  <input
                    value={editForm.tattoo}
                    onChange={(e) => setEditForm({ ...editForm, tattoo: e.target.value })}
                    placeholder={editForm.species === 'cavy' ? 'e.g. CV104' : 'e.g. MB08'}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Breeder Name / Rabbitry (shown on pedigree)</label>
                <input
                  value={editForm.breederName}
                  onChange={(e) => setEditForm({ ...editForm, breederName: e.target.value })}
                  placeholder={settings?.name || 'e.g. Meadowbrook Rabbitry'}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Sex</label>
                  <select
                    value={editForm.sex}
                    onChange={(e) => setEditForm({ ...editForm, sex: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="doe">{editForm.species === 'cavy' ? 'Sow (Female)' : 'Doe (Female)'}</option>
                    <option value="buck">{editForm.species === 'cavy' ? 'Boar (Male)' : 'Buck (Male)'}</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Breed</label>
                  <input
                    list="edit-arba-breeds"
                    value={editForm.breed}
                    onChange={(e) => setEditForm({ ...editForm, breed: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                  <datalist id="edit-arba-breeds">
                    {getBreedsForSpecies(editForm.species || 'rabbit').map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={editForm.dob}
                    onChange={(e) => setEditForm({ ...editForm, dob: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Cage #</label>
                  <input
                    value={editForm.cage}
                    onChange={(e) => setEditForm({ ...editForm, cage: e.target.value })}
                    placeholder="A-05"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>

              <VarietyGenotypeFields
                species={editForm.species || 'rabbit'}
                variety={editForm.variety}
                genotype={editForm.genotype}
                genotypeError={editGenotypeError}
                onChange={({ variety, genotype }) => {
                  setEditForm((prev: any) => ({ ...prev, variety, genotype }));
                  if (genotype.trim()) setEditGenotypeError('');
                }}
              />

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Weight (lbs)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={editForm.weightLbs}
                    onChange={(e) => setEditForm({ ...editForm, weightLbs: e.target.value })}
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
                    value={editForm.weightOz}
                    onChange={(e) => setEditForm({ ...editForm, weightOz: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Status</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="active">Active Breeder</option>
                    <option value="junior">Junior / Keeper</option>
                    {rabbit.status === 'for_sale' && <option value="for_sale">For Sale (manage on For Sale page)</option>}
                    <option value="sold">Sold</option>
                    <option value="butchered">Butchered</option>
                    <option value="deceased">Deceased</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">ARBA Reg #</label>
                  <input
                    value={editForm.registrationNumber}
                    onChange={(e) => setEditForm({ ...editForm, registrationNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">GC #</label>
                  <input
                    value={editForm.gcNumber}
                    onChange={(e) => setEditForm({ ...editForm, gcNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <EditAnimalParentChoice label="Sire (Father)" value={editForm.sireId}
                  originalId={rabbit.sireId} originalName={rabbit.sireName}
                  choices={allRabbits.filter((r) => r.id !== rabbit.id && (r.sex === 'buck' || r.id === editForm.sireId || r.id === rabbit.sireId))}
                  onChange={(sireId) => setEditForm({ ...editForm, sireId })} />
                <EditAnimalParentChoice label="Dam (Mother)" value={editForm.damId}
                  originalId={rabbit.damId} originalName={rabbit.damName}
                  choices={allRabbits.filter((r) => r.id !== rabbit.id && (r.sex === 'doe' || r.id === editForm.damId || r.id === rabbit.damId))}
                  onChange={(damId) => setEditForm({ ...editForm, damId })} />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Max Miles to Meet a Delivery Route (For-Sale Listings)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max="2000"
                    placeholder={`Default (${settings?.maxRouteMeetMiles ?? 50} mi)`}
                    value={editForm.routeMeetMiles}
                    onChange={(e) => setEditForm({ ...editForm, routeMeetMiles: e.target.value })}
                    className="w-40 px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                  <span className="text-[11px] text-stone-500">
                    Leave blank to use your Settings default ({settings?.maxRouteMeetMiles ?? 50} mi), or enter 0 for local pickup only.
                  </span>
                </div>
              </div>
              <RabbitRoutePinsEditor rabbitId={rabbit.id} />

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  placeholder="Type, temperament, coat density, ear carriage..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <p className="text-xs text-stone-600">Manage public sharing separately in the Pedigree tab.</p>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditRabbit(false)}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Ancestor Modal */}
      <dialog ref={ancestorDialog} aria-labelledby="ancestor-dialog-title"
        onCancel={(event) => { event.preventDefault(); dismissAncestor(); }}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          if (event.shiftKey && (event.target === ancestorTitle.current || event.target === ancestorClose.current)) {
            event.preventDefault();
            ancestorSubmit.current?.focus();
          } else if (!event.shiftKey && event.target === ancestorSubmit.current) {
            event.preventDefault();
            ancestorClose.current?.focus();
          }
        }}
        className="no-print m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-2xl bg-white p-3 shadow-xl backdrop:bg-black/50 sm:p-5">
        {ancestorTarget && (
          <>
            <div className="mb-4 flex items-start justify-between gap-2">
              <h3 id="ancestor-dialog-title" ref={ancestorTitle} tabIndex={-1} className="min-w-0 break-words text-base font-bold">
                Add Pedigree {ancestorTarget.role === 'sire' ? 'Sire (Buck)' : 'Dam (Doe)'}
              </h3>
              <button type="button" ref={ancestorClose} onClick={dismissAncestor} aria-label="Close"
                className="shrink-0 rounded-lg p-1 hover:bg-stone-100">
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleAddAncestor} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Prefix"
                  value={ancestorForm.prefix}
                  onChange={(e) => setAncestorForm({ ...ancestorForm, prefix: e.target.value })}
                  className="min-w-0 px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
                <input
                  required
                  placeholder="Name *"
                  value={ancestorForm.name}
                  onChange={(e) => setAncestorForm({ ...ancestorForm, name: e.target.value })}
                  className="min-w-0 px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <input
                placeholder="Breeder Name / Rabbitry (optional)"
                value={ancestorForm.breederName}
                onChange={(e) => setAncestorForm({ ...ancestorForm, breederName: e.target.value })}
                className="min-w-0 w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Tattoo"
                  value={ancestorForm.tattoo}
                  onChange={(e) => setAncestorForm({ ...ancestorForm, tattoo: e.target.value })}
                  className="min-w-0 px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                />
                <input
                  placeholder="Variety / Color"
                  value={ancestorForm.variety}
                  onChange={(e) => setAncestorForm({ ...ancestorForm, variety: e.target.value })}
                  className="min-w-0 px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <input
                placeholder="Genotype (e.g. aa BB CC Dd ee)"
                value={ancestorForm.genotype}
                onChange={(e) => setAncestorForm({ ...ancestorForm, genotype: e.target.value })}
                className="min-w-0 w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="ARBA Reg #"
                  value={ancestorForm.registrationNumber}
                  onChange={(e) => setAncestorForm({ ...ancestorForm, registrationNumber: e.target.value })}
                  className="min-w-0 px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
                <input
                  placeholder="GC #"
                  value={ancestorForm.gcNumber}
                  onChange={(e) => setAncestorForm({ ...ancestorForm, gcNumber: e.target.value })}
                  className="min-w-0 px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={dismissAncestor}
                  className="min-w-0 max-w-full break-words rounded-xl border border-stone-300 px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  ref={ancestorSubmit}
                  className="min-w-0 max-w-full cursor-pointer break-words rounded-xl bg-[#1B4332] px-4 py-2 text-sm font-semibold text-white"
                >
                  Save Ancestor
                </button>
              </div>
            </form>
          </>
        )}
      </dialog>

      <dialog ref={weightDeleteDialog} aria-labelledby="delete-weight-heading" aria-describedby="delete-weight-details"
        onCancel={(event) => {
          event.preventDefault();
          if (!weightDeleteRequest.current) closeWeightDeletion(true);
        }}
        className="no-print m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 shadow-xl backdrop:bg-black/50">
        {weightDeleteTarget && (
          <>
            <h2 id="delete-weight-heading" className="font-bold text-lg">Delete weight measurement?</h2>
            <p id="delete-weight-details" className="mt-2 text-sm text-stone-700">
              Delete <strong>{formatWeight(weightDeleteTarget.weightGrams, settings?.weightUnit)}</strong> recorded on{' '}
              <time dateTime={weightDeleteTarget.recordedAt}>{weightDeleteTarget.recordedAt}</time>? This cannot be undone.
            </p>
            {weightDeleteTarget.notes && <p className="mt-2 break-words text-sm">{weightDeleteTarget.notes}</p>}
            {weightDeleteError && <p role="alert" className="mt-2 text-sm text-red-800">{weightDeleteError}</p>}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" autoFocus disabled={weightDeleting} onClick={() => closeWeightDeletion(true)}
                className="workspace-button min-h-11">Cancel</button>
              <button type="button" disabled={weightDeleting} onClick={() => void deleteWeight()}
                className="workspace-button min-h-11">{weightDeleting ? 'Deleting…' : 'Delete measurement'}</button>
            </div>
          </>
        )}
      </dialog>

      <dialog ref={pedigreeShareDialog} aria-labelledby="pedigree-share-title" aria-describedby="pedigree-share-impact"
        onCancel={(event) => {
          event.preventDefault();
          if (!pedigreeShareRequest.current) closePedigreeSharingReview();
        }}
        className="no-print m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 shadow-xl backdrop:bg-black/50">
        {pedigreeShareTarget && (
          <>
            <h2 id="pedigree-share-title" className="font-bold text-lg">
              {pedigreeShareTarget.makePublic ? 'Make this pedigree public?' : 'Turn off public pedigree sharing?'}
            </h2>
            <p id="pedigree-share-impact" className="mt-2 text-sm text-stone-700">
              {pedigreeShareTarget.makePublic
                ? 'Anyone with the link can see this pedigree without signing in.'
                : 'Previously shared links will stop opening for signed-out visitors. You can still view the pedigree while signed in.'}
            </p>
            {pedigreeShareError && <p role="alert" className="mt-2 text-sm text-red-800">{pedigreeShareError}</p>}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" autoFocus disabled={pedigreeShareSaving} className="workspace-button min-h-11"
                onClick={closePedigreeSharingReview}>Cancel</button>
              <button type="button" disabled={pedigreeShareSaving} className="workspace-button min-h-11"
                onClick={() => void savePedigreeSharing()}>
                {pedigreeShareSaving ? 'Saving…' : pedigreeShareTarget.makePublic ? 'Confirm public sharing' : 'Confirm turning off sharing'}
              </button>
            </div>
          </>
        )}
      </dialog>

      {/* Sell & Transfer Pedigree Modal */}
      {showTransferModal && (
        <SellTransferModal
          rabbit={rabbit}
          onClose={() => setShowTransferModal(false)}
          onCreated={() => load()}
        />
      )}
    </div>
  );
}

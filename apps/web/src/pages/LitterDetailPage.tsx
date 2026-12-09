import { checkLitterDates, LITTER_DATE_FIELDS, LITTER_DATE_LABELS, localDateKey } from '@rabbittree/shared';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, ClipboardList, Pencil, Plus, Printer, Scale, Trash2, X } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatWeight, lbsOzToGramsExact, type Kit, type Litter, type LitterLog, type LitterLogEventType, type Task } from '@rabbittree/shared';
import { apiFetch, getOfflineQueue, isOfflineQueued, type OfflineQueuedResult } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { BatchWeighKits } from '../components/BatchWeighKits';
import { VarietyGenotypeFields } from '../components/VarietyGenotypeFields';

interface LitterDetailPayload {
  litter: Litter;
  kits: Kit[];
  tasks: Task[];
  logs: LitterLog[];
  stats: {
    livingCount: number;
    survivalPercent: number | null;
    totalLitterWeightGrams: number | null;
    avgKitWeightGrams: number | null;
    butcheredCount: number;
    totalDressedGrams: number | null;
    avgDressOutPercent: number | null;
  };
  financials: { incomeCents: number; expenseCents: number; netCents: number };
}

interface LitterDeletionImpact {
  code: string;
  removed: { kits: number; kitWeights: number; observationLogs: number };
  retained: { tasks: number; promotedAnimals: number; ledgerEntries: number; fosterHistory: number };
  records: { kits: string[]; observations: string[]; tasks: string[]; animals: string[] };
  blocker: string | null;
  version: string;
}

const LITTER_EVENT_PRESETS: Array<{ type: LitterLogEventType; label: string }> = [
  { type: 'nest_box_in', label: 'Nest Box Placed' },
  { type: 'fur_pulled', label: 'Fur Pulled' },
  { type: 'kindled', label: 'Kindled' },
  { type: 'eyes_opened', label: 'Eyes Opened' },
  { type: 'out_of_nest', label: 'Out of Nest Box' },
  { type: 'fostered', label: 'Fostered Kit(s)' },
  { type: 'tattooed', label: 'Kits Tattooed' },
  { type: 'sexed', label: 'Kits Sexed' },
  { type: 'weaned', label: 'Weaned' },
  { type: 'harvested', label: 'Harvested' },
  { type: 'health', label: 'Health Check' },
  { type: 'note', label: 'General Note' },
];

const CHART_COLORS = ['#1B4332', '#2563EB', '#DB2777', '#D97706', '#7C3AED', '#059669', '#DC2626', '#0891B2'];

export function LitterDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, settings } = useAuth();
  const [data, setData] = useState<LitterDetailPayload | null>(null);
  const [kindleDate, setKindleDate] = useState(localDateKey(undefined, settings?.timeZone ?? undefined));
  const [bornAlive, setBornAlive] = useState('');
  const [bornDead, setBornDead] = useState('');
  const [weightKitId, setWeightKitId] = useState<string | null>(null);
  const [kitWeightLbs, setKitWeightLbs] = useState('');
  const [kitWeightOz, setKitWeightOz] = useState('');
  const [showEditLitter, setShowEditLitter] = useState(false);
  const [litterForm, setLitterForm] = useState<any>(null);
  const [editingKit, setEditingKit] = useState<Kit | null>(null);
  const addKitLock = useRef<symbol | null>(null);
  const editKitLock = useRef<symbol | null>(null);
  const [addingKit, setAddingKit] = useState(false);
  const [savingKit, setSavingKit] = useState(false);
  const [editKitError, setEditKitError] = useState('');
  const [kitNote, setKitNote] = useState<{ error: boolean; text: string } | null>(null);
  const [fosterKit, setFosterKit] = useState<Kit | null>(null);
  const [fosterChoices, setFosterChoices] = useState<Litter[]>([]);
  const [fosterDestination, setFosterDestination] = useState('');
  const [fosterDate, setFosterDate] = useState('');
  const [fosterNotes, setFosterNotes] = useState('');
  const [fosterError, setFosterError] = useState('');
  const [fosterNotice, setFosterNotice] = useState<{ destinationId: string; destinationCode: string } | null>(null);
  const [savingFoster, setSavingFoster] = useState(false);
  const [loadingFosterChoices, setLoadingFosterChoices] = useState(false);
  const fosterRequest = useRef<{ fingerprint: string; operationId: string } | null>(null);
  const fosterDialog = useRef<HTMLDialogElement>(null);
  const fosterTitleId = React.useId();
  const fosterOpen = Boolean(fosterKit);

  useEffect(() => {
    const dialog = fosterDialog.current;
    if (fosterOpen && dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [fosterOpen]);
  const [deletePreviewId, setDeletePreviewId] = useState<string | null>(null);
  const [deleteImpact, setDeleteImpact] = useState<LitterDeletionImpact | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [loadingDeleteImpact, setLoadingDeleteImpact] = useState(false);
  const [deletingLitter, setDeletingLitter] = useState(false);
  const deleteInFlight = useRef(false);
  const deletePreviewSequence = useRef(0);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const deleteTitle = React.useId();
  const deleteOpen = Boolean(id && deletePreviewId === id);
  useEffect(() => {
    const dialog = deleteDialog.current;
    if (deleteOpen && dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [deleteOpen]);
  useEffect(() => () => { deletePreviewSequence.current++; }, [id]);

  const [dateError, setDateError] = useState('');
  const [allowDateCorrection, setAllowDateCorrection] = useState(false);
  const [dateCorrectionReason, setDateCorrectionReason] = useState('');
  const [savingLitter, setSavingLitter] = useState(false);
  const [kitFilter, setKitFilter] = useState('all');
  const [kitSearch, setKitSearch] = useState('');
  const [kitStatus, setKitStatus] = useState('');
  const [promotion, setPromotion] = useState<{ kit: Kit; rabbitId?: string } | null>(null);
  const [promotionError, setPromotionError] = useState('');
  const [promoting, setPromoting] = useState(false);
  const promotionDialog = useRef<HTMLDialogElement>(null);
  const promotionTitle = React.useId();
  const kitTable = useRef<HTMLDivElement>(null);
  const kitFilterRef = useRef<HTMLSelectElement>(null);
  const promotionScroll = useRef({ x: 0, y: 0, tableX: 0 });
  const promotionOpen = promotion !== null;

  useEffect(() => {
    const dialog = promotionDialog.current;
    if (promotionOpen && dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [promotionOpen]);

  const dateCheck = checkLitterDates(litterForm || {});
  const changedDates = Boolean(litterForm && data && LITTER_DATE_FIELDS.some(
    (field) => (litterForm[field] || null) !== (data.litter[field] || null)));
  const chronologyNeedsCorrection = changedDates && Object.keys(dateCheck.contradictions).length > 0;
  const invalidDate = changedDates && Object.keys(dateCheck.invalid).length > 0;
  const dateCorrectionReady = allowDateCorrection && dateCorrectionReason.trim().length >= 8;

  // Litter Journal Log state
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [journalBusy, setJournalBusy] = useState<'save' | 'delete' | null>(null);
  const journalOperation = useRef<symbol | null>(null);
  const [journalError, setJournalError] = useState('');
  const [journalStatus, setJournalStatus] = useState('');
  const [deleteLogTarget, setDeleteLogTarget] = useState<LitterLog | null>(null);
  const [deleteLogError, setDeleteLogError] = useState('');
  const deleteLogDialog = useRef<HTMLDialogElement>(null);
  const deleteLogTrigger = useRef<HTMLButtonElement | null>(null);
  const journalHeading = useRef<HTMLHeadingElement>(null);
  const logTitleInput = useRef<HTMLInputElement>(null);
  const [logForm, setLogForm] = useState({
    eventType: 'note' as LitterLogEventType,
    eventDate: localDateKey(undefined, settings?.timeZone ?? undefined),
    title: '',
    notes: '',
  });

  const loadSequence = useRef(0);
  async function load() {
    if (!id) return;
    const sequence = ++loadSequence.current;
    const res = await apiFetch<LitterDetailPayload>(`/litters/${id}`);
    if (sequence !== loadSequence.current) return;
    setData(res);
    if (res.litter.kindleDate) setKindleDate(res.litter.kindleDate);
  }

  useEffect(() => {
    setFosterNotice(null);
    setKitFilter('all');
    setKitSearch('');
    setKitStatus('');
    setBornAlive('');
    setBornDead('');
    setKindleDate(localDateKey(undefined, settings?.timeZone ?? undefined));
    setAddingKit(false);
    setSavingKit(false);
    setEditingKit(null);
    setEditKitError('');
    setKitNote(null);
    load();
    return () => { addKitLock.current = null; editKitLock.current = null; };
  }, [id]);

  async function saveDateAction(patch: object) {
    if (!id) return;
    setDateError('');
    try {
      const updated = await apiFetch<Litter | OfflineQueuedResult>(`/litters/${id}`, { method: 'PUT', body: JSON.stringify(patch) });
      if (isOfflineQueued(updated)) {
        setDateError('Date change queued for sync. The litter still shows its last confirmed dates.');
        return;
      }
      await load();
    } catch (error) {
      setDateError(error instanceof Error ? error.message : 'Could not save the litter dates.');
    }
  }

  function recordPalpation(result: 'positive' | 'negative') {
    void saveDateAction({
      palpationResult: result,
      palpationDate: localDateKey(undefined, settings?.timeZone ?? undefined),
    });
  }

  function recordKindling(e: React.FormEvent) {
    e.preventDefault();
    if (!kindleDate || !/^\d+$/.test(bornAlive) || !/^\d+$/.test(bornDead) ||
      Number(bornAlive) > 20 || Number(bornDead) > 20) {
      setDateError('Enter a birth date and both observed counts; use 0 when none were observed.');
      return;
    }
    void saveDateAction({
      kindleDate,
      bornAlive: Number(bornAlive),
      bornDead: Number(bornDead),
      autoGenerateKits: true,
    });
  }

  function markWeaned() {
    void saveDateAction({ weanDate: localDateKey(undefined, settings?.timeZone ?? undefined), status: 'weaned' });
  }

  async function updateKit(kitId: string, patch: Partial<Kit>) {
    await apiFetch(`/kits/${kitId}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    load();
  }

  async function logKitWeight(e: React.FormEvent) {
    e.preventDefault();
    const lbs = Number(kitWeightLbs || 0);
    const oz = Number(kitWeightOz || 0);
    const exactGrams = lbsOzToGramsExact(lbs, oz);
    if (!weightKitId || !Number.isFinite(exactGrams) || exactGrams <= 0) return;
    await apiFetch(`/kits/${weightKitId}/weights`, {
      method: 'POST',
      body: JSON.stringify({ weightGrams: exactGrams }),
    });
    setWeightKitId(null);
    setKitWeightLbs('');
    setKitWeightOz('');
    load();
  }

  function openPromotion(kit: Kit) {
    promotionScroll.current = { x: window.scrollX, y: window.scrollY, tableX: kitTable.current?.scrollLeft || 0 };
    setPromotionError('');
    setPromotion({ kit });
  }

  function closePromotion() {
    if (promoting || !promotion) return;
    const { kit, rabbitId } = promotion;
    setPromotion(null);
    requestAnimationFrame(() => {
      const focus = document.getElementById(`kit-${kit.id}-${rabbitId ? 'rabbit' : 'promote'}`) || kitFilterRef.current;
      focus?.focus({ preventScroll: true });
      const { x, y, tableX } = promotionScroll.current;
      window.scrollTo(x, y);
      if (kitTable.current) kitTable.current.scrollLeft = tableX;
    });
  }

  async function promoteKit() {
    if (!promotion || promoting) return;
    const { kit } = promotion;
    setPromoting(true);
    setPromotionError('');
    try {
      const res = await apiFetch<{ rabbit: { id: string } }>(`/kits/${kit.id}/promote`, {
        method: 'POST',
        body: JSON.stringify({ name: kit.name, status: 'junior', variety: kit.variety, genotype: kit.genotype }),
      });
      setData((old) => old ? {
        ...old,
        kits: old.kits.map((item) => item.id === kit.id
          ? { ...item, status: 'kept', promotedRabbitId: res.rabbit.id }
          : item),
      } : old);
      setPromotion({ kit, rabbitId: res.rabbit.id });
      requestAnimationFrame(() => promotionDialog.current?.querySelector('button')?.focus({ preventScroll: true }));
    } catch (error) {
      setPromotionError(error instanceof Error ? error.message : 'Could not promote this kit.');
    } finally {
      setPromoting(false);
    }
  }

  async function addSingleKit() {
    if (!id || !data || data.litter.id !== id || addKitLock.current) return;
    const operation = Symbol();
    addKitLock.current = operation;
    setAddingKit(true);
    setKitNote(null);
    try {
      const result = await apiFetch<Kit | OfflineQueuedResult>(`/litters/${id}/kits`, {
        method: 'POST', body: JSON.stringify({ name: `Kit #${data.kits.length + 1}` }),
      });
      if (addKitLock.current !== operation) return;
      if (isOfflineQueued(result)) {
        const failed = getOfflineQueue().find((item) => item.id === result.id)?.failure;
        if (failed) throw new Error(failed);
        setKitNote({ error: false, text: 'New kit queued. Check the outbox for confirmation.' });
      } else {
        setKitNote({ error: false, text: 'Kit added.' });
        await load().catch(() => {
          if (addKitLock.current === operation) setKitNote({ error: false, text: 'Kit added. Refresh to see the updated litter.' });
        });
      }
    } catch (error) {
      if (addKitLock.current === operation) setKitNote({ error: true, text: error instanceof Error
        ? `Could not add kit: ${error.message}` : 'Could not add kit. Try again.' });
    } finally {
      if (addKitLock.current === operation) {
        addKitLock.current = null;
        setAddingKit(false);
      }
    }
  }

  async function openFoster(kit: Kit) {
    if (!data) return;
    setFosterKit(kit);
    setFosterError('');
    setFosterChoices([]);
    setFosterDestination('');
    setFosterDate(localDateKey(undefined, settings?.timeZone ?? undefined));
    setFosterNotes('');
    setLoadingFosterChoices(true);
    fosterRequest.current = null;
    try {
      const entries = await apiFetch<Litter[]>('/litters');
      setFosterChoices(entries.filter((entry) => entry.id !== id && entry.species === data.litter.species
        && entry.kindleDate && ['kindled', 'weaned'].includes(entry.status)));
    } catch (error) {
      setFosterError(error instanceof Error ? error.message : 'Could not load litters.');
    } finally {
      setLoadingFosterChoices(false);
    }
  }

  async function moveFosterKit(event: React.FormEvent) {
    event.preventDefault();
    const destination = fosterChoices.find((entry) => entry.id === fosterDestination);
    if (!id || !fosterKit || !destination || !fosterDate || savingFoster) return;
    const payload = { kitId: fosterKit.id, destinationLitterId: destination.id, fosteredOn: fosterDate, notes: fosterNotes.trim() };
    const fingerprint = JSON.stringify(payload);
    if (fosterRequest.current?.fingerprint !== fingerprint) {
      fosterRequest.current = { fingerprint, operationId: crypto.randomUUID() };
    }
    setSavingFoster(true);
    setFosterError('');
    try {
      await apiFetch(`/litters/${id}/foster`, {
        method: 'POST', body: JSON.stringify({ ...payload, operationId: fosterRequest.current.operationId }),
      });
      setFosterKit(null);
      setFosterNotice({ destinationId: destination.id, destinationCode: destination.code });
      void load().catch(() => {});
    } catch (error) {
      setFosterError(error instanceof Error ? error.message : 'Could not move this kit.');
    } finally {
      setSavingFoster(false);
    }
  }

  async function reviewLitterDeletion() {
    if (!id) return;
    const sequence = ++deletePreviewSequence.current;
    setDeletePreviewId(id);
    setDeleteImpact(null);
    setDeleteError('');
    setLoadingDeleteImpact(true);
    try {
      const impact = await apiFetch<LitterDeletionImpact>(`/litters/${id}/deletion-impact`, { offlineCache: false, cache: 'no-store' });
      if (sequence === deletePreviewSequence.current) setDeleteImpact(impact);
    } catch (error) {
      if (sequence === deletePreviewSequence.current) {
        setDeleteError(error instanceof Error ? error.message : 'Could not load the deletion preview.');
      }
    } finally {
      if (sequence === deletePreviewSequence.current) setLoadingDeleteImpact(false);
    }
  }

  function cancelLitterDeletion() {
    if (deleteInFlight.current) return;
    deletePreviewSequence.current++;
    deleteDialog.current?.close();
    setDeletePreviewId(null);
    deleteTrigger.current?.focus();
  }

  async function deleteLitter() {
    if (!id || !deleteOpen || !deleteImpact || deleteImpact.blocker || deleteInFlight.current) return;
    const sequence = deletePreviewSequence.current;
    deleteInFlight.current = true;
    setDeletingLitter(true);
    setDeleteError('');
    try {
      // A destructive preview-based operation must not be queued for later replay.
      const signal = new AbortController().signal;
      await apiFetch(`/litters/${id}?preview=${encodeURIComponent(deleteImpact.version)}`, { method: 'DELETE', signal });
      if (sequence === deletePreviewSequence.current) navigate('/litters');
    } catch (error) {
      if (sequence === deletePreviewSequence.current) {
        setDeleteImpact(null);
        setDeleteError(error instanceof Error ? error.message : 'Could not delete this litter.');
      }
    } finally {
      deleteInFlight.current = false;
      setDeletingLitter(false);
    }
  }

  function openEditLitter() {
    if (!data) return;
    const l = data.litter;
    setDateError('');
    setAllowDateCorrection(false);
    setDateCorrectionReason('');
    setLitterForm({
      code: l.code,
      breed: l.breed,
      bredDate: l.bredDate,
      palpationDate: l.palpationDate || '',
      fallOffs: l.fallOffs,
      palpationResult: l.palpationResult,
      expectedDueDate: l.expectedDueDate || '',
      kindleDate: l.kindleDate || '',
      weanDate: l.weanDate || '',
      cage: l.cage,
      bornAlive: l.kindleDate || l.bornAlive > 0 || l.bornDead > 0 ? String(l.bornAlive) : '',
      bornDead: l.kindleDate || l.bornAlive > 0 || l.bornDead > 0 ? String(l.bornDead) : '',
      fosteredIn: l.fosteredIn,
      fosteredOut: l.fosteredOut,
      status: l.status,
      notes: l.notes,
    });
    setShowEditLitter(true);
  }

  async function saveEditLitter(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !litterForm || savingLitter || invalidDate || (chronologyNeedsCorrection && !dateCorrectionReady)) return;
    setDateError('');
    setSavingLitter(true);
    try {
      const updated = await apiFetch<Litter | OfflineQueuedResult>(`/litters/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...litterForm,
          fallOffs: Number(litterForm.fallOffs),
          bornAlive: litterForm.bornAlive === '' ? undefined : Number(litterForm.bornAlive),
          bornDead: litterForm.bornDead === '' ? undefined : Number(litterForm.bornDead),
          fosteredIn: Number(litterForm.fosteredIn) === data?.litter.fosteredIn ? undefined : Number(litterForm.fosteredIn),
          fosteredOut: Number(litterForm.fosteredOut) === data?.litter.fosteredOut ? undefined : Number(litterForm.fosteredOut),
          palpationDate: litterForm.palpationDate || null,
          expectedDueDate: litterForm.expectedDueDate || null,
          kindleDate: litterForm.kindleDate || null,
          weanDate: litterForm.weanDate || null,
          dateCorrectionReason: chronologyNeedsCorrection ? dateCorrectionReason.trim() : undefined,
        }),
      });
      if (isOfflineQueued(updated)) {
        setDateError('Changes queued for sync. The litter still shows its last confirmed dates.');
        return;
      }
      setData((old) => old ? { ...old, litter: updated } : old);
      setShowEditLitter(false);
      void load().catch(() => {});
    } catch (error) {
      setDateError(error instanceof Error ? error.message : 'Could not save. Your changes are still in this form.');
    } finally {
      setSavingLitter(false);
    }
  }

  async function saveEditKit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingKit || editKitLock.current) return;
    const operation = Symbol();
    editKitLock.current = operation;
    setSavingKit(true);
    setEditKitError('');
    setKitNote(null);
    try {
      const result = await apiFetch<Kit | OfflineQueuedResult>(`/kits/${editingKit.id}`, {
        method: 'PUT', body: JSON.stringify({
          name: editingKit.name, tattoo: editingKit.tattoo, sex: editingKit.sex,
          variety: editingKit.variety, genotype: editingKit.genotype, status: editingKit.status,
          liveWeightGrams: editingKit.liveWeightGrams, dressedWeightGrams: editingKit.dressedWeightGrams,
          salePriceCents: editingKit.salePriceCents, notes: editingKit.notes,
        }),
      });
      if (editKitLock.current !== operation) return;
      if (isOfflineQueued(result)) {
        const failed = getOfflineQueue().find((item) => item.id === result.id)?.failure;
        if (failed) throw new Error(failed);
        setKitNote({ error: false, text: 'Kit update queued. The list shows its last confirmed details.' });
      } else {
        if (!result || result.id !== editingKit.id) {
          throw new Error('The server did not confirm the saved kit.');
        }
        // Reopening the editor before the full refresh must not read the old row.
        // Keep detail-only weight history; the update response does not include it.
        setData((current) => current && current.litter.id === id && result.litterId === id ? {
          ...current,
          kits: current.kits.map((kit) => kit.id === result.id ? { ...kit, ...result } : kit),
        } : current);
        setKitNote({ error: false, text: 'Kit updated.' });
        void load().catch(() => {});
      }
      setEditingKit(null);
    } catch (error) {
      if (editKitLock.current === operation) setEditKitError(error instanceof Error
        ? `Could not save kit: ${error.message}` : 'Could not save kit. Your edits are still here.');
    } finally {
      if (editKitLock.current === operation) {
        editKitLock.current = null;
        setSavingKit(false);
      }
    }
  }

  useEffect(() => {
    const dialog = deleteLogDialog.current;
    if (deleteLogTarget && dialog && !dialog.open) dialog.showModal();
  }, [deleteLogTarget]);

  useEffect(() => {
    setEditingLogId(null);
    setDeleteLogTarget(null);
    setDeleteLogError('');
    setJournalError('');
    setJournalStatus('');
    setJournalBusy(null);
    setLogForm({ eventType: 'note', eventDate: localDateKey(undefined, settings?.timeZone ?? undefined), title: '', notes: '' });
    return () => { journalOperation.current = null; };
  }, [id]);

  function resetLogEditor() {
    setEditingLogId(null);
    setJournalError('');
    setLogForm({ eventType: 'note', eventDate: localDateKey(undefined, settings?.timeZone ?? undefined), title: '', notes: '' });
  }

  async function saveLitterLog(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !logForm.title.trim() || journalOperation.current) return;
    const operation = Symbol('journal save');
    journalOperation.current = operation;
    setJournalBusy('save');
    setJournalError('');
    setJournalStatus('');
    try {
      await apiFetch(editingLogId ? `/litter-logs/${editingLogId}` : `/litters/${id}/logs`, {
        method: editingLogId ? 'PUT' : 'POST', body: JSON.stringify(logForm),
      });
      if (journalOperation.current !== operation) return;
      resetLogEditor();
      setJournalStatus('Observation saved.');
      try { await load(); }
      catch {
        if (journalOperation.current === operation) setJournalStatus('Observation saved, but the journal could not refresh.');
      }
    } catch (error) {
      if (journalOperation.current === operation) {
        setJournalError(error instanceof Error ? `Could not save observation: ${error.message}` : 'Could not save observation. Try again.');
      }
    } finally {
      if (journalOperation.current === operation) {
        journalOperation.current = null;
        setJournalBusy(null);
      }
    }
  }

  function askDeleteLitterLog(log: LitterLog, trigger: HTMLButtonElement) {
    if (journalOperation.current) return;
    deleteLogTrigger.current = trigger;
    setDeleteLogError('');
    setDeleteLogTarget(log);
  }

  function closeLogDeletion(restoreFocus = true) {
    deleteLogDialog.current?.close();
    setDeleteLogTarget(null);
    setDeleteLogError('');
    if (restoreFocus) deleteLogTrigger.current?.focus();
    else journalHeading.current?.focus();
  }

  async function deleteLitterLog() {
    if (!deleteLogTarget || journalOperation.current) return;
    const logId = deleteLogTarget.id;
    const operation = Symbol('journal deletion');
    journalOperation.current = operation;
    setJournalBusy('delete');
    setDeleteLogError('');
    setJournalStatus('');
    try {
      await apiFetch(`/litter-logs/${logId}`, { method: 'DELETE' });
      if (journalOperation.current !== operation) return;
      if (editingLogId === logId) resetLogEditor();
      setData((current) => current ? { ...current, logs: (current.logs ?? []).filter((log) => log.id !== logId) } : current);
      closeLogDeletion(false);
      setJournalStatus('Observation deleted.');
      try { await load(); }
      catch {
        if (journalOperation.current === operation) setJournalStatus('Observation deleted, but the journal could not refresh.');
      }
    } catch (error) {
      if (journalOperation.current === operation) {
        setDeleteLogError(error instanceof Error ? `Could not delete observation: ${error.message}` : 'Could not delete observation. Try again or cancel.');
      }
    } finally {
      if (journalOperation.current === operation) {
        journalOperation.current = null;
        setJournalBusy(null);
      }
    }
  }

  if (!data || data.litter.id !== id) {
    return <div className="py-12 text-center text-stone-500 text-sm">Loading litter...</div>;
  }

  const { litter, kits, logs = [], stats } = data;
  const kitQuery = kitSearch.trim().toLocaleLowerCase();
  const visibleKits = kits.filter((kit) =>
    (kitFilter === 'all' || (kitFilter === 'promoted') === Boolean(kit.promotedRabbitId)) &&
    (!kitStatus || kit.status === kitStatus) &&
    (!kitQuery || [kit.name, kit.tattoo].some((value) => value?.toLocaleLowerCase().includes(kitQuery))));
  const hiddenKits = kits.length - visibleKits.length;
  const isCavy = litter.species === 'cavy';

  // Build multi-kit growth curve dataset indexed by ageDays
  const ageMap = new Map<number, Record<string, number>>();
  for (const k of kits) {
    for (const w of k.weights || []) {
      if (w.ageDays == null) continue;
      const day = w.ageDays;
      const point = ageMap.get(day) ?? { day };
      point[k.id] = w.weightGrams;
      ageMap.set(day, point);
    }
  }
  const growthChartData = Array.from(ageMap.values()).sort((a, b) => a.day - b.day);
  const kitMeasurements = kits.flatMap((kit) => (kit.weights || []).map((weight) => ({ kit, weight })))
    .sort((a, b) => b.weight.recordedAt.localeCompare(a.weight.recordedAt) ||
      a.kit.name.localeCompare(b.kit.name) || a.weight.id.localeCompare(b.weight.id));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link to="/litters" className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-[#1B4332]">
          <ArrowLeft className="w-4 h-4" /> Back to Litters
        </Link>
        <div className="no-print flex items-center gap-2">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-stone-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print Sheet
          </button>
          <button
            onClick={openEditLitter}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit Litter
          </button>
          <button ref={deleteTrigger} type="button" aria-label="Review litter deletion" onClick={reviewLitterDeletion} className="p-2 rounded-xl text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {dateError && !showEditLitter && <p role="alert" className="text-sm text-red-800">{dateError}</p>}
      {deleteOpen && (
        <dialog ref={deleteDialog} aria-labelledby={deleteTitle}
          className="no-print w-11/12 max-w-md max-h-[85dvh] m-auto overflow-y-auto rounded-2xl bg-white p-5 backdrop:bg-black/50"
          onCancel={(event) => { event.preventDefault(); cancelLitterDeletion(); }}>
          <h2 id={deleteTitle} className="font-bold text-lg break-words">Delete litter {deleteImpact?.code ?? litter.code}?</h2>
          {loadingDeleteImpact && <p role="status" className="my-3 text-sm">Checking affected records…</p>}
          {deleteError && <p role="alert" className="my-3 text-sm text-red-800">{deleteError}</p>}
          {deleteImpact && (
            <div className="space-y-3 py-2 text-sm">
              {deleteImpact.blocker && <p role="alert" className="text-red-800">{deleteImpact.blocker}</p>}
              <p className="font-semibold">Permanently removed</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Kit records: {deleteImpact.removed.kits}</li>
                <li>Kit weight entries: {deleteImpact.removed.kitWeights}</li>
                <li>Litter observation entries: {deleteImpact.removed.observationLogs}</li>
              </ul>
              <p className="font-semibold">Kept</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Linked tasks (including Breed Chain tasks): {deleteImpact.retained.tasks}. They stay on your task list but are no longer linked to this litter.</li>
                <li>Promoted or linked herd animals: {deleteImpact.retained.promotedAnimals}. Their animal records and any weights already copied to them stay in the herd.</li>
                <li>Ledger entries: {deleteImpact.retained.ledgerEntries}. Their litter links are cleared.</li>
                <li>Foster history entries: {deleteImpact.retained.fosterHistory}. The history is kept, but this litter's link is cleared.</li>
              </ul>
              {Object.values(deleteImpact.records).some((entries) => entries.length > 0) && (
                <details>
                  <summary className="cursor-pointer font-semibold">Review affected record names</summary>
                  {([
                    ['Kits removed', deleteImpact.records.kits],
                    ['Observations removed', deleteImpact.records.observations],
                    ['Tasks retained', deleteImpact.records.tasks],
                    ['Herd animals retained', deleteImpact.records.animals],
                  ] as const).filter(([, entries]) => entries.length > 0).map(([label, entries]) => (
                    <div key={label} className="mt-2">
                      <p className="font-medium">{label}</p>
                      <ul className="list-disc space-y-1 break-words pl-5">
                        {entries.map((entry, index) => <li key={index}>{entry}</li>)}
                      </ul>
                    </div>
                  ))}
                </details>
              )}
            </div>
          )}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button autoFocus type="button" disabled={deletingLitter} onClick={cancelLitterDeletion}
              className="rounded-xl border border-stone-300 px-4 py-2 text-sm">Cancel</button>
            {!loadingDeleteImpact && !deleteImpact && (
              <button type="button" onClick={reviewLitterDeletion} className="rounded-xl border border-stone-300 px-4 py-2 text-sm">
                Reload preview
              </button>
            )}
            <button type="button" disabled={!deleteImpact || Boolean(deleteImpact.blocker) || deletingLitter} onClick={deleteLitter}
              className="rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {deletingLitter ? 'Deleting…' : 'Permanently delete litter'}
            </button>
          </div>
        </dialog>
      )}
      {/* Litter Summary Card */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 max-w-full text-2xl font-bold text-[#1C241E]">Litter {litter.code}</h1>
              <span className="text-xs font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#D8F3DC] text-[#1B4332]">
                {litter.status}
              </span>
            </div>
            <p className="text-sm text-stone-600 mt-1">
              Sire: <strong className="text-blue-700">{litter.sireNameSnapshot || '—'}</strong> × Dam:{' '}
              <strong className="text-rose-700">{litter.damNameSnapshot || '—'}</strong> • {litter.breed}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!isCavy && litter.palpationResult === 'pending' && (
              <>
                <button
                  onClick={() => recordPalpation('positive')}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Palpate Positive
                </button>
                <button
                  onClick={() => recordPalpation('negative')}
                  className="px-3 py-1.5 rounded-xl bg-stone-200 text-stone-800 text-xs font-semibold cursor-pointer"
                >
                  Palpate Negative
                </button>
              </>
            )}
            {litter.status === 'kindled' && (
              <button
                onClick={markWeaned}
                className="px-3.5 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold cursor-pointer"
              >
                Mark Weaned Today
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-stone-50">
            <div className="text-stone-500">{isCavy ? 'Placed with Boar' : 'Bred Date'}</div>
            <div className="font-bold text-sm mt-0.5">{litter.bredDate}</div>
          </div>
          {isCavy ? (
            <div className="p-3 rounded-xl bg-amber-50/70">
              <div className="text-amber-900">Days with Boar</div>
              <div className="font-bold text-sm text-amber-950 mt-0.5">
                {litter.fallOffs ? `${litter.fallOffs} day${litter.fallOffs === 1 ? '' : 's'}` : 'Paired in pen'}
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-stone-50">
              <div className="text-stone-500">Palpation</div>
              <div className="mt-1">
                {litter.palpationResult === 'positive' ? (
                  <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs">
                    Positive{litter.palpationDate ? ` (${litter.palpationDate})` : ''}
                  </span>
                ) : litter.palpationResult === 'negative' ? (
                  <span className="inline-block px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-xs">
                    Negative{litter.palpationDate ? ` (${litter.palpationDate})` : ''}
                  </span>
                ) : (
                  <span className="font-bold text-sm text-stone-700 capitalize">{litter.palpationResult}</span>
                )}
              </div>
            </div>
          )}
          <div className="p-3 rounded-xl bg-stone-50">
            <div className="text-stone-500">Expected Due</div>
            <div className="font-bold text-sm mt-0.5">{litter.expectedDueDate || '—'}</div>
          </div>
          <div className="p-3 rounded-xl bg-stone-50">
            <div className="text-stone-500">{isCavy ? 'Birth Date' : 'Kindled'}</div>
            <div className="font-bold text-sm mt-0.5">{litter.kindleDate || 'Not yet'}</div>
          </div>
          <div className="p-3 rounded-xl bg-stone-50">
            <div className="text-stone-500">{isCavy ? 'Pups Alive / Dead' : 'Born Alive / Dead'}</div>
            <div className="font-bold text-sm mt-0.5">
              {litter.kindleDate || litter.bornAlive > 0 || litter.bornDead > 0
                ? `${litter.bornAlive} / ${litter.bornDead}`
                : 'Counts not recorded'}
            </div>
          </div>
        </div>

        {/* Litter Performance & Yield KPIs */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
            <div className="p-3 rounded-xl bg-[#EDF6F0] border border-[#B7E4C7]">
              <div className="text-[#2D6A4F] font-semibold">{isCavy ? 'Pup Survival Rate' : 'Kit Survival Rate'}</div>
              <div className="font-extrabold text-base text-[#1B4332] mt-0.5">
                {stats.survivalPercent !== null ? `${stats.survivalPercent}%` : '—'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
              <div className="text-stone-500 font-semibold">{isCavy ? 'Avg Pup Weight' : 'Avg Kit Weight'}</div>
              <div className="font-bold text-base text-[#1C241E] mt-0.5">
                {formatWeight(stats.avgKitWeightGrams, settings?.weightUnit)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
              <div className="text-stone-500 font-semibold">Total Litter Weight</div>
              <div className="font-bold text-base text-[#1C241E] mt-0.5">
                {formatWeight(stats.totalLitterWeightGrams, settings?.weightUnit)}
              </div>
            </div>
            {!isCavy && (
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                <div className="text-stone-500 font-semibold">Harvest Yield / Dress-Out</div>
                <div className="font-bold text-base text-[#1C241E] mt-0.5">
                  {stats.totalDressedGrams
                    ? `${formatWeight(stats.totalDressedGrams, settings?.weightUnit)} (${stats.avgDressOutPercent}%)`
                    : `${stats.butcheredCount} harvested`}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Kindling / Birth Recorder if not yet born */}
        {!litter.kindleDate && (
          <form onSubmit={recordKindling} aria-label="Record litter birth" aria-describedby="litter-birth-count-help" className="p-4 rounded-xl bg-[#EDF6F0] border border-[#B7E4C7] flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="litter-birth-date" className="block text-xs font-semibold text-[#1B4332] mb-1">
                {isCavy ? 'Birth Date' : 'Kindle Date'}
              </label>
              <input
                id="litter-birth-date"
                type="date"
                required
                value={kindleDate}
                onChange={(e) => setKindleDate(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-sm"
              />
            </div>
            <div>
              <label htmlFor="litter-birth-alive" className="block text-xs font-semibold text-[#1B4332] mb-1">Born Alive</label>
              <input
                type="number"
                min="0"
                max="20"
                id="litter-birth-alive"
                required
                step="1"
                value={bornAlive}
                onChange={(e) => setBornAlive(e.target.value)}
                className="w-20 px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-sm"
              />
            </div>
            <div>
              <label htmlFor="litter-birth-dead" className="block text-xs font-semibold text-[#1B4332] mb-1">Born Dead</label>
              <input
                type="number"
                min="0"
                max="20"
                id="litter-birth-dead"
                required
                step="1"
                value={bornDead}
                onChange={(e) => setBornDead(e.target.value)}
                className="w-20 px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={!kindleDate || !/^\d+$/.test(bornAlive) || !/^\d+$/.test(bornDead) || Number(bornAlive) > 20 || Number(bornDead) > 20}
              className="disabled:opacity-60 disabled:cursor-not-allowed px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
            >
              Record Kindling & Generate Kits
            </button>
            <p id="litter-birth-count-help" className="w-full text-xs text-stone-700">
              Enter both observed counts before recording the birth. Enter 0 if none were observed.
            </p>
          </form>
        )}
      </div>

      {/* Kit Growth Curve Chart */}
      {kitMeasurements.length > 0 && (
        <div className="min-w-0 bg-white rounded-2xl border border-[#E5E2D8] p-5">
          <h2 className="font-bold text-base text-[#1C241E] mb-3">Kit Growth Curve</h2>
          {growthChartData.length > 0 ? <div className="h-64" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={growthChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} unit="d" />
                <YAxis width={64} tick={{ fontSize: 11 }} tickFormatter={(grams) => formatWeight(Number(grams), settings?.weightUnit)} />
                <Tooltip formatter={(grams) => formatWeight(Number(grams), settings?.weightUnit)} labelFormatter={(day) => `Day ${day}`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {kits.map((k, idx) => (
                  <Line
                    key={k.id}
                    type="monotone"
                    dataKey={k.id}
                    name={[k.name, k.tattoo].filter(Boolean).join(' · ') || 'Unnamed kit'}
                    stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div> : <p className="text-sm text-stone-600">Ages are unavailable for these measurements. The recorded weights are listed below.</p>}
          <div role="region" aria-label="Scroll kit growth measurements" tabIndex={0}
            className="mt-3 overflow-x-auto rounded-lg focus-visible:outline-2 focus-visible:outline-[#1B4332]">
            <table className="w-full min-w-80 text-left text-sm">
              <caption className="pb-2 text-left font-semibold">Kit growth measurements</caption>
              <thead className="border-b border-stone-200 text-xs">
                <tr><th scope="col" className="p-2">Kit</th><th scope="col" className="p-2">Date recorded</th>
                  <th scope="col" className="p-2">Age</th><th scope="col" className="p-2">Weight</th></tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {kitMeasurements.map(({ kit, weight }) => (
                  <tr key={weight.id}>
                    <th scope="row" className="p-2">{[kit.name, kit.tattoo].filter(Boolean).join(' · ') || 'Unnamed kit'}</th>
                    <td className="p-2"><time dateTime={weight.recordedAt}>{weight.recordedAt}</time></td>
                    <td className="p-2">{weight.ageDays == null ? 'Unknown' : `${weight.ageDays} d`}</td>
                    <td className="p-2">{formatWeight(weight.weightGrams, settings?.weightUnit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Individual Kits Table */}
      {fosterNotice && <p role="status" className="text-sm bg-emerald-50 rounded-xl p-3">
        Kit fostered successfully. <Link className="underline font-semibold" to={`/litters/${fosterNotice.destinationId}`}>View litter {fosterNotice.destinationCode}</Link>
      </p>}

      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-base text-[#1C241E]">Individual Kits ({kits.length})</h2>
          <div className="no-print flex flex-wrap items-center gap-2">
            {kits.length > 0 && (
              <select aria-label="Filter kits" ref={kitFilterRef} value={kitFilter} onChange={(event) => setKitFilter(event.target.value)} className="text-xs border rounded-lg px-2 py-1.5">
                <option value="all">All kits</option>
                <option value="unpromoted">Not promoted</option>
                <option value="promoted">Promoted</option>
              </select>
            )}
            {user && id && (
              <BatchWeighKits key={`${user.id}:${id}`} owner={user.id} litterId={id} kits={kits}
                preferredUnit={settings?.weightUnit} timeZone={settings?.timeZone} onSaved={() => void load().catch(() => {})} />
            )}
            <button
              type="button"
              onClick={() => void addSingleKit()}
              disabled={addingKit}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {addingKit ? 'Adding kit…' : 'Add Kit'}
            </button>
          </div>
        </div>

        {kitNote && <p role={kitNote.error ? 'alert' : 'status'} className="text-sm">{kitNote.text}</p>}
        {kits.length > 0 && (
          <div className="no-print space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-xs font-semibold">Search kits
                <input type="search" value={kitSearch} onChange={(e) => setKitSearch(e.target.value)}
                  placeholder="Kit name or tattoo" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5" />
              </label>
              <label className="text-xs font-semibold">Kit status
                <select value={kitStatus} onChange={(e) => setKitStatus(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5">
                  <option value="">All statuses</option>
                  <option value="growing">Growing</option><option value="kept">Kept</option>
                  <option value="for_sale">For sale</option><option value="sold">Sold</option>
                  <option value="butchered">Butchered</option><option value="fostered">Fostered</option>
                  <option value="died">Died</option>
                </select>
              </label>
            </div>
            <p role="status" className="text-xs text-stone-600">
              Showing {visibleKits.length} of {kits.length} kits{hiddenKits ? `; ${hiddenKits} hidden by filters` : ''}.
              {hiddenKits > 0 && ' Batch weighing still includes every eligible kit in the litter.'}
            </p>
            {(kitQuery || kitStatus || kitFilter !== 'all') && <button type="button" className="workspace-button"
              onClick={() => { setKitSearch(''); setKitStatus(''); setKitFilter('all'); }}>Clear kit filters</button>}
          </div>
        )}

        {kits.length === 0 ? (
          <p className="text-sm text-stone-500 py-4 text-center">
            Record kindling above or add kits manually to track individual weights, statuses, harvest dress-out, and promotions.
          </p>
        ) : visibleKits.length === 0 ? (
          <p className="text-sm text-stone-500 py-4 text-center">No kits match this filter.</p>
        ) : (
          <div ref={kitTable} className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-stone-500 border-b border-stone-200">
                <tr>
                  <th className="py-2 pr-3">Kit / Tattoo</th>
                  <th className="py-2 pr-3">Sex</th>
                  <th className="py-2 pr-3">Variety</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Current Weight</th>
                  <th className="py-2 pr-3">Harvest Dress-Out</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visibleKits.map((k) => {
                  const dressOut =
                    k.liveWeightGrams && k.dressedWeightGrams
                      ? `${Math.round((k.dressedWeightGrams / k.liveWeightGrams) * 1000) / 10}%`
                      : null;

                  return (
                    <tr key={k.id} className="hover:bg-stone-50/70">
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-[#1C241E]">{k.name}</div>
                        {k.biologicalLitterId && k.biologicalLitterId !== litter.id && (
                          <Link className="block text-xs underline" to={`/litters/${k.biologicalLitterId}`}>Biological litter</Link>
                        )}
                        <input
                          defaultValue={k.tattoo}
                          onBlur={(e) => e.target.value !== k.tattoo && updateKit(k.id, { tattoo: e.target.value })}
                          placeholder="Tattoo..."
                          className="mt-0.5 text-xs font-mono text-stone-600 bg-transparent border-b border-transparent focus:border-stone-400 focus:outline-none w-24"
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          value={k.sex}
                          onChange={(e) => updateKit(k.id, { sex: e.target.value as any })}
                          className="text-xs px-2 py-1 rounded-lg border border-stone-200 bg-white"
                        >
                          <option value="unknown">Unknown</option>
                          <option value="buck">Buck</option>
                          <option value="doe">Doe</option>
                        </select>
                      </td>
                      <td className="py-3 pr-3">
                        <input
                          defaultValue={k.variety}
                          onBlur={(e) => e.target.value !== k.variety && updateKit(k.id, { variety: e.target.value })}
                          placeholder="Color/Variety"
                          className="text-xs px-2 py-1 rounded-lg border border-stone-200 w-36"
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          value={k.status}
                          onChange={(e) => updateKit(k.id, { status: e.target.value as any })}
                          className="text-xs px-2 py-1 rounded-lg border border-stone-200 bg-white font-medium"
                        >
                          <option value="growing">Growing</option>
                          <option value="kept">Kept</option>
                          <option value="for_sale">For Sale</option>
                          <option value="sold">Sold</option>
                          <option value="butchered">Butchered</option>
                          <option value="fostered">Fostered</option>
                          <option value="died">Died</option>
                        </select>
                      </td>
                      <td className="py-3 pr-3 text-xs font-medium">
                        {formatWeight(k.currentWeightGrams, settings?.weightUnit)}
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        {k.status === 'butchered' ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              placeholder="Live g"
                              defaultValue={k.liveWeightGrams ?? ''}
                              onBlur={(e) =>
                                updateKit(k.id, { liveWeightGrams: e.target.value ? Number(e.target.value) : null })
                              }
                              className="w-16 px-1.5 py-0.5 border border-stone-200 rounded text-[11px]"
                            />
                            <span>/</span>
                            <input
                              type="number"
                              placeholder="Dressed g"
                              defaultValue={k.dressedWeightGrams ?? ''}
                              onBlur={(e) =>
                                updateKit(k.id, { dressedWeightGrams: e.target.value ? Number(e.target.value) : null })
                              }
                              className="w-16 px-1.5 py-0.5 border border-stone-200 rounded text-[11px]"
                            />
                            {dressOut && <span className="font-bold text-emerald-700 ml-1">{dressOut}</span>}
                          </div>
                        ) : (
                          <span className="text-stone-400">—</span>
                        )}
                      </td>
                      <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => { setEditKitError(''); setEditingKit({ ...k }); }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-semibold cursor-pointer"
                          title="Edit kit details"
                        >
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                        <button
                          onClick={() => setWeightKitId(k.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-semibold cursor-pointer"
                        >
                          <Scale className="w-3 h-3" /> Weigh
                        </button>
                        {!k.promotedRabbitId && ['growing', 'kept', 'for_sale', 'fostered'].includes(k.status) && (
                          <button type="button" onClick={() => openFoster(k)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-semibold">
                            Foster
                          </button>
                        )}
                        {k.promotedRabbitId ? (
                          <Link
                            id={`kit-${k.id}-rabbit`}
                            to={`/rabbits/${k.promotedRabbitId}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-semibold"
                          >
                            View rabbit <ArrowUpRight className="w-3 h-3" />
                          </Link>
                        ) : (
                          <button
                            id={`kit-${k.id}-promote`}
                            onClick={() => openPromotion(k)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B4332] text-white text-xs font-semibold cursor-pointer"
                          >
                            Promote
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {fosterKit && (
        <dialog ref={fosterDialog} aria-labelledby={fosterTitleId}
          className="w-11/12 max-w-md m-auto rounded-2xl bg-white p-5 backdrop:bg-black/50"
          onCancel={(event) => { event.preventDefault(); if (!savingFoster) setFosterKit(null); }}>
          <h2 id={fosterTitleId} className="font-bold text-lg">Foster {fosterKit.name}</h2>
          <p className="text-sm py-2">
            Move this kit from litter {litter.code} to a foster litter. Its original parents, date of birth and weight history stay with it.
          </p>
          <form onSubmit={moveFosterKit} className="space-y-3 text-sm">
            <label className="block">Destination litter
              <select required value={fosterDestination} onChange={(event) => setFosterDestination(event.target.value)} className="block w-full rounded border px-2 py-1">
                <option value="">{loadingFosterChoices ? 'Loading litters…' : 'Select a litter'}</option>
                {fosterChoices.map((entry) => <option key={entry.id} value={entry.id}>{entry.code}{entry.damNameSnapshot ? ` · ${entry.damNameSnapshot}` : ''}</option>)}
              </select>
            </label>
            {!loadingFosterChoices && !fosterChoices.length && !fosterError && <p>No eligible litters of the same species have a recorded birth date.</p>}
            <label className="block">Foster date
              <input required type="date" value={fosterDate} onChange={(event) => setFosterDate(event.target.value)} className="block w-full rounded border px-2 py-1" />
            </label>
            <label className="block">Notes (optional)
              <textarea rows={2} maxLength={1000} value={fosterNotes} onChange={(event) => setFosterNotes(event.target.value)} className="block w-full rounded border px-2 py-1" />
            </label>
            {fosterError && <p role="alert" className="text-red-800">{fosterError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={savingFoster} onClick={() => setFosterKit(null)} className="px-3 py-2 rounded-lg border">Cancel</button>
              <button type="submit" disabled={savingFoster || !fosterDestination}
                className="px-3 py-2 rounded-lg bg-[#1B4332] text-white disabled:opacity-60">{savingFoster ? 'Moving…' : 'Move kit'}</button>
            </div>
          </form>
        </dialog>
      )}

      {promotion && (
        <dialog ref={promotionDialog} aria-labelledby={promotionTitle}
          className="w-11/12 max-w-md m-auto rounded-2xl bg-white p-5 backdrop:bg-black/50"
          onCancel={(event) => { event.preventDefault(); closePromotion(); }}>
          <h2 id={promotionTitle} className="font-bold text-lg">{promotion.rabbitId ? 'Kit promoted' : `Promote ${promotion.kit.name}?`}</h2>
          {promotion.rabbitId ? (
            <>
              <p className="py-3 text-sm">The rabbit is in your herd as a junior. You can stay on this litter to promote more kits.</p>
              <div className="flex flex-wrap gap-3 justify-end">
                <button type="button" onClick={closePromotion} className="px-3 py-2 rounded-lg border">Stay here</button>
                <Link to={`/rabbits/${promotion.rabbitId}`} className="px-3 py-2 rounded-lg bg-[#1B4332] text-white">View rabbit</Link>
              </div>
            </>
          ) : (
            <>
              <p className="py-3 text-sm">The herd record starts as a junior. The kit’s name, tattoo, sex, variety, genotype, notes, price, and weight history carry over. The biological litter supplies the breed, parents and kindling date. The current litter supplies the cage.</p>
              {promotionError && <p role="alert" className="text-sm text-red-800">{promotionError}</p>}
              <div className="flex flex-wrap gap-3 justify-end">
                <button type="button" disabled={promoting} onClick={closePromotion} className="px-3 py-2 rounded-lg border">Cancel</button>
                <button type="button" disabled={promoting} onClick={promoteKit} className="px-3 py-2 rounded-lg bg-[#1B4332] text-white">{promoting ? 'Promoting…' : 'Promote to herd'}</button>
              </div>
            </>
          )}
        </dialog>
      )}

      {/* Litter Observation & Milestone Journal */}
      <div className="grid lg:grid-cols-3 gap-5">
        <form onSubmit={saveLitterLog} aria-label="Litter observation editor" aria-busy={journalBusy === 'save'} className="no-print bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3 h-fit">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
              <ClipboardList className="w-4 h-4 text-[#1B4332]" />
              {editingLogId ? 'Edit Journal Entry' : 'Add Litter Milestone / Note'}
            </div>
            {editingLogId && (
              <button
                type="button"
                disabled={Boolean(journalBusy)}
                onClick={resetLogEditor}
                className="text-xs font-semibold text-stone-500 hover:underline cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>

          {journalError && <p role="alert" className="text-sm text-red-800">{journalError}</p>}
          {journalStatus && <p role="status" className="text-sm text-stone-700">{journalStatus}</p>}
          <fieldset disabled={Boolean(journalBusy)} className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-1">
            {LITTER_EVENT_PRESETS.slice(0, 6).map((pr) => (
              <button
                key={pr.type}
                type="button"
                onClick={() => setLogForm((f) => ({ ...f, eventType: pr.type, title: pr.label }))}
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 hover:bg-[#EDF6F0] hover:text-[#1B4332] cursor-pointer"
              >
                + {pr.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Observation category"
              value={logForm.eventType}
              onChange={(e) => setLogForm({ ...logForm, eventType: e.target.value as LitterLogEventType })}
              className="px-2.5 py-2 rounded-xl border border-stone-300 text-xs bg-white"
            >
              {LITTER_EVENT_PRESETS.map((p) => (
                <option key={p.type} value={p.type}>{p.label}</option>
              ))}
            </select>
            <input
              aria-label="Observation date"
              type="date"
              required
              value={logForm.eventDate}
              onChange={(e) => setLogForm({ ...logForm, eventDate: e.target.value })}
              className="px-2.5 py-2 rounded-xl border border-stone-300 text-xs"
            />
          </div>

          <input
            aria-label="Observation title"
            ref={logTitleInput}
            required
            placeholder="Milestone / Observation (e.g. Eyes opened cleanly)"
            value={logForm.title}
            onChange={(e) => setLogForm({ ...logForm, title: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
          />
          <textarea
            aria-label="Observation notes"
            rows={2}
            placeholder="Details, foster adjustments, nest condition..."
            value={logForm.notes}
            onChange={(e) => setLogForm({ ...logForm, notes: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
          />
          <button
            type="submit"
            className="w-full py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
          >
            {journalBusy === 'save' ? 'Saving observation…' : editingLogId ? 'Update Entry' : 'Save Litter Entry'}
          </button>
          </fieldset>
        </form>

        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3">
          <h2 ref={journalHeading} tabIndex={-1} className="font-bold text-base text-[#1C241E]">Litter Observation Journal ({logs.length})</h2>
          {logs.length === 0 ? (
            <p className="text-sm text-stone-500 py-6 text-center">
              No journal notes yet. Log fur pulling, eyes opening, nest checks, fostering, or weaning observations.
            </p>
          ) : (
            <div className="divide-y divide-stone-100">
              {logs.map((lg) => (
                <div key={lg.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                        {lg.eventType.replace(/_/g, ' ')}
                      </span>
                      <span className="font-bold text-sm text-[#1C241E]">{lg.title}</span>
                      <span className="text-xs text-stone-400">{lg.eventDate}</span>
                    </div>
                    {lg.notes && <p className="text-xs text-stone-600">{lg.notes}</p>}
                  </div>
                  {lg.fosterMove ? (
                    <div className="flex gap-2 text-xs">
                      {lg.fosterMove.sourceLitterId && lg.fosterMove.sourceLitterId !== litter.id &&
                        <Link className="underline" to={`/litters/${lg.fosterMove.sourceLitterId}`}>{lg.fosterMove.sourceCode}</Link>}
                      {lg.fosterMove.destinationLitterId && lg.fosterMove.destinationLitterId !== litter.id &&
                        <Link className="underline" to={`/litters/${lg.fosterMove.destinationLitterId}`}>{lg.fosterMove.destinationCode}</Link>}
                    </div>
                  ) : <div className="no-print flex items-center gap-1">
                    <button
                      type="button"
                      disabled={Boolean(journalBusy)}
                      aria-label={`Edit observation: ${lg.title}`}
                      onClick={() => {
                        setJournalError('');
                        setJournalStatus('');
                        setEditingLogId(lg.id);
                        logTitleInput.current?.focus();
                        setLogForm({ eventType: lg.eventType, eventDate: lg.eventDate, title: lg.title, notes: lg.notes });
                      }}
                      className="p-1 text-stone-400 hover:text-[#1B4332] cursor-pointer"
                      title="Edit entry"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(journalBusy)}
                      aria-label={`Delete observation: ${lg.title}`}
                      onClick={(event) => askDeleteLitterLog(lg, event.currentTarget)}
                      className="p-1 text-stone-300 hover:text-red-500 cursor-pointer"
                      title="Delete entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <dialog ref={deleteLogDialog} aria-labelledby="delete-observation-title" aria-describedby="delete-observation-description"
        onCancel={(event) => {
          event.preventDefault();
          if (journalBusy !== 'delete') closeLogDeletion();
        }}
        className="no-print m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 shadow-xl backdrop:bg-black/50">
        {deleteLogTarget && (
          <>
            <h2 id="delete-observation-title" className="font-bold text-lg">Delete observation?</h2>
            <p id="delete-observation-description" className="mt-2 break-words text-sm">
              Delete <strong>{deleteLogTarget.title}</strong> from {deleteLogTarget.eventDate}
              {' · '}{LITTER_EVENT_PRESETS.find((entry) => entry.type === deleteLogTarget.eventType)?.label || deleteLogTarget.eventType.replace(/_/g, ' ')}.
              This cannot be undone.
            </p>
            {deleteLogError && <p role="alert" className="mt-2 text-sm text-red-800">{deleteLogError}</p>}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" autoFocus disabled={journalBusy === 'delete'} className="workspace-button min-h-11"
                onClick={() => closeLogDeletion()}>Cancel</button>
              <button type="button" disabled={journalBusy === 'delete'} className="workspace-button min-h-11"
                onClick={() => void deleteLitterLog()}>{journalBusy === 'delete' ? 'Deleting…' : 'Delete observation'}</button>
            </div>
          </>
        )}
      </dialog>

      {/* Edit Litter Modal */}
      {showEditLitter && litterForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 shadow-xl space-y-4">
            <div className="flex min-w-0 items-start justify-between gap-2">
              <h3 className="min-w-0 font-bold text-base [overflow-wrap:anywhere]">Edit Litter {litter.code}</h3>
              <button type="button" aria-label="Close Edit Litter" onClick={() => setShowEditLitter(false)} className="shrink-0 p-1 rounded-lg hover:bg-stone-100 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveEditLitter} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Code</label>
                  <input value={litterForm.code} onChange={(e) => setLitterForm({ ...litterForm, code: e.target.value })} className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Breed</label>
                  <input value={litterForm.breed} onChange={(e) => setLitterForm({ ...litterForm, breed: e.target.value })} className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Cage</label>
                  <input value={litterForm.cage} onChange={(e) => setLitterForm({ ...litterForm, cage: e.target.value })} className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Status</label>
                  <select value={litterForm.status} onChange={(e) => setLitterForm({ ...litterForm, status: e.target.value })} className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-sm bg-white">
                    <option value="bred">Bred</option>
                    <option value="palpated">Palpated</option>
                    <option value="kindled">Kindled</option>
                    <option value="weaned">Weaned</option>
                    <option value="missed">Missed</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Palpation</label>
                  <select value={litterForm.palpationResult} onChange={(e) => setLitterForm({ ...litterForm, palpationResult: e.target.value })} className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-sm bg-white">
                    <option value="pending">Pending</option>
                    <option value="positive">Positive</option>
                    <option value="negative">Negative</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {LITTER_DATE_FIELDS.map((field) => {
                  const message = dateCheck.invalid[field] || dateCheck.contradictions[field];
                  return (
                    <div key={field}>
                      <label htmlFor={`litter-${field}`} className="block text-[11px] font-semibold text-stone-600 mb-1">{LITTER_DATE_LABELS[field]}</label>
                      <input id={`litter-${field}`} type="date" required={field === 'bredDate'} value={litterForm[field]}
                        aria-invalid={Boolean(message)} aria-describedby={message ? `litter-${field}-error` : undefined}
                        onChange={(event) => setLitterForm({ ...litterForm, [field]: event.target.value })}
                        className="w-full px-2 py-1.5 rounded-xl border border-stone-300 text-xs" />
                      {message && <p id={`litter-${field}-error`} className="text-xs text-red-800 mt-1">{message}</p>}
                    </div>
                  );
                })}
              </div>
              {chronologyNeedsCorrection && !invalidDate && (
                <div className="rounded-lg bg-amber-50 p-3 text-sm">
                  <label className="flex gap-2 items-center"><input type="checkbox" checked={allowDateCorrection}
                    onChange={(event) => setAllowDateCorrection(event.target.checked)} /> Document a historical correction</label>
                  {allowDateCorrection && (
                    <label className="block mt-2">Reason for keeping these dates
                      <textarea rows={2} minLength={8} maxLength={500} required value={dateCorrectionReason} onChange={(event) => setDateCorrectionReason(event.target.value)} className="mt-1 w-full px-2 py-1 rounded border" />
                      <span className="text-xs">This reason and the date changes will be saved in the litter journal.</span>
                    </label>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label htmlFor="edit-litter-born-alive" className="block text-[11px] font-semibold text-stone-600 mb-1">Born Alive</label>
                  <input id="edit-litter-born-alive" type="number" min="0" required={Boolean(litterForm.kindleDate)} value={litterForm.bornAlive} onChange={(e) => setLitterForm({ ...litterForm, bornAlive: e.target.value })} className="w-full px-2 py-1.5 rounded-xl border border-stone-300 text-sm" />
                </div>
                <div>
                  <label htmlFor="edit-litter-born-dead" className="block text-[11px] font-semibold text-stone-600 mb-1">Born Dead</label>
                  <input id="edit-litter-born-dead" type="number" min="0" required={Boolean(litterForm.kindleDate)} value={litterForm.bornDead} onChange={(e) => setLitterForm({ ...litterForm, bornDead: e.target.value })} className="w-full px-2 py-1.5 rounded-xl border border-stone-300 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Foster In</label>
                  <input type="number" min="0" value={litterForm.fosteredIn} onChange={(e) => setLitterForm({ ...litterForm, fosteredIn: e.target.value })} className="w-full px-2 py-1.5 rounded-xl border border-stone-300 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Foster Out</label>
                  <input type="number" min="0" value={litterForm.fosteredOut} onChange={(e) => setLitterForm({ ...litterForm, fosteredOut: e.target.value })} className="w-full px-2 py-1.5 rounded-xl border border-stone-300 text-sm" />
                </div>
              </div>
              <textarea rows={2} value={litterForm.notes} onChange={(e) => setLitterForm({ ...litterForm, notes: e.target.value })} placeholder="Litter notes..." className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              {dateError && <p role="alert" className="text-sm text-red-800">{dateError}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowEditLitter(false)} className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold cursor-pointer">Cancel</button>
                <button type="submit" disabled={savingLitter || invalidDate || (chronologyNeedsCorrection && !dateCorrectionReady)} className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer disabled:opacity-60">{savingLitter ? 'Saving…' : 'Save Litter'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Kit Modal */}
      {editingKit && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-label="Edit kit" className="bg-white rounded-2xl flex h-auto max-h-full min-h-0 w-full max-w-md flex-col overflow-hidden shadow-xl">
            <div className="flex shrink-0 items-center justify-between px-4 pt-3 pb-2">
              <h3 className="font-bold text-base">Edit Kit</h3>
              <button type="button" disabled={savingKit} aria-label="Close Edit Kit" onClick={() => setEditingKit(null)} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form id="edit-kit-form" onSubmit={saveEditKit} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-1">
              {editKitError && <p role="alert" className="mb-2 text-sm text-red-800">{editKitError}</p>}
              <fieldset disabled={savingKit} className="min-w-0 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <input placeholder="Kit Name" value={editingKit.name} onChange={(e) => setEditingKit({ ...editingKit, name: e.target.value })} className="min-w-0 px-3 py-2 rounded-xl border border-stone-300 text-sm" />
                <input placeholder="Tattoo" value={editingKit.tattoo} onChange={(e) => setEditingKit({ ...editingKit, tattoo: e.target.value })} className="min-w-0 px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={editingKit.sex} onChange={(e) => setEditingKit({ ...editingKit, sex: e.target.value as any })} className="min-w-0 px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white">
                  <option value="unknown">Unknown</option>
                  <option value="buck">Buck</option>
                  <option value="doe">Doe</option>
                </select>
                <select value={editingKit.status} onChange={(e) => setEditingKit({ ...editingKit, status: e.target.value as any })} className="min-w-0 px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white">
                  <option value="growing">Growing</option>
                  <option value="kept">Kept</option>
                  <option value="for_sale">For Sale</option>
                  <option value="sold">Sold</option>
                  <option value="butchered">Butchered</option>
                  <option value="fostered">Fostered</option>
                  <option value="died">Died</option>
                </select>
              </div>
              <VarietyGenotypeFields
                species={litter.species || 'rabbit'}
                variety={editingKit.variety}
                genotype={editingKit.genotype}
                onChange={({ variety, genotype }) => setEditingKit({ ...editingKit, variety, genotype })}
              />
              <textarea rows={2} placeholder="Notes" value={editingKit.notes} onChange={(e) => setEditingKit({ ...editingKit, notes: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              </fieldset>
            </form>
            <div className="flex shrink-0 justify-end gap-2 px-4 pt-2 pb-3">
                <button type="button" disabled={savingKit} onClick={() => setEditingKit(null)} className="px-3 py-1.5 rounded-xl border border-stone-300 text-xs cursor-pointer">Cancel</button>
                <button type="submit" form="edit-kit-form" disabled={savingKit} className="px-4 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">{savingKit ? 'Saving kit…' : 'Save Kit'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Log Kit Weight Modal */}
      {weightKitId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-xl">
            <h3 className="font-bold text-base mb-3">Log Kit Weight</h3>
            <form onSubmit={logKitWeight} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Pounds (lbs)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={kitWeightLbs}
                    onChange={(e) => setKitWeightLbs(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Ounces (oz)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={kitWeightOz}
                    onChange={(e) => setKitWeightOz(e.target.value)}
                    placeholder="e.g. 1.25"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWeightKitId(null);
                    setKitWeightLbs('');
                    setKitWeightOz('');
                  }}
                  className="px-3 py-1.5 rounded-xl border border-stone-300 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold cursor-pointer"
                >
                  Save Weight
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

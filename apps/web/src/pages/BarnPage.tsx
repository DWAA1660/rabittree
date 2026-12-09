import { cageSanitation, DEFAULT_SANITATION_INTERVAL_DAYS, localDateKey } from '@rabbittree/shared';
import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Box,
  ChevronDown,
  ChevronRight,
  Grid,
  Minus,
  Package,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatCurrency,
  type BarnCage,
  type CageType,
  type InventoryCategory,
  type InventoryItem,
} from '@rabbittree/shared';
import { apiFetch, isOfflineQueued, type OfflineQueuedResult } from '../lib/api';
import { useAuth } from '../context/AuthContext';

type LoadState = 'loading' | 'ready' | 'error';
type CageDeletionImpact = {
  code: string;
  section: string;
  occupants: Array<{ id: string; name: string; tattoo: string; status: string }>;
  revision: string;
};

const CAGE_TYPE_LABELS: Record<CageType, string> = {
  breeder_doe: 'Breeder Doe',
  breeder_buck: 'Breeder Buck',
  grow_out: 'Grow-Out Pen',
  kindling: 'Kindling Hutch',
  quarantine: 'Quarantine / Isolation',
  conditioning: 'Show Conditioning',
};

function readCollapsedSections(key: string | null): Set<string> {
  if (!key) return new Set();
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter((section): section is string => typeof section === 'string') : []);
  } catch { return new Set(); }
}

function cageSearchKey(text: string) {
  return text.trim().normalize('NFKC').toLocaleLowerCase();
}

export function BarnPage() {
  const { settings, user } = useAuth();
  const sectionBaseId = useId();
  const collapsedKey = user ? `rabbittree:barn-collapsed:v1:${user.id}` : null;
  const [sectionPreferences, setSectionPreferences] = useState(() => ({
    key: collapsedKey, names: readCollapsedSections(collapsedKey),
  }));
  const collapsedSections = sectionPreferences.key === collapsedKey
    ? sectionPreferences.names : readCollapsedSections(collapsedKey);
  const [cageSearch, setCageSearch] = useState('');

  function toggleSection(section: string) {
    const next = new Set(collapsedSections);
    if (next.has(section)) next.delete(section);
    else next.add(section);
    setSectionPreferences({ key: collapsedKey, names: next });
    if (collapsedKey) {
      try { localStorage.setItem(collapsedKey, JSON.stringify([...next])); }
      catch { /* The preference still works for this session. */ }
    }
  }
  const [tab, setTab] = useState<'cages' | 'inventory'>('cages');
  const [cages, setCages] = useState<BarnCage[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [archivedInventory, setArchivedInventory] = useState<InventoryItem[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [archivedLoad, setArchivedLoad] = useState<LoadState>('loading');
  const archiveRequest = useRef(0);
  const inventoryRemoval = useRef<string | null>(null);
  const [inventoryRemoving, setInventoryRemoving] = useState<string | null>(null);
  const [cagesLoad, setCagesLoad] = useState<LoadState>('loading');
  const [inventoryLoad, setInventoryLoad] = useState<LoadState>('loading');
  const cageRequest = useRef(0);
  const inventoryRequest = useRef(0);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [showRestock, setShowRestock] = useState(false);
  const [restockNotice, setRestockNotice] = useState('');
  const [cleaningFilter, setCleaningFilter] = useState('all');
  const [selectedCages, setSelectedCages] = useState<string[]>([]);
  const [reviewingCleaning, setReviewingCleaning] = useState(false);
  const [savingCleaning, setSavingCleaning] = useState(false);
  const [cleaningError, setCleaningError] = useState('');
  const [cleaningStatus, setCleaningStatus] = useState('');
  const [cageError, setCageError] = useState('');
  const [cageDelete, setCageDelete] = useState<{ id: string; code: string; impact?: CageDeletionImpact; loading: boolean; error: string } | null>(null);
  const [deletingCage, setDeletingCage] = useState(false);
  const [cageRemovalNotice, setCageRemovalNotice] = useState('');
  const cageDeleteBusy = useRef(false);
  const cageDeleteSequence = useRef(0);
  const cageDeleteDialog = useRef<HTMLDialogElement>(null);
  const cageDeleteTrigger = useRef<HTMLButtonElement | null>(null);
  const cageDeleteTitle = useId();
  const cageDeleteOpen = cageDelete !== null;
  useEffect(() => {
    const dialog = cageDeleteDialog.current;
    if (cageDeleteOpen && dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [cageDeleteOpen]);
  const today = localDateKey(undefined, settings?.timeZone ?? undefined);

  // Cage modal
  const [showCageModal, setShowCageModal] = useState(false);
  const [editingCageId, setEditingCageId] = useState<string | null>(null);
  const [cageForm, setCageForm] = useState({
    code: '',
    section: 'Show Row A',
    cageType: 'breeder_doe' as CageType,
    dimensions: '30" x 36"',
    lastSanitizedAt: '',
    sanitationIntervalDays: String(DEFAULT_SANITATION_INTERVAL_DAYS),
    status: 'active' as BarnCage['status'],
    notes: '',
  });

  // Inventory modal
  const [showInvModal, setShowInvModal] = useState(false);
  const [editingInvId, setEditingInvId] = useState<string | null>(null);
  const [savingInventory, setSavingInventory] = useState(false);
  const [inventoryReason, setInventoryReason] = useState('');
  const [inventoryError, setInventoryError] = useState('');
  const [inventoryNotice, setInventoryNotice] = useState('');
  const [inventoryBusy, setInventoryBusy] = useState<Record<string, boolean>>({});
  const [inventoryNow, setInventoryNow] = useState(Date.now);
  useEffect(() => {
    if (tab !== 'inventory') return;
    setInventoryNow(Date.now());
    const tick = window.setInterval(() => setInventoryNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [tab]);
  const [invForm, setInvForm] = useState({
    name: '',
    category: 'feed' as InventoryCategory,
    quantity: '3',
    unit: 'bags',
    reorderLevel: '2',
    unitCostDollars: '',
    supplier: '',
    notes: '',
  });

  async function loadCages() {
    const request = ++cageRequest.current;
    setCagesLoad('loading');
    try {
      const rows = await apiFetch<BarnCage[]>('/barn/cages');
      if (!Array.isArray(rows)) throw new Error('Expected cages');
      if (request !== cageRequest.current) return;
      setCages(rows);
      setCagesLoad('ready');
    } catch {
      if (request === cageRequest.current) setCagesLoad('error');
    }
  }

  async function loadInventory() {
    const request = ++inventoryRequest.current;
    setInventoryLoad('loading');
    try {
      const rows = await apiFetch<InventoryItem[]>('/barn/inventory');
      if (!Array.isArray(rows)) throw new Error('Expected inventory');
      if (request !== inventoryRequest.current) return;
      setInventory(rows);
      setInventoryLoad('ready');
    } catch {
      if (request === inventoryRequest.current) setInventoryLoad('error');
    }
  }

  useEffect(() => {
    void loadCages();
    void loadInventory();
    return () => { cageRequest.current++; inventoryRequest.current++; };
  }, []);

  async function loadArchivedInventory() {
    const request = ++archiveRequest.current;
    setArchivedLoad('loading');
    try {
      const rows = await apiFetch<InventoryItem[]>('/barn/inventory?includeArchived=true');
      if (!Array.isArray(rows)) throw new Error('Expected inventory');
      if (request !== archiveRequest.current) return;
      setArchivedInventory(rows.filter((item) => item.archivedAt));
      setArchivedLoad('ready');
    } catch {
      if (request === archiveRequest.current) setArchivedLoad('error');
    }
  }

  useEffect(() => {
    if (!showArchived) return;
    void loadArchivedInventory();
    return () => { archiveRequest.current++; };
  }, [showArchived]);

  function openEditCage(c: BarnCage) {
    setEditingCageId(c.id);
    setCageError('');
    setCageForm({
      code: c.code,
      section: c.section,
      cageType: c.cageType,
      dimensions: c.dimensions,
      lastSanitizedAt: c.lastSanitizedAt?.slice(0, 10) || '',
      sanitationIntervalDays: String(c.sanitationIntervalDays ?? DEFAULT_SANITATION_INTERVAL_DAYS),
      status: c.status,
      notes: c.notes,
    });
    setShowCageModal(true);
  }

  async function saveCage(e: React.FormEvent) {
    e.preventDefault();
    setCageError('');
    const payload = { ...cageForm, lastSanitizedAt: cageForm.lastSanitizedAt || null, sanitationIntervalDays: Number(cageForm.sanitationIntervalDays) };
    try {
      await apiFetch(editingCageId ? `/barn/cages/${editingCageId}` : '/barn/cages', {
        method: editingCageId ? 'PUT' : 'POST', body: JSON.stringify(payload),
      });
      setEditingCageId(null);
      setShowCageModal(false);
      setCageForm((f) => ({ ...f, code: '', notes: '', lastSanitizedAt: '', sanitationIntervalDays: String(DEFAULT_SANITATION_INTERVAL_DAYS) }));
      await loadCages();
    } catch (error) {
      setCageError(error instanceof Error ? error.message : 'Could not save the cage.');
    }
  }

  async function markSanitizedToday(ids: string[]) {
    if (savingCleaning) return;
    setSavingCleaning(true);
    setCleaningError('');
    setCleaningStatus('');
    try {
      const result = await apiFetch<{ updated?: number; offlineQueued?: boolean }>('/barn/cages/sanitize', {
        method: 'POST',
        body: JSON.stringify({ ids, date: today }),
      });
      setReviewingCleaning(false);
      setSelectedCages((previous) => previous.filter((id) => !ids.includes(id)));
      if (result.offlineQueued) {
        setCleaningStatus('Cleaning dates queued. They will update after the server confirms them.');
      } else {
        setCleaningStatus(result.updated === 0 ? 'These cages have a newer cleaning date.' :
          `Recorded cleaning for ${result.updated} ${result.updated === 1 ? 'cage' : 'cages'}.`);
        await loadCages();
      }
    } catch (error) {
      setCleaningError(error instanceof Error ? error.message : 'Could not record cleaning.');
    } finally {
      setSavingCleaning(false);
    }
  }

  async function reviewCageDeletion(id: string, code: string) {
    if (cageDeleteBusy.current) return;
    const sequence = ++cageDeleteSequence.current;
    setCageRemovalNotice('');
    setCageDelete({ id, code, loading: true, error: '' });
    try {
      const impact = await apiFetch<CageDeletionImpact>(`/barn/cages/${id}/deletion-impact`, { cache: 'no-store', offlineCache: false });
      if (sequence === cageDeleteSequence.current) setCageDelete({ id, code, impact, loading: false, error: '' });
    } catch (error) {
      if (sequence === cageDeleteSequence.current) setCageDelete({
        id, code, loading: false, error: error instanceof Error ? error.message : 'Could not check this cage.',
      });
    }
  }

  function closeCageDeletion() {
    if (cageDeleteBusy.current) return;
    cageDeleteSequence.current++;
    cageDeleteDialog.current?.close();
    cageDeleteTrigger.current?.focus();
    setCageDelete(null);
  }

  async function confirmCageDeletion() {
    if (!cageDelete?.impact || cageDeleteBusy.current) return;
    const { id, code, impact } = cageDelete;
    cageDeleteBusy.current = true;
    setDeletingCage(true);
    try {
      // This destructive action depends on a live preview; never queue it offline.
      const signal = new AbortController().signal;
      await apiFetch(`/barn/cages/${id}?preview=${encodeURIComponent(impact.revision)}`, { method: 'DELETE', signal });
      setCageDelete(null);
      setSelectedCages((previous) => previous.filter((selected) => selected !== id));
      setCageRemovalNotice(`Removed cage ${code} from the map. Animal records were not changed.`);
      await loadCages();
    } catch (error) {
      setCageDelete({
        id, code, loading: false, error: error instanceof Error ? error.message : 'Could not delete this cage. Review it again before retrying.',
      });
    } finally {
      cageDeleteBusy.current = false;
      setDeletingCage(false);
    }
  }

  function openEditInv(item: InventoryItem) {
    setInventoryError('');
    setInventoryNotice('');
    setInventoryReason('');
    setEditingInvId(item.id);
    setInvForm({
      name: item.name,
      category: item.category,
      quantity: String(item.quantity),
      unit: item.unit,
      reorderLevel: String(item.reorderLevel),
      unitCostDollars: item.unitCostCents ? String(item.unitCostCents / 100) : '',
      supplier: item.supplier,
      notes: item.notes,
    });
    setShowInvModal(true);
  }

  function applyInventoryItem(updated: InventoryItem) {
    setInventory((items) => items.some((item) => item.id === updated.id)
      ? items.map((item) => item.id === updated.id ? updated : item)
      : [...items, updated]);
    setInventoryNow(Date.now());
  }

  async function saveInventory(e: React.FormEvent) {
    e.preventDefault();
    if (savingInventory) return;
    setSavingInventory(true);
    setInventoryError('');
    setInventoryNotice('');
    const payload = {
      name: invForm.name,
      category: invForm.category,
      quantity: Number(invForm.quantity),
      unit: invForm.unit,
      reorderLevel: Number(invForm.reorderLevel),
      unitCostCents: invForm.unitCostDollars ? Math.round(Number(invForm.unitCostDollars) * 100) : null,
      supplier: invForm.supplier,
      notes: invForm.notes,
      adjustmentReason: editingInvId ? inventoryReason.trim() : undefined,
    };
    try {
      const result = await apiFetch<InventoryItem | OfflineQueuedResult>(
        editingInvId ? `/barn/inventory/${editingInvId}` : '/barn/inventory',
        { method: editingInvId ? 'PUT' : 'POST', body: JSON.stringify(payload) },
      );
      if (isOfflineQueued(result)) setInventoryNotice('Supply item changes queued for sync. Counts shown are the last confirmed quantities.');
      else applyInventoryItem(result);
      setEditingInvId(null);
      setShowInvModal(false);
      setInvForm({ name: '', category: 'feed', quantity: '3', unit: 'bags', reorderLevel: '2', unitCostDollars: '', supplier: '', notes: '' });
    } catch (error) {
      setInventoryError(error instanceof Error ? error.message : 'Could not save the supply item.');
    } finally {
      setSavingInventory(false);
    }
  }

  async function changeInventoryQuantity(item: InventoryItem, change: { delta: number } | { undoAdjustmentId: string }) {
    if (inventoryBusy[item.id]) return;
    const undo = 'undoAdjustmentId' in change;
    const controller = undo ? new AbortController() : undefined;
    const timeout = controller && window.setTimeout(() => controller.abort(), 10_000);
    setInventoryBusy((current) => ({ ...current, [item.id]: true }));
    setInventoryError('');
    setInventoryNotice('');
    try {
      // Undo is time-sensitive and must be attempted online, never queued for later.
      const result = await apiFetch<InventoryItem | OfflineQueuedResult>(`/barn/inventory/${item.id}`, {
        method: 'PUT', body: JSON.stringify(change), signal: controller?.signal,
      });
      if (isOfflineQueued(result)) setInventoryNotice(`${item.name}: adjustment queued for sync. The displayed quantity has not changed yet.`);
      else {
        applyInventoryItem(result);
        if (undo) setInventoryNotice(`${item.name}: last adjustment undone.`);
      }
    } catch (error) {
      if (undo) {
        // Another device may have changed the count before undo reached the server.
        void loadInventory();
      }
      setInventoryError(error instanceof Error ? error.message : 'Could not update the inventory quantity.');
    } finally {
      if (timeout !== undefined) window.clearTimeout(timeout);
      setInventoryBusy((current) => ({ ...current, [item.id]: false }));
    }
  }

  async function manageInventory(item: InventoryItem, action: 'delete' | 'archive' | 'restore') {
    if (inventoryRemoval.current) return;
    if (action === 'delete' && !confirm(`Permanently delete "${item.name}"? It has no recorded quantity adjustments. To keep the item for reference, choose Archive instead.`)) return;
    if (action === 'archive' && !confirm(`Archive "${item.name}"? It will leave active inventory, but its details and quantity history will be retained.`)) return;
    inventoryRemoval.current = item.id;
    setInventoryRemoving(item.id);
    setInventoryError('');
    setInventoryNotice('');
    try {
      // Do not queue removal or archive/restore for later replay.
      const signal = new AbortController().signal;
      if (action === 'delete') {
        await apiFetch(`/barn/inventory/${item.id}`, { method: 'DELETE', signal });
        setInventory((items) => items.filter((entry) => entry.id !== item.id));
        setArchivedInventory((items) => items.filter((entry) => entry.id !== item.id));
      } else {
        const archived = action === 'archive';
        const result = await apiFetch<InventoryItem>(`/barn/inventory/${item.id}/archive`, {
          method: 'POST', body: JSON.stringify({ archived }), signal,
        });
        if (archived) {
          setInventory((items) => items.filter((entry) => entry.id !== item.id));
          setArchivedInventory((items) => [...items.filter((entry) => entry.id !== item.id), result]);
        } else {
          setArchivedInventory((items) => items.filter((entry) => entry.id !== item.id));
          applyInventoryItem(result);
        }
      }
      setInventoryNotice(action === 'archive' ? `${item.name} archived. Quantity history retained.`
        : action === 'restore' ? `${item.name} restored to active inventory.` : `${item.name} permanently deleted.`);
    } catch (error) {
      setInventoryError(error instanceof Error ? error.message : 'Could not update this supply item.');
      if (showArchived) void loadArchivedInventory();
      else void loadInventory();
    } finally {
      inventoryRemoval.current = null;
      setInventoryRemoving(null);
    }
  }

  const occupiedCount = cages.filter((c) => (c.occupants || []).length > 0).length;
  const lowStockItems = inventory.filter((i) => i.quantity <= i.reorderLevel);
  const visibleInventory = showArchived ? archivedInventory : lowStockOnly ? lowStockItems : inventory;
  const restockText = lowStockItems.map((i) =>
    `${i.name}: ${i.quantity} ${i.unit} on hand (reorder at ${i.reorderLevel} ${i.unit})`).join('\n');

  async function copyRestockList() {
    try {
      await navigator.clipboard.writeText(restockText);
      setRestockNotice('Restock shortlist copied.');
    } catch {
      setRestockNotice('Clipboard not available. Select and copy the text below.');
    }
  }

  // Group cages by section
  const cageQuery = cageSearchKey(cageSearch);
  const sectionLabel = (cage: BarnCage) => cage.section || 'Main Barn';
  const visibleCages = cages.filter((c) => {
    const { status } = cageSanitation(c.lastSanitizedAt, c.sanitationIntervalDays, today);
    if (cleaningFilter !== 'all' && status !== cleaningFilter) return false;
    return !cageQuery || [sectionLabel(c), c.code, ...(c.occupants || []).flatMap((o) => [o.name, o.tattoo])]
      .some((value) => value && cageSearchKey(value).includes(cageQuery));
  });
  const selectableCages = visibleCages.filter((cage) => !collapsedSections.has(sectionLabel(cage)));
  const reviewCages = cages.filter((c) => selectedCages.includes(c.id));
  const sections = new Map<string, BarnCage[]>();
  for (const c of visibleCages) {
    const key = sectionLabel(c);
    const list = sections.get(key) ?? [];
    list.push(c);
    sections.set(key, list);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Cages &amp; Feed</h1>
          <p className="text-sm text-stone-600">
            Visual cage occupancy map, sanitization tracker, and feed/hay/medical supply inventory.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              setEditingCageId(null);
              setCageError('');
              setCageForm((f) => ({ ...f, code: '', lastSanitizedAt: '', sanitationIntervalDays: String(DEFAULT_SANITATION_INTERVAL_DAYS), notes: '' }));
              setShowCageModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-stone-50 border border-[#E5E2D8] text-xs font-bold text-[#1B4332] cursor-pointer"
          >
            <Grid className="w-4 h-4" /> + Add Cage
          </button>
          <button
            onClick={() => {               setEditingInvId(null);
              setInventoryError('');
              setInventoryNotice('');
              setInventoryReason('');
              setShowInvModal(true); }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Supply Item
          </button>
        </div>
      </div>

      {lowStockItems.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-900">
            <div className="font-bold">Low Stock Reorder Alert ({lowStockItems.length})</div>
            <div className="text-xs mt-0.5">
              {lowStockItems.map((i) => `${i.name} (${i.quantity} ${i.unit} left)`).join(' • ')}
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1.5">
        <button
          onClick={() => setTab('cages')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'cages' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          <Box className="w-3.5 h-3.5" /> Cage &amp; Hutch Map ({occupiedCount}/{cages.length} occupied)
        </button>
        <button
          onClick={() => setTab('inventory')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'inventory' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          <Package className="w-3.5 h-3.5" /> Feed &amp; Supply Inventory ({inventory.length})
        </button>
      </div>

      {/* TAB 1: CAGES */}
      {tab === 'cages' && (
        <div className="space-y-6">
          {cageRemovalNotice && <p role="status" className="text-sm text-stone-700">{cageRemovalNotice}</p>}
          {cagesLoad === 'error' && <p role="alert" className="text-sm text-red-700">Could not load cages.{' '}
            <button type="button" className="font-semibold underline" onClick={() => void loadCages()}>Retry cages</button>
          </p>}
          {cagesLoad === 'loading' && <p role="status" className="text-sm text-stone-600">Loading cages…</p>}
          {cages.length > 0 && (
            <div className="space-y-3 rounded-xl border border-stone-300 bg-white p-3">
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">Search cages
                  <input type="search" placeholder="Section, cage code, or occupant" value={cageSearch}
                    onChange={(event) => setCageSearch(event.target.value)} className="min-w-0 rounded border border-stone-300 p-2" />
                </label>
                {cageSearch && <button type="button" className="btn-secondary" onClick={() => setCageSearch('')}>Clear cage search</button>}
                <label className="flex flex-col gap-1 text-sm font-medium">Cleaning status
                  <select className="rounded border border-stone-300 p-2" value={cleaningFilter}
                    onChange={(e) => { setCleaningFilter(e.target.value); setReviewingCleaning(false); setSelectedCages([]); }}>
                    <option value="all">All cages</option>
                    <option value="due">Due today</option>
                    <option value="overdue">Overdue</option>
                    <option value="unlogged">Never logged</option>
                    <option value="upcoming">Upcoming</option>
                  </select>
                </label>
                <button type="button" className="btn-secondary" disabled={savingCleaning || (!selectedCages.length && selectableCages.length === 0)}
                  onClick={() => setSelectedCages((current) => current.length ? [] : selectableCages.slice(0, 200).map((cage) => cage.id))}>
                  {selectedCages.length ? 'Clear cleaning selection' : selectableCages.length > 200 ? 'Select first 200 visible cages' : 'Select visible cages'}
                </button>
                <button type="button" className="btn-primary" disabled={savingCleaning || reviewCages.length === 0} onClick={() => setReviewingCleaning(true)}>
                  Review cleaning ({reviewCages.length})
                </button>
              </div>
              {reviewingCleaning && reviewCages.length > 0 && (
                <section aria-label="Review cages to mark cleaned" className="space-y-2 rounded border border-emerald-200 bg-emerald-50 p-3">
                  <p className="font-semibold">Record cleaning for {reviewCages.length} {reviewCages.length === 1 ? 'cage' : 'cages'} on {today}?</p>
                  <ul className="max-h-40 list-disc overflow-auto pl-5">
                    {reviewCages.map((cage) => <li key={cage.id}>{cage.section}: {cage.code}</li>)}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn-secondary" disabled={savingCleaning} onClick={() => setReviewingCleaning(false)}>Cancel</button>
                    <button type="button" className="btn-primary" disabled={savingCleaning} onClick={() => void markSanitizedToday(reviewCages.map((cage) => cage.id))}>Confirm cleaning</button>
                  </div>
                </section>
              )}
              {cleaningError && <p role="alert" className="text-sm text-red-700">{cleaningError}</p>}
              {cleaningStatus && <p role="status" className="text-sm text-emerald-800">{cleaningStatus}</p>}
            </div>
          )}
          {cages.length === 0 ? (
            cagesLoad === 'ready' && <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center text-sm text-stone-500">
              No cages mapped yet. Click <strong>+ Add Cage</strong> to map your barn rows and automatically track rabbit occupancy!
            </div>
          ) : (
            visibleCages.length === 0 ? <p role="status">{cageQuery ? 'No cages match this search and cleaning status.' : 'No cages match this cleaning status.'}</p>
              : Array.from(sections.entries()).map(([sectionName, list], index) => {
                const expanded = !collapsedSections.has(sectionName);
                const contentsId = `${sectionBaseId}-${index}`;
                return (
              <section key={sectionName} className="space-y-3">
                <h2 className="text-sm font-bold tracking-wide text-stone-700">
                  <button type="button" aria-expanded={expanded} aria-controls={contentsId}
                    onClick={() => toggleSection(sectionName)}
                    className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-lg px-2 text-left hover:bg-stone-100">
                    {expanded ? <ChevronDown size={16} className="shrink-0" aria-hidden="true" /> : <ChevronRight size={16} className="shrink-0" aria-hidden="true" />}
                    <span className="min-w-0 [overflow-wrap:anywhere]">{sectionName}</span>
                    <span className="shrink-0 font-normal text-stone-600">({list.length})</span>
                  </button>
                </h2>
                <div id={contentsId} hidden={!expanded}>
                {expanded && <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {list.map((c) => {
                    const occupants = c.occupants || [];
                    const isEmpty = occupants.length === 0;
                    const schedule = cageSanitation(c.lastSanitizedAt, c.sanitationIntervalDays, today);
                    const needsClean = schedule.status === 'due' || schedule.status === 'overdue';

                    return (
                      <div
                        key={c.id}
                        className={`min-w-0 bg-white rounded-2xl border p-4 space-y-3 ${
                          c.status === 'quarantine'
                            ? 'border-amber-300 bg-amber-50/30'
                            : isEmpty
                              ? 'border-dashed border-stone-300'
                              : 'border-[#E5E2D8]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="min-w-0 [overflow-wrap:anywhere] font-mono font-extrabold text-base text-[#1C241E]">{c.code}</span>
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                                {CAGE_TYPE_LABELS[c.cageType]}
                              </span>
                            </div>
                            <div className="text-[11px] text-stone-500 mt-0.5 [overflow-wrap:anywhere]">
                              {c.dimensions || 'Standard'} •{' '}
                              {c.lastSanitizedAt ? (
                                <span className={needsClean ? 'text-amber-700 font-semibold' : ''}>
                                  Cleaned {c.lastSanitizedAt.slice(0, 10)}
                                </span>
                              ) : (
                                'Not sanitized yet'
                              )}
                            </div>
                            <p className={needsClean ? 'text-xs font-semibold text-amber-800' : 'text-xs text-stone-600'}>
                              {schedule.status === 'overdue' ? `Overdue since ${schedule.due}` :
                                schedule.status === 'due' ? 'Due today' : schedule.due ? `Next cleaning ${schedule.due}` : 'No cleaning date logged'}
                              {' · '}Every {c.sanitationIntervalDays ?? DEFAULT_SANITATION_INTERVAL_DAYS} days
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button onClick={() => openEditCage(c)} className="p-1 text-stone-400 hover:text-[#1B4332] cursor-pointer" title="Edit cage">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={(event) => {
                              cageDeleteTrigger.current = event.currentTarget;
                              void reviewCageDeletion(c.id, c.code);
                            }} aria-label={`Review deletion for cage ${c.code}`} className="p-1 text-stone-300 hover:text-red-500 cursor-pointer" title="Delete cage">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Live Occupants */}
                        {isEmpty ? (
                          <div className="p-2.5 rounded-xl bg-stone-50 text-xs text-stone-400 text-center">
                            Empty / Available
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {occupants.map((o) => (
                              <Link
                                key={o.id}
                                to={`/rabbits/${o.id}`}
                                className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 p-2 rounded-xl bg-[#EDF6F0] hover:bg-[#D8F3DC] text-xs"
                              >
                                <span className="min-w-0 [overflow-wrap:anywhere] font-bold text-[#1B4332]">
                                  {o.sex === 'buck' ? '♂️' : o.sex === 'doe' ? '♀️' : '🐇'} {o.name}
                                </span>
                                <span className="min-w-0 [overflow-wrap:anywhere] font-mono text-[11px] text-[#2D6A4F]">{o.tattoo || o.breed}</span>
                              </Link>
                            ))}
                          </div>
                        )}

                        {c.notes && <p className="text-[11px] text-stone-500 [overflow-wrap:anywhere]">{c.notes}</p>}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <label className="flex items-center gap-2 text-xs">
                            <input type="checkbox" checked={selectedCages.includes(c.id)}
                              disabled={savingCleaning || (!selectedCages.includes(c.id) && selectedCages.length >= 200)}
                              onChange={(e) => {
                                setReviewingCleaning(false);
                                setSelectedCages((previous) => e.target.checked ? [...previous, c.id] : previous.filter((id) => id !== c.id));
                              }} />
                            Select {c.code} for cleaning
                          </label>
                          <button type="button" disabled={savingCleaning}
                            onClick={() => void markSanitizedToday([c.id])}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-[#EDF6F0] hover:text-[#1B4332] text-[11px] font-semibold cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" /> Sanitized Today
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>}
                </div>
              </section>
                );
              })
          )}
        </div>
      )}

      {cageDelete && (
        <dialog ref={cageDeleteDialog} aria-labelledby={cageDeleteTitle}
          onCancel={(event) => { event.preventDefault(); closeCageDeletion(); }}
          className="m-auto w-[min(90vw,32rem)] max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-3 sm:p-5 shadow-xl backdrop:bg-black/40">
          <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
            <h2 id={cageDeleteTitle} className="text-lg font-bold">Remove cage {cageDelete.impact?.code || cageDelete.code} from the map?</h2>
            {cageDelete.loading && <p role="status">Checking current cage assignments…</p>}
            {cageDelete.error && <p role="alert" className="text-sm text-red-700">{cageDelete.error}</p>}
            {cageDelete.impact && <>
              <p className="text-sm">Only the cage map entry will be deleted. Animals are not deleted or moved, and their recorded cage codes stay unchanged.</p>
              {cageDelete.impact.occupants.length > 0 ? <>
                <p className="text-sm font-semibold">Animals assigned to this cage code</p>
                <ul className="list-disc pl-5 text-sm">
                  {cageDelete.impact.occupants.map((animal) => <li key={animal.id}>
                    {animal.name}{animal.tattoo ? ` · #${animal.tattoo}` : ''} · {animal.status.replaceAll('_', ' ')}
                  </li>)}
                </ul>
              </> : <p className="text-sm">No animals have this cage code.</p>}
            </>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="workspace-button" autoFocus disabled={deletingCage} onClick={closeCageDeletion}>Keep cage</button>
              {!cageDelete.impact && !cageDelete.loading && <button type="button" className="workspace-button"
                onClick={() => void reviewCageDeletion(cageDelete.id, cageDelete.code)}>Review current assignments</button>}
              {cageDelete.impact && <button type="button" className="workspace-button text-red-700" disabled={deletingCage}
                onClick={() => void confirmCageDeletion()}>{deletingCage ? 'Removing…' : 'Permanently remove cage'}</button>}
            </div>
          </div>
        </dialog>
      )}

      {/* TAB 2: INVENTORY */}
      {tab === 'inventory' && !showInvModal && inventoryError && <p role="alert" className="text-sm text-red-700">{inventoryError}</p>}
      {tab === 'inventory' && inventoryNotice && <p role="status" className="text-sm text-stone-700">{inventoryNotice}</p>}
      {tab === 'inventory' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="col-span-full flex flex-wrap gap-2">
            <button type="button" aria-pressed={!showArchived} className="workspace-button" onClick={() => setShowArchived(false)}>Active supplies</button>
            <button type="button" aria-pressed={showArchived} className="workspace-button" onClick={() => setShowArchived(true)}>Archived supplies</button>
          </div>
          {(showArchived ? archivedLoad : inventoryLoad) === 'error' && <p role="alert" className="col-span-full text-sm text-red-700">{showArchived ? 'Could not load archived supplies.' : 'Could not load inventory.'}{' '}
            <button type="button" className="font-semibold underline" onClick={() => void (showArchived ? loadArchivedInventory() : loadInventory())}>Retry inventory</button>
          </p>}
          {(showArchived ? archivedLoad : inventoryLoad) === 'loading' && <p role="status" className="col-span-full text-sm text-stone-600">{showArchived ? 'Loading archived supplies…' : 'Loading inventory…'}</p>}
          {!showArchived && (inventory.length > 0 || inventoryLoad === 'ready') && <section aria-label="Inventory filters" className="col-span-full space-y-2">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={lowStockOnly} onChange={(event) => setLowStockOnly(event.target.checked)} /> Low stock only
              </label>
              {lowStockItems.length > 0 && <button type="button" className="workspace-button" aria-expanded={showRestock}
                onClick={() => { setShowRestock((open) => !open); setRestockNotice(''); }}>Restock shortlist</button>}
            </div>
            {showRestock && lowStockItems.length > 0 && <div className="space-y-2 border rounded-xl p-3">
              <label className="block">
                Restock list text
                <textarea className="block w-full rounded-lg border border-stone-300 p-2 text-sm" readOnly rows={Math.min(8, lowStockItems.length + 1)}
                  value={restockText} onFocus={(event) => event.currentTarget.select()} />
              </label>
              <button type="button" className="workspace-button" onClick={() => void copyRestockList()}>Copy restock list</button>
              {restockNotice && <p role="status" className="text-sm text-stone-700">{restockNotice}</p>}
            </div>}
          </section>}
          {!showArchived && inventory.length === 0 ? (
            inventoryLoad === 'ready' && <div className="sm:col-span-2 lg:col-span-3 bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center text-sm text-stone-500">
              No feed or supplies tracked yet. Click <strong>+ Add Supply Item</strong> to track pellets, hay, shavings, and medications!
            </div>
          ) : visibleInventory.length === 0 ? (
            showArchived ? archivedLoad === 'ready' && <p className="col-span-full text-sm text-stone-600">No archived supplies yet.</p>
              : <p className="col-span-full text-sm text-stone-600">No supplies are at or below their reorder level.</p>
          ) : (
            visibleInventory.map((item) => {
              const isLow = !showArchived && item.quantity <= item.reorderLevel;
              const history = item.recentAdjustments || [];
              const [latest] = history;
              const canUndo = latest?.undoUntil && Date.parse(latest.undoUntil) >= inventoryNow;
              return (
                <article
                  key={item.id}
                  aria-labelledby={`inventory-${item.id}-name`}
                  className={`bg-white rounded-2xl border p-4 flex flex-col justify-between space-y-3 ${
                    isLow ? 'border-amber-400 bg-amber-50/30' : 'border-[#E5E2D8]'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 basis-32">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                            {item.category}
                          </span>
                          {isLow && (
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              Low Stock
                            </span>
                          )}
                        </div>
                        <h3 id={`inventory-${item.id}-name`} className="font-bold text-sm text-[#1C241E] mt-1 [overflow-wrap:anywhere]">{item.name}</h3>
                      </div>
                      <div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1">
                        {showArchived ? <button type="button" className="workspace-button" disabled={inventoryRemoving !== null}
                          onClick={() => void manageInventory(item, 'restore')}>Restore</button> : <>
                          <button type="button" onClick={() => openEditInv(item)} className="p-1 text-stone-400 hover:text-[#1B4332] cursor-pointer" title="Edit item">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" className="workspace-button" disabled={inventoryRemoving !== null}
                            onClick={() => void manageInventory(item, 'archive')}>Archive</button>
                        </>}
                        {history.length === 0 && <button type="button" disabled={inventoryRemoving !== null}
                          onClick={() => void manageInventory(item, 'delete')} className="p-1 text-stone-500 hover:text-red-700 cursor-pointer" aria-label={`Permanently delete ${item.name}`}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>}
                      </div>
                    </div>

                    {showArchived && <p className="text-xs text-stone-600">Archived. Quantity history is retained.</p>}
                    {!showArchived && history.length > 0 && <p className="text-xs text-stone-600">Archive to remove this supply from active inventory without losing its history.</p>}
                    <div className="text-xs text-stone-500">
                      Reorder at: ≤ {item.reorderLevel} {item.unit}
                      {item.unitCostCents ? ` • ${formatCurrency(item.unitCostCents, settings?.currency)}/${item.unit}` : ''}
                    </div>
                    {item.supplier && <div className="text-xs text-stone-500">Supplier: {item.supplier}</div>}
                    {item.notes && <p className="text-[11px] text-stone-500">{item.notes}</p>}
                  </div>

                  <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
                    <div className="text-lg font-extrabold text-[#1C241E]">
                      {item.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })} <span className="text-xs font-medium text-stone-500">{item.unit}</span>
                    </div>
                    {!showArchived && <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => changeInventoryQuantity(item, { delta: -1 })}
                        disabled={item.quantity <= 0 || inventoryBusy[item.id]}
                        className="w-8 h-8 rounded-lg bg-stone-100 hover:bg-stone-200 flex items-center justify-center cursor-pointer"
                        title="Use 1"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => changeInventoryQuantity(item, { delta: 1 })}
                        disabled={inventoryBusy[item.id]}
                        className="w-8 h-8 rounded-lg bg-[#1B4332] hover:bg-[#2D6A4F] text-white flex items-center justify-center cursor-pointer"
                        title="Restock +1"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>}
                  </div>
                  {!showArchived && canUndo && (
                    <button type="button" disabled={inventoryBusy[item.id]}
                      onClick={() => changeInventoryQuantity(item, { undoAdjustmentId: latest.id })}
                      className="w-fit rounded-lg border border-stone-300 px-2 py-1 text-xs font-semibold">
                      Undo last adjustment
                    </button>
                  )}
                  {history.length > 0 && (
                    <details>
                      <summary className="cursor-pointer text-xs font-semibold">Recent adjustment history</summary>
                      <ol className="mt-2 space-y-2 text-xs">
                        {history.map((entry) => (
                          <li key={entry.id} className="border-l-2 border-stone-200 pl-2 [overflow-wrap:anywhere]">
                            <span className="font-semibold">{entry.delta > 0 ? '+' : ''}{entry.delta.toLocaleString(undefined, { maximumFractionDigits: 6 })} {entry.unit} · {entry.reason}</span>
                            <br />
                            <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: settings?.timeZone || undefined })}</time>
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Cage Modal */}
      {showCageModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{editingCageId ? 'Edit Cage' : 'Add Barn Cage'}</h3>
              <button onClick={() => setShowCageModal(false)} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveCage} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="Cage # (e.g. A-05) *" value={cageForm.code} onChange={(e) => setCageForm({ ...cageForm, code: e.target.value })} className="px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono" />
                <input placeholder="Section / Row" value={cageForm.section} onChange={(e) => setCageForm({ ...cageForm, section: e.target.value })} className="px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={cageForm.cageType} onChange={(e) => setCageForm({ ...cageForm, cageType: e.target.value as CageType })} className="px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white">
                  {(Object.keys(CAGE_TYPE_LABELS) as CageType[]).map((t) => (
                    <option key={t} value={t}>{CAGE_TYPE_LABELS[t]}</option>
                  ))}
                </select>
                <input placeholder='Dimensions (30" x 36")' value={cageForm.dimensions} onChange={(e) => setCageForm({ ...cageForm, dimensions: e.target.value })} className="px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={cageForm.status} onChange={(e) => setCageForm({ ...cageForm, status: e.target.value as any })} className="px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white">
                  <option value="active">Active</option>
                  <option value="quarantine">Quarantine</option>
                  <option value="maintenance">Maintenance</option>
                </select>
                <input type="date" value={cageForm.lastSanitizedAt} onChange={(e) => setCageForm({ ...cageForm, lastSanitizedAt: e.target.value })} className="px-2.5 py-2 rounded-xl border border-stone-300 text-xs" />
              </div>
              <label className="grid gap-1 text-xs font-semibold">Cleaning interval (days)
                <input type="number" required min={1} max={365} step={1} value={cageForm.sanitationIntervalDays}
                  onChange={(e) => setCageForm({ ...cageForm, sanitationIntervalDays: e.target.value })}
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm" />
              </label>
              {cageError && <p role="alert" className="text-sm text-red-700">{cageError}</p>}
              <textarea rows={2} placeholder="Notes (baby saver wire, rest mats, J-feeder)..." value={cageForm.notes} onChange={(e) => setCageForm({ ...cageForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowCageModal(false)} className="px-4 py-2 rounded-xl border border-stone-300 text-xs cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">Save Cage</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inventory Modal */}
      {showInvModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{editingInvId ? 'Edit Supply Item' : 'Add Feed / Supply Item'}</h3>
              <button onClick={() => setShowInvModal(false)} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveInventory} className="space-y-3">
              <input required placeholder="Item Name (e.g. 16% Rabbit Pellets 50lb) *" value={invForm.name} onChange={(e) => setInvForm({ ...invForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              <div className="grid grid-cols-2 gap-2">
                <select value={invForm.category} onChange={(e) => setInvForm({ ...invForm, category: e.target.value as InventoryCategory })} className="px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white">
                  <option value="feed">Feed / Pellets</option>
                  <option value="hay">Hay / Forage</option>
                  <option value="bedding">Bedding / Shavings</option>
                  <option value="medical">Medical / Supplements</option>
                  <option value="equipment">Cages / Equipment</option>
                  <option value="supplies">Supplies</option>
                  <option value="other">Other</option>
                </select>
                <input placeholder="Unit (bags, bales, bottles)" value={invForm.unit} onChange={(e) => setInvForm({ ...invForm, unit: e.target.value })} className="px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">On Hand</label>
                  <input type="number" step="0.5" min="0" value={invForm.quantity} onChange={(e) => setInvForm({ ...invForm, quantity: e.target.value })} className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Reorder At</label>
                  <input type="number" step="0.5" min="0" value={invForm.reorderLevel} onChange={(e) => setInvForm({ ...invForm, reorderLevel: e.target.value })} className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Cost ($/unit)</label>
                  <input type="number" step="0.01" min="0" value={invForm.unitCostDollars} onChange={(e) => setInvForm({ ...invForm, unitCostDollars: e.target.value })} className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-sm" />
                </div>
              </div>
              <input placeholder="Supplier / Feed Store" value={invForm.supplier} onChange={(e) => setInvForm({ ...invForm, supplier: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              {editingInvId && (
                <label className="grid gap-1 text-xs font-semibold">Quantity adjustment reason (optional)
                  <input value={inventoryReason} maxLength={100} onChange={(event) => setInventoryReason(event.target.value)} className="rounded-xl border border-stone-300 px-3 py-2 text-sm" />
                </label>
              )}
              {inventoryError && <p role="alert" className="text-sm text-red-700">{inventoryError}</p>}
              <textarea rows={2} placeholder="Storage location, batch notes..." value={invForm.notes} onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowInvModal(false)} className="px-4 py-2 rounded-xl border border-stone-300 text-xs cursor-pointer">Cancel</button>
                <button type="submit" disabled={savingInventory} className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer disabled:opacity-60">Save Item</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

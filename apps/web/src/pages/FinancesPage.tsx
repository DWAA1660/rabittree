import { exportFile } from '../lib/fileExport';
import { localDateKey } from '@rabbittree/shared';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { DollarSign, Download, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  formatCurrency,
  type Contact,
  type Rabbit,
  type Transaction,
} from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { ledgerAmountInput, parseLedgerAmount } from '../lib/ledgerAmount';
import { useAuth } from '../context/AuthContext';
import { BreederProfitabilityReport } from '../components/BreederProfitabilityReport';
import type { ProfitabilityPeriod } from '../lib/breederProfitability';
import { filterLedgerRows, ledgerCsv, ledgerTotals, NO_LEDGER_FILTERS, type LedgerFilters } from '../lib/ledgerReport';

type LedgerTransaction = Transaction & {
  healthRecordId?: string | null;
  healthExpenseHistory?: Array<{
    changedAt: string;
    before: { amountCents: number; date: string; description: string };
    after: { amountCents: number; date: string; description: string };
  }>;
};

const CONTACT_RELATIONSHIPS = [
  ['buyer', 'Buyer'], ['waitlist', 'Waitlist lead'], ['breeder', 'Fellow breeder'],
  ['supplier', 'Feed / supply'], ['vet', 'Veterinarian'], ['other', 'Other'],
] as const satisfies ReadonlyArray<readonly [Contact['contactType'], string]>;

type ContactSort = 'name-asc' | 'name-desc' | 'organization';

interface FinanceSummary {
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  byMonth: Array<{ month: string; incomeCents: number; expenseCents: number }>;
  byBreeder: Array<{ rabbitId: string; rabbitName: string; tattoo: string; incomeCents: number; expenseCents: number }>;
}

function usePanel<T>(path: string, initial: T) {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const generation = useRef(0);
  const reload = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError(false);
    try {
      const next = await apiFetch<T>(path);
      if (request === generation.current) setData(next);
    } catch {
      if (request === generation.current) setError(true);
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    void reload();
    return () => { ++generation.current; };
  }, [reload]);
  return { data, loading, error, reload };
}

function PanelStatus({ label, panel }: {
  label: string;
  panel: { loading: boolean; error: boolean; reload: () => Promise<void> };
}) {
  if (panel.error) {
    return <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      <p role="alert">Could not load {label}. Any shown results are from the previous load.</p>
      <button type="button" className="workspace-button mt-2" onClick={() => void panel.reload()}>Retry {label}</button>
    </div>;
  }
  if (panel.loading) return <p role="status" className="p-3 text-sm text-stone-600">Loading {label}…</p>;
  return null;
}

export function FinancesPage() {
  const { settings } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedStart = searchParams.get('start') || '';
  const dashboardStart = searchParams.get('dashboard') === 'month' && /^\d{4}-(0[1-9]|1[0-2])-01$/.test(requestedStart) ? requestedStart : '';
  const { hash } = useLocation();
  const [tab, setTab] = useState<'ledger' | 'roi' | 'contacts'>('ledger');
  const [profitabilityPeriod, setProfitabilityPeriod] = useState<ProfitabilityPeriod>({ start: '', end: '' });
  const ledgerPanel = usePanel<LedgerTransaction[]>('/finances/transactions', []);
  const roiPanel = usePanel<FinanceSummary | null>('/finances/summary', null);
  const contactsPanel = usePanel<Contact[]>('/contacts', []);
  const rabbitPanel = usePanel<Rabbit[]>('/rabbits', []);
  const { data: transactions } = ledgerPanel;
  const { data: summary } = roiPanel;
  const { data: contacts } = contactsPanel;
  const { data: rabbits } = rabbitPanel;
  const txInFlight = useRef(false);
  const contactInFlight = useRef(false);
  const txSubmit = useRef<HTMLButtonElement>(null);
  const contactSubmit = useRef<HTMLButtonElement>(null);
  const [txSaving, setTxSaving] = useState(false);
  const [contactSaving, setContactSaving] = useState(false);
  const [txSaveError, setTxSaveError] = useState('');
  const [contactSaveError, setContactSaveError] = useState('');

  useEffect(() => {
    if (txSaveError && !txSaving && document.activeElement === document.body) txSubmit.current?.focus();
  }, [txSaveError, txSaving]);
  useEffect(() => {
    if (contactSaveError && !contactSaving && document.activeElement === document.body) contactSubmit.current?.focus();
  }, [contactSaveError, contactSaving]);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editingContactId, setEditingContactId] = useState<string | null>(null);

  const [ledgerFilters, setLedgerFilters] = useState<LedgerFilters>(() => ({ ...NO_LEDGER_FILTERS, start: dashboardStart }));
  useEffect(() => {
    if (dashboardStart) setLedgerFilters({ ...NO_LEDGER_FILTERS, start: dashboardStart });
  }, [dashboardStart]);
  function clearLedgerFilters() {
    setLedgerFilters(NO_LEDGER_FILTERS);
    setExportError('');
    setExportStatus('');
    if (dashboardStart) setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete('dashboard');
      next.delete('start');
      return next;
    }, { replace: true });
  }
  const [exportError, setExportError] = useState('');
  const [exportStatus, setExportStatus] = useState('');
  const dateRangeInvalid = Boolean(ledgerFilters.start && ledgerFilters.end && ledgerFilters.start > ledgerFilters.end);
  const visibleTransactions = useMemo(() => dateRangeInvalid ? [] : filterLedgerRows(transactions, ledgerFilters), [transactions, ledgerFilters, dateRangeInvalid]);
  const totals = ledgerTotals(visibleTransactions);
  const currency = settings?.currency || 'USD';
  const ledgerCategories = Array.from(new Set(transactions.map((row) => row.category).filter(Boolean))).sort();
  const ledgerAnimals = Array.from(new Map(transactions.flatMap((row) =>
    row.rabbitId ? [[row.rabbitId, row.rabbitName || row.rabbitId] as const] : [])).entries())
    .sort((a, b) => a[1].localeCompare(b[1]));

  function setLedgerFilter<K extends keyof LedgerFilters>(key: K, value: LedgerFilters[K]) {
    setExportError('');
    setExportStatus('');
    setLedgerFilters((previous) => ({ ...previous, [key]: value }));
  }

  async function exportLedger() {
    if (!visibleTransactions.length || dateRangeInvalid) return;
    setExportError('');
    setExportStatus('');
    try {
      const filename = `rabbittree-ledger-${ledgerFilters.start || 'all-start'}-${ledgerFilters.end || 'all-end'}.csv`;
      const blob = new Blob(['\uFEFF', ledgerCsv(visibleTransactions, currency)], { type: 'text/csv;charset=utf-8' });
      const outcome = await exportFile(blob, filename);
      setExportStatus(outcome === 'canceled' ? 'Export canceled.' :
        outcome === 'shared' ? 'Export shared through your device.' : 'CSV download started.');
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Could not export the filtered ledger. Please try again.');
    }
  }

  useEffect(() => {
    if (tab === 'ledger' && hash.startsWith('#expense-')) {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' });
    }
  }, [hash, tab, visibleTransactions]);

  const [txForm, setTxForm] = useState({
    type: 'expense' as 'income' | 'expense',
    category: EXPENSE_CATEGORIES[0],
    amountDollars: '',
    date: localDateKey(undefined, settings?.timeZone ?? undefined),
    description: '',
    rabbitId: '',
    contactId: '',
  });

  const [contactForm, setContactForm] = useState({
    name: '',
    rabbitryName: '',
    contactType: 'buyer' as Contact['contactType'],
    email: '',
    phone: '',
    location: '',
    notes: '',
  });

  function startEditTx(t: Transaction) {
    if (txInFlight.current) return;
    setTxSaveError('');
    setAmountError('');
    setEditingTxId(t.id);
    setTxForm({
      type: t.type,
      category: t.category,
      amountDollars: ledgerAmountInput(t.amountCents),
      date: t.date,
      description: t.description,
      rabbitId: t.rabbitId || '',
      contactId: t.contactId || '',
    });
  }

  const [amountError, setAmountError] = useState('');

  async function handleAddTx(e: React.FormEvent) {
    e.preventDefault();
    if (txInFlight.current) return;
    setTxSaveError('');
    const amountCents = parseLedgerAmount(txForm.amountDollars);
    if (amountCents === null) {
      setAmountError('Enter a positive amount with at most two decimal places and no thousands separators.');
      return;
    }
    setAmountError('');
    const payload = {
      type: txForm.type,
      category: txForm.category,
      amountCents,
      date: txForm.date,
      description: txForm.description,
      rabbitId: txForm.rabbitId || null,
      contactId: txForm.contactId || null,
    };
    txInFlight.current = true;
    setTxSaving(true);
    try {
      const path = editingTxId ? `/finances/transactions/${editingTxId}` : '/finances/transactions';
      await apiFetch(path, { method: editingTxId ? 'PUT' : 'POST', body: JSON.stringify(payload) });
      setEditingTxId(null);
      setTxForm((f) => ({ ...f, amountDollars: '', description: '' }));
      void ledgerPanel.reload();
      void roiPanel.reload();
    } catch (error) {
      setTxSaveError(error instanceof Error ? `Could not save ledger entry: ${error.message}` : 'Could not save ledger entry. Try again.');
    } finally {
      txInFlight.current = false;
      setTxSaving(false);
    }
  }

  function startEditContact(c: Contact) {
    if (contactInFlight.current) return;
    setContactSaveError('');
    setEditingContactId(c.id);
    setContactForm({
      name: c.name,
      rabbitryName: c.rabbitryName,
      contactType: c.contactType,
      email: c.email,
      phone: c.phone,
      location: c.location,
      notes: c.notes,
    });
  }

  const [contactQuery, setContactQuery] = useState('');
  const [contactRelationship, setContactRelationship] = useState<Contact['contactType'] | ''>('');
  const [contactSort, setContactSort] = useState<ContactSort>('name-asc');

  const visibleContacts = useMemo(() => {
    const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase();
    const query = normalize(contactQuery.trim());
    const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
    return contacts.filter((contact) =>
      (!contactRelationship || contact.contactType === contactRelationship) &&
      (!query || normalize(contact.name).includes(query) || normalize(contact.rabbitryName).includes(query)),
    ).sort((first, second) => {
      if (contactSort === 'organization') {
        const firstOrg = first.rabbitryName.trim();
        const secondOrg = second.rabbitryName.trim();
        if (Boolean(firstOrg) !== Boolean(secondOrg)) return firstOrg ? -1 : 1;
        const org = collator.compare(firstOrg, secondOrg);
        if (org) return org;
      }
      const name = collator.compare(first.name, second.name);
      return (contactSort === 'name-desc' ? -name : name) || first.id.localeCompare(second.id);
    });
  }, [contacts, contactQuery, contactRelationship, contactSort]);

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    if (contactInFlight.current) return;
    setContactSaveError('');
    contactInFlight.current = true;
    setContactSaving(true);
    try {
      const path = editingContactId ? `/contacts/${editingContactId}` : '/contacts';
      await apiFetch(path, { method: editingContactId ? 'PUT' : 'POST', body: JSON.stringify(contactForm) });
      setEditingContactId(null);
      setContactForm({ name: '', rabbitryName: '', contactType: 'buyer', email: '', phone: '', location: '', notes: '' });
      void contactsPanel.reload();
      void ledgerPanel.reload(); // Refresh names shown on linked entries.
    } catch (error) {
      setContactSaveError(error instanceof Error ? `Could not save contact: ${error.message}` : 'Could not save contact. Try again.');
    } finally {
      contactInFlight.current = false;
      setContactSaving(false);
    }
  }

  const chartData = (summary?.byMonth || []).map((m) => ({
    month: m.month,
    Income: Number((m.incomeCents / 100).toFixed(2)),
    Expenses: Number((m.expenseCents / 100).toFixed(2)),
  }));

  const categories = txForm.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1C241E]">Finances & Contacts</h1>
        <p className="text-sm text-stone-600">
          Track rabbitry revenue, feed & show expenses, per-breeder profitability, and buyer/supplier contacts.
        </p>
      </div>

      {/* Totals Strip */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500 truncate">Total Income</div>
            <div className="text-base sm:text-xl lg:text-2xl font-bold tabular-nums text-emerald-700 mt-1 [overflow-wrap:anywhere]">
              {formatCurrency(summary.incomeCents, settings?.currency)}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500 truncate">Total Expenses</div>
            <div className="text-base sm:text-xl lg:text-2xl font-bold tabular-nums text-red-600 mt-1 [overflow-wrap:anywhere]">
              {formatCurrency(summary.expenseCents, settings?.currency)}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1 bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500 truncate">Net Profit</div>
            <div className={`text-base sm:text-xl lg:text-2xl font-bold tabular-nums mt-1 [overflow-wrap:anywhere] ${summary.netCents >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
              {formatCurrency(summary.netCents, settings?.currency)}
            </div>
          </div>
        </div>
      )}

      {dashboardStart && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
        <span>Dashboard filter: net income for transactions from {dashboardStart} onward.</span>
        <button type="button" onClick={clearLedgerFilters} className="workspace-button">Clear dashboard finance filter</button>
      </div>}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5">
        <button
          onClick={() => setTab('ledger')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'ledger' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Income & Expense Ledger
        </button>
        <button
          onClick={() => setTab('roi')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'roi' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Charts & Breeder ROI
        </button>
        <button
          onClick={() => setTab('contacts')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'contacts' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Contacts &amp; Waitlist{!contactsPanel.loading && !contactsPanel.error ? ` (${contacts.length})` : ''}
        </button>
      </div>

      {/* Ledger Tab */}
      {tab === 'ledger' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <form onSubmit={handleAddTx} aria-label="Ledger entry" className="min-w-0 bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3 h-fit">
            <PanelStatus label="animals for linking" panel={rabbitPanel} />
            <PanelStatus label="contacts for linking" panel={contactsPanel} />
            {txSaveError && <p role="alert" className="text-sm text-rose-800">{txSaveError}</p>}
            {txSaving && <p role="status" className="text-sm text-stone-600">Saving ledger entry…</p>}
            <fieldset disabled={txSaving} className="min-w-0 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
                <DollarSign className="w-4 h-4 text-[#1B4332]" /> {editingTxId ? 'Edit Transaction' : 'Record Transaction'}
              </div>
              {editingTxId && (
                <button
                  type="button"
                  onClick={() => { setTxSaveError(''); setAmountError(''); setEditingTxId(null); setTxForm((f) => ({ ...f, amountDollars: '', description: '' })); }}
                  className="text-xs font-semibold text-stone-500 hover:underline cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 bg-stone-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setTxForm({ ...txForm, type: 'income', category: INCOME_CATEGORIES[0] })}
                className={`py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                  txForm.type === 'income' ? 'bg-emerald-600 text-white' : 'text-stone-600'
                }`}
              >
                + Income
              </button>
              <button
                type="button"
                onClick={() => setTxForm({ ...txForm, type: 'expense', category: EXPENSE_CATEGORIES[0] })}
                className={`py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                  txForm.type === 'expense' ? 'bg-red-600 text-white' : 'text-stone-600'
                }`}
              >
                - Expense
              </button>
            </div>
            <select
              value={txForm.category}
              onChange={(e) => setTxForm({ ...txForm, category: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
            >
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2 [&>input]:min-w-0 [&>input]:w-full">
              <input
                type="text"
                required
                maxLength={32}
                placeholder={`Amount (${settings?.currency ?? "USD"})`}
                aria-label={`Amount (${settings?.currency ?? "USD"})`}
                aria-invalid={Boolean(amountError)}
                aria-describedby={amountError ? 'ledger-amount-help ledger-amount-error' : 'ledger-amount-help'}
                inputMode="decimal"
                value={txForm.amountDollars}
                onInvalid={() => setAmountError('Enter a ledger amount.')}
                onChange={(e) => { setAmountError(''); setTxForm({ ...txForm, amountDollars: e.target.value }); }}
                className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              <input
                type="date"
                required
                aria-label="Transaction date"
                value={txForm.date}
                onChange={(e) => setTxForm({ ...txForm, date: e.target.value })}
                className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              <p id="ledger-amount-help" className="col-span-full text-xs text-stone-600">Use up to 2 decimal places, without thousands separators.</p>
              {amountError && <p id="ledger-amount-error" role="alert" className="col-span-full text-xs text-rose-800">{amountError}</p>}
            </div>
            <input
              placeholder="Description (e.g. 50lb pellets, kit sale)"
              value={txForm.description}
              onChange={(e) => setTxForm({ ...txForm, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
            <select
              value={txForm.rabbitId}
              onChange={(e) => setTxForm({ ...txForm, rabbitId: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
            >
              <option value="">Link to Rabbit (optional)</option>
              {rabbits.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} {r.tattoo ? `(${r.tattoo})` : ''}
                </option>
              ))}
            </select>
            <select
              value={txForm.contactId}
              onChange={(e) => setTxForm({ ...txForm, contactId: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
            >
              <option value="">Link to Contact (optional)</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.contactType})
                </option>
              ))}
            </select>
            <button
              type="submit"
              ref={txSubmit}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#1B4332] text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {txSaving ? 'Saving…' : editingTxId ? 'Update Entry' : 'Save Entry'}
            </button>
            </fieldset>
          </form>

          <div className="min-w-0 lg:col-span-2 bg-white rounded-2xl border border-[#E5E2D8] divide-y divide-stone-100">
            <PanelStatus label="ledger entries" panel={ledgerPanel} />
            <section className="space-y-3 p-4" aria-labelledby="finance-ledger-filters">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="finance-ledger-filters" className="font-semibold text-[#1C241E]">Filter ledger</h2>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={clearLedgerFilters} className="workspace-button">Clear filters</button>
                  <button type="button" onClick={() => void exportLedger()} disabled={!visibleTransactions.length || dateRangeInvalid}
                    className="workspace-button inline-flex items-center gap-1.5 disabled:opacity-50">
                    <Download aria-hidden="true" className="size-4" /> Export filtered CSV
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="text-xs font-semibold">Search ledger
                  <input type="search" value={ledgerFilters.query} onChange={(event) => setLedgerFilter('query', event.target.value)}
                    placeholder="Description, category, animal, contact…" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm" />
                </label>
                <label className="text-xs font-semibold">Transaction type
                  <select value={ledgerFilters.type} onChange={(event) => setLedgerFilter('type', event.target.value as LedgerFilters['type'])}
                    className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm">
                    <option value="">Income and expenses</option><option value="income">Income</option><option value="expense">Expenses</option>
                  </select>
                </label>
                <label className="text-xs font-semibold">Start date
                  <input type="date" value={ledgerFilters.start} aria-invalid={dateRangeInvalid} aria-describedby={dateRangeInvalid ? 'ledger-date-error' : undefined}
                    onChange={(event) => setLedgerFilter('start', event.target.value)} className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm" />
                </label>
                <label className="text-xs font-semibold">End date
                  <input type="date" value={ledgerFilters.end} aria-invalid={dateRangeInvalid} aria-describedby={dateRangeInvalid ? 'ledger-date-error' : undefined}
                    onChange={(event) => setLedgerFilter('end', event.target.value)} className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm" />
                </label>
                <label className="text-xs font-semibold">Category
                  <select value={ledgerFilters.category} onChange={(event) => setLedgerFilter('category', event.target.value)}
                    className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm">
                    <option value="">All categories</option>
                    {ledgerCategories.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold">Animal
                  <select value={ledgerFilters.rabbitId} onChange={(event) => setLedgerFilter('rabbitId', event.target.value)}
                    className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm">
                    <option value="">All animals</option><option value="unlinked">No animal linked</option>
                    {ledgerAnimals.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </label>
              </div>
              {exportError && <p role="alert" className="text-sm text-red-700">{exportError}</p>}
              {dateRangeInvalid ? <p id="ledger-date-error" role="alert" className="text-sm text-red-700">Start date cannot be after end date.</p> : !ledgerPanel.loading && (!ledgerPanel.error || transactions.length > 0) ? (
                <p role="status" className="text-xs text-stone-600">
                  {visibleTransactions.length} {visibleTransactions.length === 1 ? 'entry' : 'entries'} · {currency} · Income {formatCurrency(totals.incomeCents, currency)}
                  {' · '}Expenses {formatCurrency(totals.expenseCents, currency)} · Net {formatCurrency(totals.netCents, currency)}
                </p>
              ) : null}
            </section>
            {exportStatus && <p role="status" className="px-4 py-2 text-sm text-stone-700">{exportStatus}</p>}
            {!ledgerPanel.loading && !ledgerPanel.error && !visibleTransactions.length && !dateRangeInvalid && <p className="px-4 py-3 text-sm text-stone-600">No ledger entries match the current filters.</p>}
            {visibleTransactions.map((t) => (
              <div id={`expense-${t.id}`} key={t.id} className="p-4 grid min-w-0 gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,auto)] md:items-start md:gap-3 target:bg-stone-100">
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-[#1C241E] [overflow-wrap:anywhere]">{t.description || t.category}</div>
                  <div className="text-xs text-stone-500 flex min-w-0 flex-wrap gap-x-2 gap-y-0.5 mt-0.5 [&>span]:min-w-0 [&>span]:max-w-full [&>span]:[overflow-wrap:anywhere]">
                    <span>{t.date}</span>
                    <span>• {t.category}</span>
                    {t.rabbitName && <span>• 🐇 {t.rabbitName}</span>}
                    {t.contactName && <span>• 👤 {t.contactName}</span>}
                  </div>
                  {t.healthRecordId && <Link to="/health" className="text-xs font-semibold text-[#1B4332] underline">Linked health record</Link>}
                  {Boolean(t.healthExpenseHistory?.length) && (
                    <details className="mt-2 text-xs text-stone-700">
                      <summary className="cursor-pointer font-semibold">Medical expense history</summary>
                      <ol className="mt-1 space-y-1">
                        {t.healthExpenseHistory?.map((event, index) => (
                          <li key={index} className="break-words">
                            {new Date(event.changedAt).toLocaleString()}: {formatCurrency(event.before.amountCents, settings?.currency)}
                            {' → '}{formatCurrency(event.after.amountCents, settings?.currency)}
                            {event.before.date !== event.after.date && ` (${event.before.date} → ${event.after.date})`}
                            {event.before.description !== event.after.description && ` · ${event.before.description} → ${event.after.description}`}
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                </div>
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className={`min-w-0 flex-1 font-bold tabular-nums text-sm [overflow-wrap:anywhere] ${t.type === 'income' ? 'text-emerald-700' : 'text-red-600'}`}>
                    {t.type === 'income' ? '+' : '-'}
                    {formatCurrency(t.amountCents, settings?.currency)}
                  </span>
                  <button
                    type="button"
                    disabled={txSaving}
                    aria-label="Edit transaction"
                    onClick={() => startEditTx(t)}
                    className="shrink-0 text-stone-400 hover:text-[#1B4332] cursor-pointer"
                    title="Edit transaction"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={async () => {
                      await apiFetch(`/finances/transactions/${t.id}`, { method: 'DELETE' });
                      void ledgerPanel.reload();
                      void roiPanel.reload();
                    }}
                    className="shrink-0 text-stone-300 hover:text-red-500 cursor-pointer"
                    aria-label="Delete transaction"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts & Per-Breeder ROI Tab */}
      {tab === 'roi' && <PanelStatus label="monthly cash-flow chart" panel={roiPanel} />}
      {tab === 'roi' && summary && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
            <h2 className="font-bold text-base mb-4">Monthly Cash Flow</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} unit="$" />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="Income" fill="#2D6A4F" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Expenses" fill="#DC2626" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {summary.byMonth.length ? (
              <div
                role="region"
                aria-label="Monthly cash flow table"
                tabIndex={0}
                className="mt-4 overflow-x-auto rounded-lg border border-stone-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332]"
              >
                <table className="w-full border-collapse text-sm">
                  <caption className="sr-only">Monthly cash flow amounts</caption>
                  <thead className="bg-stone-50 text-stone-700">
                    <tr>
                      <th scope="col" className="px-2.5 py-2 text-left">Month</th>
                      <th scope="col" className="px-2.5 py-2 text-right">Income</th>
                      <th scope="col" className="px-2.5 py-2 text-right">Expenses</th>
                      <th scope="col" className="px-2.5 py-2 text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {summary.byMonth.map(({ month, incomeCents, expenseCents }) => {
                      const date = new Date(`${month}-01T00:00:00Z`);
                      const monthLabel = Number.isNaN(date.getTime()) ? month :
                        date.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
                      return (
                        <tr key={month}>
                          <th scope="row" className="px-2.5 py-2 text-left font-medium">{monthLabel}</th>
                          <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums">{formatCurrency(incomeCents, currency)}</td>
                          <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums">{formatCurrency(expenseCents, currency)}</td>
                          <td className="whitespace-nowrap px-2.5 py-2 text-right font-semibold tabular-nums">{formatCurrency(incomeCents - expenseCents, currency)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <p className="mt-4 text-sm text-stone-600">No monthly cash flow to display yet.</p>}
          </div>

        </div>
      )}
      {tab === 'roi' && (
        <>
          <PanelStatus label="ledger rows for profitability" panel={ledgerPanel} />
          <BreederProfitabilityReport
            transactions={transactions}
            currency={currency}
            period={profitabilityPeriod}
            setPeriod={setProfitabilityPeriod}
            available={transactions.length > 0 || (!ledgerPanel.loading && !ledgerPanel.error)}
            openLedger={() => {
              setLedgerFilters({ ...NO_LEDGER_FILTERS, ...profitabilityPeriod });
              setExportError('');
              setExportStatus('');
              setTab('ledger');
            }}
          />
        </>
      )}

      {/* Contacts CRM Tab */}
      {tab === 'contacts' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <form onSubmit={handleAddContact} aria-label="Contact details" className="min-w-0 bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3 h-fit">
            {contactSaveError && <p role="alert" className="text-sm text-rose-800">{contactSaveError}</p>}
            {contactSaving && <p role="status" className="text-sm text-stone-600">Saving contact…</p>}
            <fieldset disabled={contactSaving} className="min-w-0 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
                <Users className="w-4 h-4 text-[#1B4332]" /> {editingContactId ? 'Edit Contact' : 'Add Contact'}
              </div>
              {editingContactId && (
                <button
                  type="button"
                  onClick={() => {
                    setContactSaveError('');
                    setEditingContactId(null);
                    setContactForm({ name: '', rabbitryName: '', contactType: 'buyer', email: '', phone: '', location: '', notes: '' });
                  }}
                  className="text-xs font-semibold text-stone-500 hover:underline cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
            <input
              required
              placeholder="Contact Name *"
              value={contactForm.name}
              onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
            <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0">
              <input
                placeholder="Rabbitry / Business"
                value={contactForm.rabbitryName}
                onChange={(e) => setContactForm({ ...contactForm, rabbitryName: e.target.value })}
                className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              <select
                value={contactForm.contactType}
                onChange={(e) => setContactForm({ ...contactForm, contactType: e.target.value as any })}
                className="px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
              >
                <option value="buyer">Buyer</option>
                <option value="waitlist">Waitlist Lead</option>
                <option value="breeder">Fellow Breeder</option>
                <option value="supplier">Feed / Supply</option>
                <option value="vet">Veterinarian</option>
                <option value="other">Other</option>
              </select>
            </div>
            <input
              placeholder="Email"
              value={contactForm.email}
              onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
            <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0">
              <input
                placeholder="Phone"
                value={contactForm.phone}
                onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              <input
                placeholder="City / State"
                value={contactForm.location}
                onChange={(e) => setContactForm({ ...contactForm, location: e.target.value })}
                className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Waitlist preferences or notes..."
              value={contactForm.notes}
              onChange={(e) => setContactForm({ ...contactForm, notes: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
            />
            <button
              type="submit"
              ref={contactSubmit}
              className="w-full py-2.5 rounded-xl bg-[#1B4332] text-white text-sm font-semibold cursor-pointer"
            >
              {contactSaving ? 'Saving…' : editingContactId ? 'Update Contact' : 'Save Contact'}
            </button>
            </fieldset>
          </form>

          <div className="min-w-0 lg:col-span-2 space-y-3">
            <section aria-labelledby="contact-filter-heading" className="space-y-3 rounded-2xl border border-[#E5E2D8] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="contact-filter-heading" className="font-semibold text-[#1C241E]">Find contacts</h2>
                <button type="button" className="workspace-button" onClick={() => {
                  setContactQuery('');
                  setContactRelationship('');
                  setContactSort('name-asc');
                }}>Reset contact filters</button>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="text-xs font-semibold text-stone-700">
                  Search contacts
                  <input type="search" placeholder="Name or organization" value={contactQuery}
                    onChange={(event) => setContactQuery(event.target.value)}
                    className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm" />
                </label>
                <label className="text-xs font-semibold text-stone-700">
                  Relationship
                  <select value={contactRelationship}
                    onChange={(event) => setContactRelationship(event.target.value as Contact['contactType'] | '')}
                    className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm">
                    <option value="">All relationships</option>
                    {CONTACT_RELATIONSHIPS.map(([type, label]) => <option key={type} value={type}>{label}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold text-stone-700">
                  Sort contacts
                  <select value={contactSort} onChange={(event) => setContactSort(event.target.value as ContactSort)}
                    className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm">
                    <option value="name-asc">Name (A–Z)</option>
                    <option value="name-desc">Name (Z–A)</option>
                    <option value="organization">Organization (A–Z)</option>
                  </select>
                </label>
              </div>
              {!contactsPanel.loading && !contactsPanel.error && (
                <p role="status" className="text-sm text-stone-600">
                  {!contacts.length ? 'No contacts yet.' : !visibleContacts.length ? 'No contacts match the current filters.' :
                    `${visibleContacts.length} of ${contacts.length} contacts`}
                </p>
              )}
            </section>
          <div className="lg:col-span-2 grid sm:grid-cols-2 gap-3 h-fit">
            <div className="sm:col-span-2">
              <PanelStatus label="contacts" panel={contactsPanel} />
            </div>
            {visibleContacts.map((c) => (
              <article key={c.id} aria-label={c.name} className="min-w-0 bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-1.5 [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                  <div className="min-w-0 flex-1 basis-28">
                    <div className="font-bold text-sm text-[#1C241E]">{c.name}</div>
                    {c.rabbitryName && <div className="text-xs text-stone-500">{c.rabbitryName}</div>}
                  </div>
                  <div className="ml-auto flex shrink-0 items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                      {c.contactType}
                    </span>
                    <button type="button" disabled={contactSaving} aria-label="Edit contact" onClick={() => startEditContact(c)} className="p-1 text-stone-400 hover:text-[#1B4332] cursor-pointer" title="Edit contact">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={async () => {
                        if (!confirm(`Delete contact ${c.name}?`)) return;
                        await apiFetch(`/contacts/${c.id}`, { method: 'DELETE' });
                        void contactsPanel.reload();
                        void ledgerPanel.reload();
                      }}
                      className="p-1 text-stone-300 hover:text-red-500 cursor-pointer"
                      aria-label="Delete contact"
                      title="Delete contact"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-xs text-stone-600 space-y-0.5">
                  {c.email && <div>{c.email}</div>}
                  {c.phone && <div>{c.phone}</div>}
                  {c.location && <div>{c.location}</div>}
                </div>
                {c.notes && <p className="text-xs text-stone-500 pt-1">{c.notes}</p>}
              </article>
            ))}
          </div>
          </div>
        </div>
      )}
    </div>
  );
}

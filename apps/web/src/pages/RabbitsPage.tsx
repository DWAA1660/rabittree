import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Award, Plus, ScanLine, Search, X } from 'lucide-react';
import {
  ARBA_BREEDS,
  describePhenotype,
  formatCurrency,
  formatWeight,
  lbsOzToGrams,
  parseGenotype,
  type Rabbit,
} from '@rabbittree/shared';
import { apiFetch, apiUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function RabbitsPage() {
  const { settings } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [rabbits, setRabbits] = useState<Rabbit[]>([]);
  const [allBreeders, setAllBreeders] = useState<Rabbit[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [sex, setSex] = useState('all');
  const [status, setStatus] = useState('all');
  const [includeExternal, setIncludeExternal] = useState(false);
  const [showNew, setShowNew] = useState(searchParams.get('new') === '1');

  // New rabbit form state
  const [form, setForm] = useState({
    prefix: settings?.prefix || '',
    name: '',
    tattoo: '',
    registrationNumber: '',
    gcNumber: '',
    sex: 'doe' as 'buck' | 'doe' | 'unknown',
    breed: 'Holland Lop',
    variety: '',
    genotype: '',
    dob: '',
    cage: '',
    weightLbs: '',
    weightOz: '',
    status: 'active' as Rabbit['status'],
    sireId: '',
    damId: '',
    priceDollars: '',
    isPublicForSale: false,
    isPedigreePublic: true,
    notes: '',
  });

  async function load() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q) qs.set('q', q);
      if (sex !== 'all') qs.set('sex', sex);
      if (status !== 'all') qs.set('status', status);
      if (includeExternal) qs.set('includeExternal', 'true');
      const [list, full] = await Promise.all([
        apiFetch<Rabbit[]>(`/rabbits?${qs.toString()}`),
        apiFetch<Rabbit[]>('/rabbits?includeExternal=true'),
      ]);
      setRabbits(list);
      setAllBreeders(full);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [sex, status, includeExternal]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const lbs = Number(form.weightLbs || 0);
    const oz = Number(form.weightOz || 0);
    const weightGrams = lbs > 0 || oz > 0 ? lbsOzToGrams(lbs, oz) : null;
    const priceCents = form.priceDollars ? Math.round(Number(form.priceDollars) * 100) : null;

    await apiFetch('/rabbits', {
      method: 'POST',
      body: JSON.stringify({
        prefix: form.prefix,
        name: form.name,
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
        priceCents,
        isPublicForSale: form.isPublicForSale || form.status === 'for_sale',
        isPedigreePublic: form.isPedigreePublic,
        notes: form.notes,
      }),
    });

    setShowNew(false);
    setSearchParams({});
    setForm((f) => ({ ...f, name: '', tattoo: '', variety: '', genotype: '', cage: '', notes: '' }));
    load();
  }

  const bucks = allBreeders.filter((r) => r.sex === 'buck');
  const does = allBreeders.filter((r) => r.sex === 'doe');

  const filtered = rabbits.filter((r) => {
    if (!q.trim()) return true;
    const term = q.toLowerCase();
    return (
      r.name.toLowerCase().includes(term) ||
      r.prefix.toLowerCase().includes(term) ||
      r.tattoo.toLowerCase().includes(term) ||
      r.breed.toLowerCase().includes(term) ||
      r.variety.toLowerCase().includes(term) ||
      r.cage.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Breeders & Herd</h1>
          <p className="text-sm text-stone-600">{filtered.length} rabbits matching your filter</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/ocr-import"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-stone-50 border border-[#E5E2D8] text-[#1C241E] text-sm font-semibold shadow-xs"
          >
            <ScanLine className="w-4 h-4 text-[#1B4332]" /> OCR Photo Import
          </Link>
          <button
            onClick={() => setShowNew(true)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" /> Add Rabbit
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, tattoo, breed, variety, cage..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
          />
        </div>
        <select
          value={sex}
          onChange={(e) => setSex(e.target.value)}
          className="px-3 py-2 rounded-xl border border-stone-200 text-sm bg-white"
        >
          <option value="all">All Sexes</option>
          <option value="buck">Bucks (Male)</option>
          <option value="doe">Does (Female)</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 rounded-xl border border-stone-200 text-sm bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Breeder</option>
          <option value="junior">Junior / Keeper</option>
          <option value="for_sale">For Sale</option>
          <option value="sold">Sold</option>
          <option value="butchered">Butchered</option>
          <option value="archived">Archived</option>
        </select>
        <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 cursor-pointer">
          <input
            type="checkbox"
            checked={includeExternal}
            onChange={(e) => setIncludeExternal(e.target.checked)}
            className="accent-[#1B4332]"
          />
          Show pedigree-only ancestors
        </label>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="py-12 text-center text-stone-500 text-sm">Loading herd...</div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center">
          <p className="text-stone-600 font-medium">No rabbits found.</p>
          <button
            onClick={() => setShowNew(true)}
            className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add your first rabbit
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((r) => (
            <Link
              key={r.id}
              to={`/rabbits/${r.id}`}
              className="group bg-white rounded-2xl border border-[#E5E2D8] hover:border-[#1B4332] hover:shadow-md transition p-4 flex gap-3.5"
            >
              <div className="w-16 h-16 rounded-xl bg-stone-100 overflow-hidden shrink-0 flex items-center justify-center border border-stone-200">
                {r.photoUrl ? (
                  <img src={apiUrl(r.photoUrl)} alt={r.name} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-2xl">{r.sex === 'buck' ? '♂️' : r.sex === 'doe' ? '♀️' : '🐇'}</span>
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
                    {r.sex}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {r.tattoo && (
                    <span className="font-mono bg-stone-100 text-stone-700 px-1.5 py-0.5 rounded">
                      #{r.tattoo}
                    </span>
                  )}
                  {r.cage && (
                    <span className="bg-stone-100 text-stone-600 px-1.5 py-0.5 rounded">Cage {r.cage}</span>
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
          ))}
        </div>
      )}

      {/* Create Rabbit Modal */}
      {showNew && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-xl border border-[#E5E2D8]">
            <div className="sticky top-0 bg-white px-6 py-4 border-b border-stone-200 flex items-center justify-between">
              <h2 className="font-bold text-lg text-[#1C241E]">Add New Rabbit</h2>
              <button
                onClick={() => { setShowNew(false); setSearchParams({}); }}
                className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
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
                    placeholder="e.g. Clover"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Ear Tattoo / ID</label>
                  <input
                    value={form.tattoo}
                    onChange={(e) => setForm({ ...form, tattoo: e.target.value })}
                    placeholder="e.g. MB08"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Sex</label>
                  <select
                    value={form.sex}
                    onChange={(e) => setForm({ ...form, sex: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="doe">Doe (Female)</option>
                    <option value="buck">Buck (Male)</option>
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
                    {ARBA_BREEDS.map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Variety / Color</label>
                  <input
                    value={form.variety}
                    onChange={(e) => setForm({ ...form, variety: e.target.value })}
                    placeholder="e.g. Broken Black Tort"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Genotype (A B C D E En V)
                  </label>
                  <input
                    value={form.genotype}
                    onChange={(e) => setForm({ ...form, genotype: e.target.value })}
                    placeholder="aa BB CC Dd ee Enen"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                  />
                  {form.genotype.trim() && (
                    <div className="text-[11px] text-emerald-700 mt-1">
                      Decoded phenotype: <strong>{describePhenotype(parseGenotype(form.genotype))}</strong>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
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
              </div>

              <div className="grid sm:grid-cols-4 gap-3">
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
                    <option value="for_sale">For Sale</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Sale Price ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.priceDollars}
                    onChange={(e) => setForm({ ...form, priceDollars: e.target.value })}
                    placeholder="100"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Sire (Father)</label>
                  <select
                    value={form.sireId}
                    onChange={(e) => setForm({ ...form, sireId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="">— Unknown / Add later on pedigree —</option>
                    {bucks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.prefix ? `${b.prefix} ` : ''}{b.name} {b.tattoo ? `(${b.tattoo})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Dam (Mother)</label>
                  <select
                    value={form.damId}
                    onChange={(e) => setForm({ ...form, damId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="">— Unknown / Add later on pedigree —</option>
                    {does.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.prefix ? `${d.prefix} ` : ''}{d.name} {d.tattoo ? `(${d.tattoo})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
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
                Allow public pedigree sharing (uncheck to keep this rabbit&apos;s pedigree Private)
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => { setShowNew(false); setSearchParams({}); }}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer"
                >
                  Save Rabbit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

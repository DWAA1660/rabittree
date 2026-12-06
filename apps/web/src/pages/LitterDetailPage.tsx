import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Plus, Scale, Trash2 } from 'lucide-react';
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
import { formatWeight, type Kit, type Litter, type Task } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface LitterDetailPayload {
  litter: Litter;
  kits: Kit[];
  tasks: Task[];
  financials: { incomeCents: number; expenseCents: number; netCents: number };
}

const CHART_COLORS = ['#1B4332', '#2563EB', '#DB2777', '#D97706', '#7C3AED', '#059669', '#DC2626', '#0891B2'];

export function LitterDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { settings } = useAuth();
  const [data, setData] = useState<LitterDetailPayload | null>(null);
  const [kindleDate, setKindleDate] = useState(new Date().toISOString().slice(0, 10));
  const [bornAlive, setBornAlive] = useState('6');
  const [bornDead, setBornDead] = useState('0');
  const [weightKitId, setWeightKitId] = useState<string | null>(null);
  const [weightGrams, setWeightGrams] = useState('');

  async function load() {
    if (!id) return;
    const res = await apiFetch<LitterDetailPayload>(`/litters/${id}`);
    setData(res);
    if (res.litter.kindleDate) setKindleDate(res.litter.kindleDate);
    if (res.litter.bornAlive) setBornAlive(String(res.litter.bornAlive));
    if (res.litter.bornDead) setBornDead(String(res.litter.bornDead));
  }

  useEffect(() => {
    load();
  }, [id]);

  async function recordPalpation(result: 'positive' | 'negative') {
    if (!id) return;
    await apiFetch(`/litters/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        palpationResult: result,
        palpationDate: new Date().toISOString().slice(0, 10),
      }),
    });
    load();
  }

  async function recordKindling(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    await apiFetch(`/litters/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        kindleDate,
        bornAlive: Number(bornAlive),
        bornDead: Number(bornDead),
        autoGenerateKits: true,
      }),
    });
    load();
  }

  async function markWeaned() {
    if (!id) return;
    await apiFetch(`/litters/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ weanDate: new Date().toISOString().slice(0, 10), status: 'weaned' }),
    });
    load();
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
    if (!weightKitId || !Number(weightGrams)) return;
    await apiFetch(`/kits/${weightKitId}/weights`, {
      method: 'POST',
      body: JSON.stringify({ weightGrams: Number(weightGrams) }),
    });
    setWeightKitId(null);
    setWeightGrams('');
    load();
  }

  async function promoteKit(kit: Kit) {
    const res = await apiFetch<{ rabbit: { id: string } }>(`/kits/${kit.id}/promote`, {
      method: 'POST',
      body: JSON.stringify({ name: kit.name, status: 'junior' }),
    });
    navigate(`/rabbits/${res.rabbit.id}`);
  }

  async function addSingleKit() {
    if (!id || !data) return;
    await apiFetch(`/litters/${id}/kits`, {
      method: 'POST',
      body: JSON.stringify({ name: `Kit #${data.kits.length + 1}` }),
    });
    load();
  }

  async function deleteLitter() {
    if (!id || !confirm('Delete this litter and its kits?')) return;
    await apiFetch(`/litters/${id}`, { method: 'DELETE' });
    navigate('/litters');
  }

  if (!data) {
    return <div className="py-12 text-center text-stone-500 text-sm">Loading litter...</div>;
  }

  const { litter, kits } = data;

  // Build multi-kit growth curve dataset indexed by ageDays
  const ageMap = new Map<number, Record<string, number>>();
  for (const k of kits) {
    for (const w of k.weights || []) {
      const day = w.ageDays ?? 0;
      const point = ageMap.get(day) ?? { day };
      point[k.name || k.id] = Math.round(w.weightGrams);
      ageMap.set(day, point);
    }
  }
  const growthChartData = Array.from(ageMap.values()).sort((a, b) => a.day - b.day);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link to="/litters" className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-[#1B4332]">
          <ArrowLeft className="w-4 h-4" /> Back to Litters
        </Link>
        <button onClick={deleteLitter} className="p-2 rounded-xl text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Litter Summary Card */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-[#1C241E]">Litter {litter.code}</h1>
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
            {litter.palpationResult === 'pending' && (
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
            <div className="text-stone-500">Bred Date</div>
            <div className="font-bold text-sm mt-0.5">{litter.bredDate}</div>
          </div>
          <div className="p-3 rounded-xl bg-stone-50">
            <div className="text-stone-500">Palpation</div>
            <div className="font-bold text-sm mt-0.5 capitalize">{litter.palpationResult}</div>
          </div>
          <div className="p-3 rounded-xl bg-stone-50">
            <div className="text-stone-500">Expected Due</div>
            <div className="font-bold text-sm mt-0.5">{litter.expectedDueDate || '—'}</div>
          </div>
          <div className="p-3 rounded-xl bg-stone-50">
            <div className="text-stone-500">Kindled</div>
            <div className="font-bold text-sm mt-0.5">{litter.kindleDate || 'Not yet'}</div>
          </div>
          <div className="p-3 rounded-xl bg-stone-50">
            <div className="text-stone-500">Born Alive / Dead</div>
            <div className="font-bold text-sm mt-0.5">{litter.bornAlive} / {litter.bornDead}</div>
          </div>
        </div>

        {/* Kindling Recorder if not yet kindled */}
        {!litter.kindleDate && (
          <form onSubmit={recordKindling} className="p-4 rounded-xl bg-[#EDF6F0] border border-[#B7E4C7] flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1B4332] mb-1">Kindle Date</label>
              <input
                type="date"
                value={kindleDate}
                onChange={(e) => setKindleDate(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1B4332] mb-1">Born Alive</label>
              <input
                type="number"
                min="0"
                max="20"
                value={bornAlive}
                onChange={(e) => setBornAlive(e.target.value)}
                className="w-20 px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1B4332] mb-1">Born Dead</label>
              <input
                type="number"
                min="0"
                max="20"
                value={bornDead}
                onChange={(e) => setBornDead(e.target.value)}
                className="w-20 px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
            >
              Record Kindling & Generate Kits
            </button>
          </form>
        )}
      </div>

      {/* Kit Growth Curve Chart */}
      {growthChartData.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
          <h2 className="font-bold text-base text-[#1C241E] mb-3">Kit Growth Curve (grams by age in days)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={growthChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} unit="d" />
                <YAxis tick={{ fontSize: 11 }} unit="g" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {kits.map((k, idx) => (
                  <Line
                    key={k.id}
                    type="monotone"
                    dataKey={k.name || k.id}
                    stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Individual Kits Table */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-base text-[#1C241E]">Individual Kits ({kits.length})</h2>
          <button
            onClick={addSingleKit}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Kit
          </button>
        </div>

        {kits.length === 0 ? (
          <p className="text-sm text-stone-500 py-4 text-center">
            Record kindling above or add kits manually to track individual weights, statuses, harvest dress-out, and promotions.
          </p>
        ) : (
          <div className="overflow-x-auto">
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
                {kits.map((k) => {
                  const dressOut =
                    k.liveWeightGrams && k.dressedWeightGrams
                      ? `${Math.round((k.dressedWeightGrams / k.liveWeightGrams) * 1000) / 10}%`
                      : null;

                  return (
                    <tr key={k.id} className="hover:bg-stone-50/70">
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-[#1C241E]">{k.name}</div>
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
                          onClick={() => setWeightKitId(k.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-semibold cursor-pointer"
                        >
                          <Scale className="w-3 h-3" /> Weigh
                        </button>
                        {k.promotedRabbitId ? (
                          <Link
                            to={`/rabbits/${k.promotedRabbitId}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-semibold"
                          >
                            Breeder <ArrowUpRight className="w-3 h-3" />
                          </Link>
                        ) : (
                          <button
                            onClick={() => promoteKit(k)}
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

      {/* Log Kit Weight Modal */}
      {weightKitId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-xl">
            <h3 className="font-bold text-base mb-3">Log Kit Weight</h3>
            <form onSubmit={logKitWeight} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Weight (grams)</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={weightGrams}
                  onChange={(e) => setWeightGrams(e.target.value)}
                  placeholder="e.g. 680"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWeightKitId(null)}
                  className="px-3 py-1.5 rounded-xl border border-stone-300 text-xs font-medium"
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

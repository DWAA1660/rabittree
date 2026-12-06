import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CheckCircle2, Pencil, Plus, Trash2 } from 'lucide-react';
import { SHOW_PLACEMENTS, type Rabbit, type ShowRecord } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';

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

export function ShowsPage() {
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

  async function load() {
    const [s, r] = await Promise.all([
      apiFetch<ShowsResponse>('/shows'),
      apiFetch<Rabbit[]>('/rabbits'),
    ]);
    setData(s);
    setRabbits(r);
    if (r.length && !form.rabbitId) setForm((f) => ({ ...f, rabbitId: r[0].id }));
  }

  useEffect(() => {
    load();
  }, []);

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

  async function handleSubmit(e: React.FormEvent) {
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
    load();
  }

  async function handleDelete(id: string) {
    await apiFetch(`/shows/${id}`, { method: 'DELETE' });
    load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1C241E]">ARBA Shows & Grand Champion Legs</h1>
        <p className="text-sm text-stone-600">
          Track show strings, placements, judge remarks, and automatic ARBA Grand Champion eligibility (3+ legs, senior leg, 2+ judges).
        </p>
      </div>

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
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3 h-fit">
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
            ARBA Leg Won (≥5 rabbits & ≥3 exhibitors)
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
                <div className="space-y-1">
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
                  <button onClick={() => handleDelete(s.id)} className="text-stone-300 hover:text-red-500 cursor-pointer" title="Delete show entry">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

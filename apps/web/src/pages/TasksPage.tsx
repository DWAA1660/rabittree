import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Circle, Copy, Plus, Repeat, Trash2 } from 'lucide-react';
import type { BreedChainTemplate, Task } from '@rabbittree/shared';
import { apiFetch, apiUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function TasksPage() {
  const { settings } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [chains, setChains] = useState<BreedChainTemplate[]>([]);
  const [tab, setTab] = useState<'pending' | 'completed' | 'chains'>('pending');
  const [copiedIcs, setCopiedIcs] = useState(false);

  const [newTask, setNewTask] = useState({
    title: '',
    dueDate: new Date().toISOString().slice(0, 10),
    category: 'chore',
    priority: 'normal' as 'low' | 'normal' | 'high',
    recurrence: 'none' as Task['recurrence'],
    notes: '',
  });

  async function load() {
    const [t, c] = await Promise.all([
      apiFetch<Task[]>('/tasks'),
      apiFetch<BreedChainTemplate[]>('/breed-chains'),
    ]);
    setTasks(t);
    setChains(c);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/tasks', {
      method: 'POST',
      body: JSON.stringify(newTask),
    });
    setNewTask({ ...newTask, title: '', notes: '' });
    load();
  }

  async function toggleTask(t: Task) {
    await apiFetch(`/tasks/${t.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: t.status === 'completed' ? 'pending' : 'completed' }),
    });
    load();
  }

  async function deleteTask(id: string) {
    await apiFetch(`/tasks/${id}`, { method: 'DELETE' });
    load();
  }

  const today = new Date().toISOString().slice(0, 10);
  const pending = tasks.filter((t) => t.status === 'pending');
  const completed = tasks.filter((t) => t.status === 'completed');

  const icsUrl = settings?.calendarToken
    ? `${window.location.origin}${apiUrl(`/api/v1/calendar/${settings.calendarToken}.ics`)}`
    : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Tasks, Schedules & Breed Chains</h1>
          <p className="text-sm text-stone-600">
            Manage daily chores, automated gestation chains, and sync directly with Apple or Google Calendar.
          </p>
        </div>
      </div>

      {/* Calendar Sync Banner */}
      {icsUrl && (
        <div className="bg-[#EDF6F0] border border-[#B7E4C7] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Calendar className="w-5 h-5 text-[#1B4332] shrink-0 mt-0.5" />
            <div className="text-xs text-[#1B4332]">
              <div className="font-bold text-sm">External Calendar Sync (.ics Feed)</div>
              <div className="mt-0.5 text-[#2D6A4F]">
                Subscribe in Google Calendar, Apple Calendar, or Outlook to keep all palpation, kindling, weaning, and barn chores synced automatically.
              </div>
            </div>
          </div>
          <button
            onClick={() => {
              navigator.clipboard.writeText(icsUrl);
              setCopiedIcs(true);
              setTimeout(() => setCopiedIcs(false), 2000);
            }}
            className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" /> {copiedIcs ? 'Feed URL Copied!' : 'Copy iCal URL'}
          </button>
        </div>
      )}

      {/* Quick Add Task Bar */}
      <form onSubmit={handleAddTask} className="bg-white rounded-2xl border border-[#E5E2D8] p-4 grid sm:grid-cols-12 gap-2.5">
        <input
          required
          value={newTask.title}
          onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
          placeholder="Add a barn task (e.g. Sanitize nest boxes, Trim nails Row B)..."
          className="sm:col-span-5 px-3 py-2 rounded-xl border border-stone-300 text-sm"
        />
        <input
          type="date"
          value={newTask.dueDate}
          onChange={(e) => setNewTask({ ...newTask, dueDate: e.target.value })}
          className="sm:col-span-2 px-3 py-2 rounded-xl border border-stone-300 text-sm"
        />
        <select
          value={newTask.recurrence}
          onChange={(e) => setNewTask({ ...newTask, recurrence: e.target.value as any })}
          className="sm:col-span-2 px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
        >
          <option value="none">One-time</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="biweekly">Biweekly</option>
          <option value="monthly">Monthly</option>
        </select>
        <select
          value={newTask.priority}
          onChange={(e) => setNewTask({ ...newTask, priority: e.target.value as any })}
          className="sm:col-span-1 px-2 py-2 rounded-xl border border-stone-300 text-sm bg-white"
        >
          <option value="normal">Normal</option>
          <option value="high">High</option>
          <option value="low">Low</option>
        </select>
        <button
          type="submit"
          className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add Task
        </button>
      </form>

      {/* Tabs */}
      <div className="flex gap-1.5">
        <button
          onClick={() => setTab('pending')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'pending' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Pending ({pending.length})
        </button>
        <button
          onClick={() => setTab('completed')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'completed' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Completed ({completed.length})
        </button>
        <button
          onClick={() => setTab('chains')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'chains' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Breed Chain Templates ({chains.length})
        </button>
      </div>

      {/* Tasks List */}
      {(tab === 'pending' || tab === 'completed') && (
        <div className="bg-white rounded-2xl border border-[#E5E2D8] divide-y divide-stone-100">
          {(tab === 'pending' ? pending : completed).length === 0 ? (
            <div className="p-10 text-center text-stone-500 text-sm">No tasks in this list.</div>
          ) : (
            (tab === 'pending' ? pending : completed).map((t) => {
              const isOverdue = t.status === 'pending' && t.dueDate < today;
              const isToday = t.dueDate === today;
              return (
                <div key={t.id} className="p-4 flex items-center gap-3">
                  <button onClick={() => toggleTask(t)} className="text-stone-400 hover:text-emerald-600 cursor-pointer">
                    {t.status === 'completed' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={`text-sm font-medium ${t.status === 'completed' ? 'line-through text-stone-400' : 'text-[#1C241E]'}`}>
                      {t.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 mt-0.5">
                      <span className="capitalize">{t.category}</span>
                      {t.recurrence !== 'none' && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium">
                          <Repeat className="w-3 h-3" /> {t.recurrence}
                        </span>
                      )}
                      {t.notes && <span className="truncate">• {t.notes}</span>}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                      isOverdue
                        ? 'bg-red-100 text-red-700'
                        : isToday
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-stone-100 text-stone-600'
                    }`}
                  >
                    {t.dueDate}
                  </span>
                  <button onClick={() => deleteTask(t.id)} className="text-stone-300 hover:text-red-500 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Breed Chain Templates */}
      {tab === 'chains' && (
        <div className="grid md:grid-cols-2 gap-4">
          {chains.map((chain) => (
            <div key={chain.id} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-base text-[#1C241E]">{chain.name}</h3>
                  <p className="text-xs text-stone-500">{chain.description}</p>
                </div>
                {chain.isDefault && (
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#D8F3DC] text-[#1B4332]">
                    Default
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                {chain.steps.map((s, idx) => (
                  <div key={idx} className="flex items-center gap-3 text-xs p-2 rounded-lg bg-stone-50">
                    <span className="font-mono font-bold text-[#1B4332] w-14 shrink-0">Day +{s.dayOffset}</span>
                    <span className="font-medium text-stone-800">{s.title}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

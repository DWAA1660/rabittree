import { localDateKey } from '@rabbittree/shared';
import React, { useEffect, useRef, useState } from 'react';
import { Calendar, CheckCircle2, Circle, Copy, Pencil, Plus, Repeat, Trash2, X } from 'lucide-react';
import type { BreedChainStep, BreedChainTemplate, Task } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { publicCalendarUrl } from '../lib/publicUrl';
import { useAuth } from '../context/AuthContext';
import { CompleteTaskModal, getTaskCompletionKind } from '../components/CompleteTaskModal';

type LoadState = 'loading' | 'loaded' | 'failed';

function LoadNotice({ state, label, retry }: { state: LoadState; label: string; retry: () => void }) {
  if (state === 'loading') return <div role="status" className="p-4 text-sm text-stone-600">Loading {label}…</div>;
  if (state === 'loaded') return null;
  return (
    <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-800 flex flex-wrap items-center gap-3">
      <span role="alert">Could not load {label}.</span>
      <button type="button" className="font-semibold underline" onClick={retry}>Retry {label}</button>
    </div>
  );
}

export function TasksPage() {
  const { settings } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [chains, setChains] = useState<BreedChainTemplate[]>([]);
  const [taskLoad, setTaskLoad] = useState<LoadState>('loading');
  const [chainLoad, setChainLoad] = useState<LoadState>('loading');
  const taskRequest = useRef(0);
  const chainRequest = useRef(0);
  const [tab, setTab] = useState<'pending' | 'completed' | 'chains'>('pending');
  const [copiedIcs, setCopiedIcs] = useState(false);

  const [newTask, setNewTask] = useState({
    title: '',
    dueDate: localDateKey(undefined, settings?.timeZone ?? undefined),
    category: 'chore',
    priority: 'normal' as 'low' | 'normal' | 'high',
    recurrence: 'none' as Task['recurrence'],
    notes: '',
  });
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [completingTask, setCompletingTask] = useState<Task | null>(null);
  const [editingChain, setEditingChain] = useState<{
    id: string | null;
    name: string;
    description: string;
    isDefault: boolean;
    steps: BreedChainStep[];
  } | null>(null);

  async function loadTasks() {
    const generation = ++taskRequest.current;
    setTaskLoad('loading');
    try {
      const data = await apiFetch<Task[]>('/tasks');
      if (generation !== taskRequest.current) return;
      setTasks(data);
      setTaskLoad('loaded');
    } catch {
      if (generation === taskRequest.current) setTaskLoad('failed');
    }
  }

  async function loadChains() {
    const generation = ++chainRequest.current;
    setChainLoad('loading');
    try {
      const data = await apiFetch<BreedChainTemplate[]>('/breed-chains');
      if (generation !== chainRequest.current) return;
      setChains(data);
      setChainLoad('loaded');
    } catch {
      if (generation === chainRequest.current) setChainLoad('failed');
    }
  }

  useEffect(() => {
    void loadTasks();
    void loadChains();
    return () => {
      taskRequest.current++;
      chainRequest.current++;
    };
  }, []);

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/tasks', {
      method: 'POST',
      body: JSON.stringify(newTask),
    });
    setNewTask({ ...newTask, title: '', notes: '' });
    void loadTasks();
  }

  async function toggleTask(t: Task) {
    if (t.status !== 'completed' && getTaskCompletionKind(t) !== null) {
      setCompletingTask(t);
      return;
    }
    await apiFetch(`/tasks/${t.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: t.status === 'completed' ? 'pending' : 'completed' }),
    });
    void loadTasks();
  }

  async function deleteTask(id: string) {
    await apiFetch(`/tasks/${id}`, { method: 'DELETE' });
    void loadTasks();
  }

  async function saveEditTask(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTask) return;
    await apiFetch(`/tasks/${editingTask.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: editingTask.title,
        dueDate: editingTask.dueDate,
        category: editingTask.category,
        priority: editingTask.priority,
        recurrence: editingTask.recurrence,
        notes: editingTask.notes,
      }),
    });
    setEditingTask(null);
    void loadTasks();
  }

  async function saveChain(e: React.FormEvent) {
    e.preventDefault();
    if (!editingChain) return;
    const payload = {
      name: editingChain.name,
      description: editingChain.description,
      isDefault: editingChain.isDefault,
      steps: editingChain.steps.filter((s) => s.title.trim()),
    };
    if (editingChain.id) {
      await apiFetch(`/breed-chains/${editingChain.id}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await apiFetch('/breed-chains', { method: 'POST', body: JSON.stringify(payload) });
    }
    setEditingChain(null);
    void loadChains();
  }

  async function deleteChain(id: string) {
    if (!confirm('Delete this Breed Chain template?')) return;
    await apiFetch(`/breed-chains/${id}`, { method: 'DELETE' });
    void loadChains();
  }

  const today = localDateKey(undefined, settings?.timeZone ?? undefined);
  const pending = tasks.filter((t) => t.status === 'pending');
  const completed = tasks.filter((t) => t.status === 'completed');

  const icsUrl = settings?.calendarToken
    ? publicCalendarUrl(settings.calendarToken)
    : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Tasks & Calendar</h1>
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
          Pending{taskLoad === 'loaded' || tasks.length ? ` (${pending.length})` : ''}
        </button>
        <button
          onClick={() => setTab('completed')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'completed' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Completed{taskLoad === 'loaded' || tasks.length ? ` (${completed.length})` : ''}
        </button>
        <button
          onClick={() => setTab('chains')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'chains' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Breed Chain Templates{chainLoad === 'loaded' || chains.length ? ` (${chains.length})` : ''}
        </button>
      </div>

      <LoadNotice
        state={tab === 'chains' ? chainLoad : taskLoad}
        label={tab === 'chains' ? 'breed chain templates' : 'tasks'}
        retry={tab === 'chains' ? loadChains : loadTasks}
      />

      {/* Tasks List */}
      {(tab === 'pending' || tab === 'completed') && (
        <div className="bg-white rounded-2xl border border-[#E5E2D8] divide-y divide-stone-100">
          {(tab === 'pending' ? pending : completed).length === 0 ? (
            taskLoad === 'loaded' && <div className="p-10 text-center text-stone-500 text-sm">No tasks in this list.</div>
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
                  <button onClick={() => setEditingTask({ ...t })} className="text-stone-400 hover:text-[#1B4332] cursor-pointer" title="Edit task">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => deleteTask(t.id)} className="text-stone-300 hover:text-red-500 cursor-pointer" title="Delete task">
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
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() =>
                setEditingChain({
                  id: null,
                  name: '',
                  description: '',
                  isDefault: false,
                  steps: [
                    { dayOffset: 14, title: 'Palpate doe', category: 'breeding', notes: '' },
                    { dayOffset: 28, title: 'Place nest box', category: 'breeding', notes: '' },
                    { dayOffset: 31, title: 'Expected kindling', category: 'breeding', notes: '' },
                  ],
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> New Breed Chain
            </button>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {chains.map((chain) => (
              <div key={chain.id} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-base text-[#1C241E]">{chain.name}</h3>
                    <p className="text-xs text-stone-500">{chain.description}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {chain.isDefault && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#D8F3DC] text-[#1B4332]">
                        Default
                      </span>
                    )}
                    <button
                      onClick={() =>
                        setEditingChain({
                          id: chain.id,
                          name: chain.name,
                          description: chain.description,
                          isDefault: chain.isDefault,
                          steps: chain.steps.map((s) => ({ ...s })),
                        })
                      }
                      className="p-1.5 rounded-lg text-stone-400 hover:text-[#1B4332] hover:bg-stone-100 cursor-pointer"
                      title="Edit chain"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => deleteChain(chain.id)}
                      className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Delete chain"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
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
        </div>
      )}

      {/* Edit Task Modal */}
      {editingTask && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Edit Task</h3>
              <button onClick={() => setEditingTask(null)} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveEditTask} className="space-y-3">
              <input required value={editingTask.title} onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input type="date" value={editingTask.dueDate} onChange={(e) => setEditingTask({ ...editingTask, dueDate: e.target.value })} className="px-2.5 py-2 rounded-xl border border-stone-300 text-xs" />
                <select value={editingTask.priority} onChange={(e) => setEditingTask({ ...editingTask, priority: e.target.value as any })} className="px-2.5 py-2 rounded-xl border border-stone-300 text-xs bg-white">
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                </select>
                <select value={editingTask.recurrence} onChange={(e) => setEditingTask({ ...editingTask, recurrence: e.target.value as any })} className="px-2.5 py-2 rounded-xl border border-stone-300 text-xs bg-white">
                  <option value="none">One-time</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Biweekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              <textarea rows={2} placeholder="Notes" value={editingTask.notes} onChange={(e) => setEditingTask({ ...editingTask, notes: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingTask(null)} className="px-3 py-1.5 rounded-xl border border-stone-300 text-xs cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">Save Task</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit / Create Breed Chain Modal */}
      {editingChain && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{editingChain.id ? 'Edit Breed Chain' : 'New Breed Chain'}</h3>
              <button onClick={() => setEditingChain(null)} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveChain} className="space-y-3">
              <input required placeholder="Template Name *" value={editingChain.name} onChange={(e) => setEditingChain({ ...editingChain, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              <input placeholder="Description" value={editingChain.description} onChange={(e) => setEditingChain({ ...editingChain, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
                <input type="checkbox" checked={editingChain.isDefault} onChange={(e) => setEditingChain({ ...editingChain, isDefault: e.target.checked })} className="accent-[#1B4332]" />
                Use as Default Breed Chain
              </label>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-stone-600">
                  <span>Scheduled Steps (days after breeding)</span>
                  <button type="button" onClick={() => setEditingChain({ ...editingChain, steps: [...editingChain.steps, { dayOffset: 35, title: '', category: 'litter', notes: '' }] })} className="text-[#1B4332] hover:underline cursor-pointer">+ Add Step</button>
                </div>
                {editingChain.steps.map((st, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input type="number" min="0" value={st.dayOffset} onChange={(e) => { const steps = [...editingChain.steps]; steps[idx] = { ...steps[idx], dayOffset: Number(e.target.value) }; setEditingChain({ ...editingChain, steps }); }} className="col-span-3 px-2 py-1.5 rounded-lg border border-stone-300 text-xs font-mono" />
                    <input placeholder="Step title" value={st.title} onChange={(e) => { const steps = [...editingChain.steps]; steps[idx] = { ...steps[idx], title: e.target.value }; setEditingChain({ ...editingChain, steps }); }} className="col-span-8 px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs" />
                    <button type="button" onClick={() => setEditingChain({ ...editingChain, steps: editingChain.steps.filter((_, i) => i !== idx) })} className="col-span-1 text-stone-400 hover:text-red-500 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingChain(null)} className="px-4 py-2 rounded-xl border border-stone-300 text-xs cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">Save Chain</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {completingTask && (
        <CompleteTaskModal
          task={completingTask}
          onClose={() => setCompletingTask(null)}
          onCompleted={() => {
            setCompletingTask(null);
            void loadTasks();
          }}
        />
      )}
    </div>
  );
}

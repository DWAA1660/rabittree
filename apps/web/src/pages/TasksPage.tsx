import { localDateKey } from '@rabbittree/shared';
import { useSearchParams } from 'react-router-dom';
import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Circle, Pencil, Plus, Repeat, Trash2, X } from 'lucide-react';
import type { BreedChainStep, BreedChainTemplate, Task } from '@rabbittree/shared';
import { ApiError, apiFetch, discardOfflineWrite, getOfflineQueue, isOfflineQueued } from '../lib/api';
import { CalendarFeedSettings } from '../components/CalendarFeedSettings';
import { useAuth } from '../context/AuthContext';
import { useTaskFocusRefresh } from '../lib/useTaskFocusRefresh';
import { CompleteTaskModal, getTaskCompletionKind } from '../components/CompleteTaskModal';

function saveFailure(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

async function writeTask(path: string, method: 'POST' | 'PUT', draft: object) {
  const body = JSON.stringify(draft);
  const existing = new Set(getOfflineQueue().map(item => item.id));
  try {
    const result = await apiFetch<unknown>(path, { method, body });
    if (!isOfflineQueued(result)) return 'saved';
    const failed = getOfflineQueue().find(item => item.id === result.id)?.failure;
    if (failed) throw new Error(failed + ' Check the outbox before retrying.');
    return 'queued';
  } catch (error) {
    // This exact validation response precedes the INSERT. Other failures may
    // already have reached the server and must stay available in the outbox.
    const response = error instanceof ApiError ? error.responseBody : null;
    if (method === 'POST' && path === '/tasks' && error instanceof ApiError &&
        error.status === 400 && error.message === 'Invalid task data' &&
        response && typeof response === 'object' && 'details' in response &&
        response.details && typeof response.details === 'object' &&
        'fieldErrors' in response.details && 'formErrors' in response.details) {
      const rejected = getOfflineQueue().find(item =>
        !existing.has(item.id) && item.path === path && item.method === method && item.body === body && item.failure);
      if (rejected) {
        try { discardOfflineWrite(rejected.id); }
        catch { /* Leave the failed write visible if storage is unavailable. */ }
      }
    }
    throw error;
  }
}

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
  const [searchParams, setSearchParams] = useSearchParams();
  const dashboardDue = searchParams.get('dashboard') === 'due';
  function clearDashboardDue() {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete('dashboard');
      return next;
    }, { replace: true });
  }
  const [tasks, setTasks] = useState<Task[]>([]);
  const [chains, setChains] = useState<BreedChainTemplate[]>([]);
  const [taskLoad, setTaskLoad] = useState<LoadState>('loading');
  const [chainLoad, setChainLoad] = useState<LoadState>('loading');
  const taskRequest = useRef(0);
  const chainRequest = useRef(0);
  const [tab, setTab] = useState<'pending' | 'completed' | 'chains'>('pending');
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyCategory, setHistoryCategory] = useState('');
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState('');

  const [newTask, setNewTask] = useState({
    title: '',
    dueDate: localDateKey(undefined, settings?.timeZone ?? undefined),
    category: 'chore',
    priority: 'normal' as 'low' | 'normal' | 'high',
    recurrence: 'none' as Task['recurrence'],
    notes: '',
  });
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const addInFlight = useRef(false);
  const editInFlight = useRef(false);
  const editDialog = useRef<HTMLDialogElement>(null);
  const editTitle = useRef<HTMLInputElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const editHeadingId = React.useId();
  const [addingTask, setAddingTask] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [addError, setAddError] = useState('');
  const [editError, setEditError] = useState('');
  const [taskNotice, setTaskNotice] = useState('');
  const [removingTask, setRemovingTask] = useState<Task | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const deleteInFlight = useRef(false);
  const removeDialog = useRef<HTMLDialogElement>(null);
  const removeTrigger = useRef<HTMLButtonElement | null>(null);
  const keepTaskButton = useRef<HTMLButtonElement>(null);
  const removeHeadingId = React.useId();
  const removeDescriptionId = React.useId();
  const removalOpen = removingTask !== null;
  useEffect(() => {
    const dialog = removeDialog.current;
    if (removalOpen && dialog && !dialog.open) {
      dialog.showModal();
      keepTaskButton.current?.focus();
    }
    return () => dialog?.close();
  }, [removalOpen]);

  function closeRemoveTask() {
    if (deleteInFlight.current) return;
    removeDialog.current?.close();
    setRemovingTask(null);
    setRemoveError('');
    removeTrigger.current?.focus();
  }
  const editingTaskId = editingTask?.id;
  useEffect(() => {
    const dialog = editDialog.current;
    if (editingTaskId && dialog && !dialog.open) {
      dialog.showModal();
      editTitle.current?.focus();
    }
    return () => dialog?.close();
  }, [editingTaskId]);

  function closeEditTask() {
    if (editInFlight.current) return;
    editDialog.current?.close();
    setEditingTask(null);
    setEditError('');
    editTrigger.current?.focus();
  }
  const [completingTask, setCompletingTask] = useState<Task | null>(null);
  const [editingChain, setEditingChain] = useState<{
    id: string | null;
    name: string;
    description: string;
    isDefault: boolean;
    steps: BreedChainStep[];
  } | null>(null);
  const [chainErrors, setChainErrors] = useState<Record<number, string>>({});
  const [chainError, setChainError] = useState('');
  const [savingChain, setSavingChain] = useState(false);
  const chainInFlight = useRef(false);
  const chainFieldId = React.useId();
  const chainHeadingId = React.useId();
  const chainDialog = useRef<HTMLDialogElement>(null);
  const chainName = useRef<HTMLInputElement>(null);
  const chainTrigger = useRef<HTMLButtonElement>(null);
  const chainEditorOpen = editingChain !== null;

  useEffect(() => {
    if (!chainEditorOpen) return;
    const dialog = chainDialog.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      chainName.current?.focus();
    }
    return () => dialog?.close();
  }, [chainEditorOpen]);

  function openChain(trigger: HTMLButtonElement, draft: NonNullable<typeof editingChain>) {
    chainTrigger.current = trigger;
    setEditingChain(draft);
  }

  function closeChain() {
    if (chainInFlight.current) return;
    chainDialog.current?.close();
    setEditingChain(null);
    setChainErrors({});
    setChainError('');
    chainTrigger.current?.focus();
  }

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

  useTaskFocusRefresh(() => { void loadTasks(); });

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
    if (addInFlight.current) return;
    addInFlight.current = true;
    setAddingTask(true);
    setAddError('');
    setTaskNotice('');
    try {
      const result = await writeTask('/tasks', 'POST', newTask);
      setNewTask(value => ({ ...value, title: '', notes: '' }));
      setTaskNotice(result === 'queued' ? 'Task queued. Check the outbox for sync status.' : 'Task added.');
      void loadTasks();
    } catch (error) {
      setAddError('Could not add task: ' + saveFailure(error));
    } finally {
      addInFlight.current = false;
      setAddingTask(false);
    }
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

  async function confirmRemoveTask() {
    if (!removingTask || deleteInFlight.current) return;
    deleteInFlight.current = true;
    setDeletingTask(true);
    setRemoveError('');
    setTaskNotice('');
    try {
      // This permanent action needs a live acknowledgement, not delayed offline replay.
      await apiFetch('/tasks/' + removingTask.id, { method: 'DELETE', signal: new AbortController().signal });
      deleteInFlight.current = false;
      closeRemoveTask();
      setTaskNotice('Task removed.');
      void loadTasks();
    } catch (error) {
      setRemoveError('Could not confirm task removal. Check your connection or reload the list before trying again. ' + saveFailure(error));
    } finally {
      deleteInFlight.current = false;
      setDeletingTask(false);
    }
  }

  async function saveEditTask(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTask || editInFlight.current) return;
    editInFlight.current = true;
    setSavingTask(true);
    setEditError('');
    setTaskNotice('');
    try {
      const { title, dueDate, category, priority, recurrence, notes } = editingTask;
      const result = await writeTask('/tasks/' + editingTask.id, 'PUT', { title, dueDate, category, priority, recurrence, notes });
      editInFlight.current = false;
      closeEditTask();
      setTaskNotice(result === 'queued' ? 'Task update queued. Check the outbox for sync status.' : 'Task updated.');
      void loadTasks();
    } catch (error) {
      setEditError('Could not save task: ' + saveFailure(error));
    } finally {
      editInFlight.current = false;
      setSavingTask(false);
    }
  }

  async function saveChain(e: React.FormEvent) {
    e.preventDefault();
    if (!editingChain || chainInFlight.current) return;
    const errors: Record<number, string> = {};
    const byNameAndDay = new Map<string, number>();
    for (const [index, step] of editingChain.steps.entries()) {
      const title = step.title.trim();
      if (!title) {
        errors[index] = 'Enter a step title.';
        continue;
      }
      if (!Number.isSafeInteger(step.dayOffset) || step.dayOffset < 0) {
        errors[index] = 'Enter a whole day offset of zero or greater.';
        continue;
      }
      const key = JSON.stringify([step.dayOffset, title.toLowerCase()]);
      const first = byNameAndDay.get(key);
      if (first !== undefined) {
        errors[first] = 'This step title is repeated on the same day.';
        errors[index] = 'This step title is repeated on the same day.';
      } else {
        byNameAndDay.set(key, index);
      }
    }
    setChainErrors(errors);
    setChainError('');
    if (editingChain.steps.length === 0 || Object.keys(errors).length > 0) {
      setChainError(editingChain.steps.length === 0 ? 'Add at least one step.' : 'Correct the marked steps before saving.');
      return;
    }
    chainInFlight.current = true;
    setSavingChain(true);
    setTaskNotice('');
    try {
      const { id, name, description, isDefault, steps } = editingChain;
      const result = await writeTask(id ? '/breed-chains/' + id : '/breed-chains', id ? 'PUT' : 'POST', {
        name, description, isDefault, steps: steps.map(step => ({ ...step, title: step.title.trim() })),
      });
      chainInFlight.current = false;
      closeChain();
      setTaskNotice(result === 'queued' ? 'Breed chain queued. Check the outbox for sync status.' : 'Breed chain saved.');
      void loadChains();
    } catch (error) {
      setChainError('Could not save breed chain: ' + saveFailure(error));
    } finally {
      chainInFlight.current = false;
      setSavingChain(false);
    }
  }

  async function deleteChain(id: string) {
    if (!confirm('Delete this Breed Chain template?')) return;
    await apiFetch(`/breed-chains/${id}`, { method: 'DELETE' });
    void loadChains();
  }

  const today = localDateKey(undefined, settings?.timeZone ?? undefined);
  const pending = tasks.filter((t) => t.status === 'pending' && (!dashboardDue || t.dueDate <= today));
  const completed = tasks.filter((t) => t.status === 'completed');
  const completionDate = (task: Task) => task.completedAt && Number.isFinite(Date.parse(task.completedAt))
    ? localDateKey(new Date(task.completedAt), settings?.timeZone ?? undefined)
    : '';
  const historyCategories = [...new Set(completed.map(task => task.category).filter(Boolean))];
  if (historyCategory && !historyCategories.includes(historyCategory)) historyCategories.push(historyCategory);
  historyCategories.sort((a, b) => a.localeCompare(b));
  const search = historyQuery.trim().toLowerCase();
  const invalidHistoryRange = Boolean(historyFrom && historyTo && historyFrom > historyTo);
  const filteredHistory = invalidHistoryRange ? [] : completed.filter(task => {
    const date = completionDate(task);
    return (!historyCategory || task.category === historyCategory) &&
      (!historyFrom || (date && date >= historyFrom)) &&
      (!historyTo || (date && date <= historyTo)) &&
      (!search || [task.title, task.notes, task.rabbitName, task.litterCode]
        .some(value => value?.toLowerCase().includes(search)));
  }).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '') || a.title.localeCompare(b.title));
  const displayedTasks = tab === 'completed' ? filteredHistory : pending;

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

      <CalendarFeedSettings />

      {taskNotice && <p role="status" className="text-sm text-stone-700">{taskNotice}</p>}
      {/* Quick Add Task Bar */}
      <form onSubmit={handleAddTask} className="bg-white rounded-2xl border border-[#E5E2D8] p-4 grid sm:grid-cols-12 gap-2.5">
        <input
          required aria-label="New task title" disabled={addingTask} maxLength={200}
          value={newTask.title}
          onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
          placeholder="Add a barn task (e.g. Sanitize nest boxes, Trim nails Row B)..."
          className="min-w-0 sm:col-span-6 xl:col-span-4 px-3 py-2 rounded-xl border border-stone-300 text-sm"
        />
        <input
          type="date" required aria-label="New task due date" disabled={addingTask}
          value={newTask.dueDate}
          onChange={(e) => setNewTask({ ...newTask, dueDate: e.target.value })}
          className="min-w-0 sm:col-span-6 xl:col-span-2 px-3 py-2 rounded-xl border border-stone-300 text-sm"
        />
        <select
          aria-label="New task recurrence" disabled={addingTask}
          value={newTask.recurrence}
          onChange={(e) => setNewTask({ ...newTask, recurrence: e.target.value as any })}
          className="min-w-0 sm:col-span-4 xl:col-span-2 px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
        >
          <option value="none">One-time</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="biweekly">Biweekly</option>
          <option value="monthly">Monthly</option>
        </select>
        <select
          aria-label="New task priority" disabled={addingTask}
          value={newTask.priority}
          onChange={(e) => setNewTask({ ...newTask, priority: e.target.value as any })}
          className="min-w-0 sm:col-span-4 xl:col-span-2 px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
        >
          <option value="normal">Normal</option>
          <option value="high">High</option>
          <option value="low">Low</option>
        </select>
        <button
          type="submit" disabled={addingTask}
          className="min-w-0 sm:col-span-4 xl:col-span-2 inline-flex items-center justify-center gap-1 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> {addingTask ? 'Adding task…' : 'Add Task'}
        </button>
        <input aria-label="New task category" placeholder="Category" maxLength={40} disabled={addingTask}
          value={newTask.category} onChange={e => setNewTask({ ...newTask, category: e.target.value })}
          className="sm:col-span-4 px-3 py-2 rounded-xl border border-stone-300 text-sm" />
        <input aria-label="New task notes" placeholder="Notes (optional)" maxLength={2000} disabled={addingTask}
          value={newTask.notes} onChange={e => setNewTask({ ...newTask, notes: e.target.value })}
          className="sm:col-span-8 px-3 py-2 rounded-xl border border-stone-300 text-sm" />
        {addError && <p role="alert" className="sm:col-span-12 text-sm text-red-800">{addError}</p>}
      </form>

      {/* Tabs */}
      <div role="group" aria-label="Task views" className="flex flex-wrap gap-1.5">
        <button
          type="button"
          aria-pressed={tab === 'pending'}
          onClick={() => setTab('pending')}
          className={`min-w-0 max-w-full [overflow-wrap:anywhere] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'pending' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Pending{taskLoad === 'loaded' || tasks.length ? ` (${pending.length})` : ''}
        </button>
        <button
          type="button"
          aria-pressed={tab === 'completed'}
          onClick={() => setTab('completed')}
          className={`min-w-0 max-w-full [overflow-wrap:anywhere] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'completed' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Completed{taskLoad === 'loaded' || tasks.length ? ` (${completed.length})` : ''}
        </button>
        <button
          type="button"
          aria-pressed={tab === 'chains'}
          onClick={() => setTab('chains')}
          className={`min-w-0 max-w-full [overflow-wrap:anywhere] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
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

      {tab === 'pending' && dashboardDue && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
        <span>Dashboard filter: pending tasks due today or earlier.</span>
        <button type="button" onClick={clearDashboardDue} className="workspace-button">Clear dashboard task filter</button>
      </div>}

      {tab === 'completed' && (
        <fieldset className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 rounded-2xl border border-stone-200 bg-white p-4">
          <legend className="px-1 text-sm font-semibold">Filter completed tasks</legend>
          <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">Search completed tasks
            <input type="search" value={historyQuery} onChange={e => setHistoryQuery(e.target.value)} placeholder="Title, notes, or linked record"
              className="w-full px-2 py-2 rounded-lg border border-stone-300 text-sm" />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">Completed task category
            <select value={historyCategory} onChange={e => setHistoryCategory(e.target.value)}
              className="w-full px-2 py-2 rounded-lg border border-stone-300 text-sm">
              <option value="">All categories</option>
              {historyCategories.map(category => <option key={category} value={category}>{category}</option>)}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">Completed from
            <input type="date" value={historyFrom} onChange={e => setHistoryFrom(e.target.value)}
              className="w-full px-2 py-2 rounded-lg border border-stone-300 text-sm" />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">Completed through
            <input type="date" value={historyTo} onChange={e => setHistoryTo(e.target.value)}
              className="w-full px-2 py-2 rounded-lg border border-stone-300 text-sm" />
          </label>
          <button type="button" onClick={() => {
            setHistoryQuery(''); setHistoryCategory(''); setHistoryFrom(''); setHistoryTo('');
          }} className="justify-self-start px-3 py-1.5 border rounded-lg text-sm">Reset completed filters</button>
          {invalidHistoryRange && <p role="alert" className="sm:col-span-2 text-sm text-red-800">The end of the completion date range is before the start.</p>}
        </fieldset>
      )}

      {/* Tasks List */}
      {(tab === 'pending' || tab === 'completed') && (
        <div className="bg-white rounded-2xl border border-[#E5E2D8] divide-y divide-stone-100">
          {displayedTasks.length === 0 ? (
            taskLoad === 'loaded' && (tab !== 'completed' || !invalidHistoryRange) && <p role="status" className="p-10 text-center text-stone-500 text-sm">
              {tab === 'completed'
                ? completed.length ? 'No completed tasks match these filters.' : 'No completed tasks yet.'
                : 'No tasks in this list.'}
            </p>
          ) : (
            displayedTasks.map((t) => {
              const isOverdue = t.status === 'pending' && t.dueDate < today;
              const isToday = t.dueDate === today;
              return (
                <div key={t.id} className="p-4 flex items-center gap-3">
                  <button type="button" aria-label={(t.status === 'completed' ? 'Reopen ' : 'Complete ') + t.title}
                    onClick={() => void toggleTask(t)} className="text-stone-400 hover:text-emerald-600 cursor-pointer">
                    {t.status === 'completed' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={`text-sm font-medium [overflow-wrap:anywhere] ${t.status === 'completed' ? 'line-through text-stone-400' : 'text-[#1C241E]'}`}>
                      {t.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 mt-0.5">
                      <span className="min-w-0 capitalize [overflow-wrap:anywhere]">{t.category}</span>
                      {t.recurrence !== 'none' && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium">
                          <Repeat className="w-3 h-3" /> {t.recurrence}
                        </span>
                      )}
                      {tab === 'completed' && completionDate(t) && <span>Completed {completionDate(t)}</span>}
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
                  <button onClick={e => { editTrigger.current = e.currentTarget; setEditError(''); setEditingTask({ ...t }); }} className="text-stone-400 hover:text-[#1B4332] cursor-pointer" title="Edit task">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={event => {
                    removeTrigger.current = event.currentTarget;
                    setRemovingTask(t);
                  }} className="text-stone-500 hover:text-red-600 cursor-pointer" aria-label={'Remove task ' + t.title}>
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
              onClick={(event) =>
                openChain(event.currentTarget, {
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
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            {chains.map((chain) => (
              <div key={chain.id} className="min-w-0 bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 basis-36 [overflow-wrap:anywhere]">
                    <h3 className="font-bold text-base text-[#1C241E]">{chain.name}</h3>
                    <p className="text-xs text-stone-500">{chain.description}</p>
                  </div>
                  <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
                    {chain.isDefault && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#D8F3DC] text-[#1B4332]">
                        Default
                      </span>
                    )}
                    <button
                      onClick={(event) =>
                        openChain(event.currentTarget, {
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
                    <div key={idx} className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1 text-xs p-2 rounded-lg bg-stone-50">
                      <span className="max-w-full shrink-0 font-mono font-bold text-[#1B4332] [overflow-wrap:anywhere]">Day +{s.dayOffset}</span>
                      <span className="min-w-0 flex-1 basis-24 font-medium text-stone-800 [overflow-wrap:anywhere]">{s.title}</span>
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
        <dialog ref={editDialog} aria-labelledby={editHeadingId}
          onCancel={event => { event.preventDefault(); closeEditTask(); }}
          className="m-auto bg-white rounded-2xl w-[calc(100%-1.5rem)] max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-5 shadow-xl space-y-3 backdrop:bg-black/50">
            <div className="flex items-center justify-between">
              <h3 id={editHeadingId} className="font-bold text-base">Edit Task</h3>
              <button type="button" aria-label="Close edit task" disabled={savingTask} onClick={closeEditTask} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveEditTask} className="space-y-3">
              <fieldset disabled={savingTask} className="space-y-3">
                <input required ref={editTitle} aria-label="Task title" maxLength={200} value={editingTask.title} onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input type="date" required aria-label="Task due date" value={editingTask.dueDate} onChange={(e) => setEditingTask({ ...editingTask, dueDate: e.target.value })} className="px-2.5 py-2 rounded-xl border border-stone-300 text-xs" />
                  <select aria-label="Task priority" value={editingTask.priority} onChange={(e) => setEditingTask({ ...editingTask, priority: e.target.value as any })} className="px-2.5 py-2 rounded-xl border border-stone-300 text-xs bg-white">
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                  </select>
                  <select aria-label="Task recurrence" value={editingTask.recurrence} onChange={(e) => setEditingTask({ ...editingTask, recurrence: e.target.value as any })} className="px-2.5 py-2 rounded-xl border border-stone-300 text-xs bg-white">
                    <option value="none">One-time</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="biweekly">Biweekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
                <input aria-label="Task category" placeholder="Category" maxLength={40} value={editingTask.category}
                  onChange={e => setEditingTask({ ...editingTask, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
                <textarea rows={2} aria-label="Task notes" maxLength={2000} placeholder="Notes" value={editingTask.notes} onChange={(e) => setEditingTask({ ...editingTask, notes: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
                {editError && <p role="alert" className="text-sm text-red-800">{editError}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={closeEditTask} className="px-3 py-1.5 rounded-xl border border-stone-300 text-xs cursor-pointer">Cancel</button>
                  <button type="submit" className="px-4 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">{savingTask ? 'Saving task…' : 'Save Task'}</button>
                </div>
              </fieldset>
            </form>
        </dialog>
      )}

      {/* Edit / Create Breed Chain Modal */}
      {editingChain && (
        <dialog ref={chainDialog} aria-labelledby={chainHeadingId}
          onCancel={event => { event.preventDefault(); closeChain(); }}
          className="m-auto w-[calc(100%-1rem)] max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-4 sm:p-6 shadow-xl space-y-3 backdrop:bg-black/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id={chainHeadingId} className="min-w-0 font-bold text-base">{editingChain.id ? 'Edit Breed Chain' : 'New Breed Chain'}</h3>
            <button type="button" aria-label="Close breed chain" disabled={savingChain} onClick={closeChain} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer"><X className="w-5 h-5" /></button>
          </div>
          <form onSubmit={saveChain} className="space-y-3">
            <fieldset disabled={savingChain} className="min-w-0 space-y-3">
              <input ref={chainName} required aria-label="Template name" placeholder="Template Name *" value={editingChain.name} onChange={(e) => setEditingChain({ ...editingChain, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              <input placeholder="Description" value={editingChain.description} onChange={(e) => setEditingChain({ ...editingChain, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
              <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
                <input type="checkbox" checked={editingChain.isDefault} onChange={(e) => setEditingChain({ ...editingChain, isDefault: e.target.checked })} className="accent-[#1B4332]" />
                Use as Default Breed Chain
              </label>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-stone-600">
                  <span>Scheduled Steps (days after breeding)</span>
                  <button type="button" onClick={() => setEditingChain({ ...editingChain, steps: [...editingChain.steps, { dayOffset: 35, title: '', category: 'litter', notes: '' }] })} className="text-[#1B4332] hover:underline cursor-pointer">+ Add Step</button>
                </div>
                {editingChain.steps.map((st, idx) => {
                  const label = 'Step ' + (idx + 1);
                  const errorId = chainFieldId + '-' + idx;
                  const updateStep = (patch: Partial<BreedChainStep>) => {
                    setEditingChain({ ...editingChain, steps: editingChain.steps.map((step, i) => i === idx ? { ...step, ...patch } : step) });
                    if (Object.keys(chainErrors).length > 0) setChainErrors({});
                  };
                  return (
                    <div key={idx} className="rounded-lg border border-stone-200 p-2">
                      <p className="text-xs font-semibold text-stone-600 mb-1">{label}</p>
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="flex min-w-0 max-w-full flex-col text-xs">Day offset
                          <input type="number" min="0" aria-label={label + ' day offset'} aria-describedby={chainErrors[idx] ? errorId : undefined}
                            value={st.dayOffset} onChange={e => updateStep({ dayOffset: Number(e.target.value) })}
                            className="w-20 max-w-full px-2 py-1.5 rounded-lg border border-stone-300 text-xs" />
                        </label>
                        <label className="flex flex-1 min-w-0 basis-28 flex-col text-xs">Title
                          <input aria-label={label + ' title'} aria-invalid={Boolean(chainErrors[idx])} aria-describedby={chainErrors[idx] ? errorId : undefined}
                            placeholder="Step title" value={st.title} onChange={e => updateStep({ title: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg border border-stone-300 text-xs" />
                        </label>
                        <label className="flex min-w-0 max-w-full flex-col text-xs">Category
                          <input aria-label={label + ' category'} maxLength={40} value={st.category}
                            onChange={e => updateStep({ category: e.target.value })}
                            className="w-28 max-w-full px-2 py-1.5 rounded-lg border border-stone-300 text-xs" />
                        </label>
                        <button type="button" aria-label={'Remove ' + label.toLowerCase()} onClick={() => {
                          setEditingChain({ ...editingChain, steps: editingChain.steps.filter((_, i) => i !== idx) });
                          setChainErrors({});
                        }} className="p-1.5 text-stone-500 hover:text-red-600 cursor-pointer"><X className="w-4 h-4" aria-hidden="true" /></button>
                      </div>
                      {chainErrors[idx] && <p id={errorId} className="mt-1 text-xs text-red-800">{chainErrors[idx]}</p>}
                    </div>
                  );
                })}
              </div>
              {chainError && <p role="alert" className="text-sm text-red-800">{chainError}</p>}
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button type="button" onClick={closeChain} className="px-4 py-2 rounded-xl border border-stone-300 text-xs cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">{savingChain ? 'Saving chain…' : 'Save Chain'}</button>
              </div>
            </fieldset>
          </form>
        </dialog>
      )}

      {removingTask && (
        <dialog ref={removeDialog} aria-labelledby={removeHeadingId} aria-describedby={removeDescriptionId}
          onCancel={event => { event.preventDefault(); closeRemoveTask(); }}
          className="m-auto bg-white rounded-2xl w-[calc(100%-1.5rem)] max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-5 shadow-xl space-y-3 backdrop:bg-black/50">
          <h3 id={removeHeadingId} className="font-bold text-base break-words">Remove {removingTask.title}?</h3>
          <p id={removeDescriptionId} className="text-sm text-stone-700">
            This permanently removes this task, due {removingTask.dueDate}, from your task list and calendar. It cannot be undone.
          </p>
          {removingTask.litterId && <p className="text-sm text-stone-700">
            {removingTask.litterCode ? 'Linked litter: ' + removingTask.litterCode + '. ' : 'This task is linked to a litter. '}
            The litter, Breed Chain template and other generated tasks are kept.
          </p>}
          {removingTask.rabbitId && <p className="text-sm text-stone-700">
            The linked animal{removingTask.rabbitName ? ' (' + removingTask.rabbitName + ')' : ''} is kept.
          </p>}
          {removingTask.recurrence !== 'none' && <p className="text-sm text-stone-700">Other occurrences already created are kept.</p>}
          {removeError && <p role="alert" className="text-sm text-red-800">{removeError}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button ref={keepTaskButton} type="button" disabled={deletingTask} onClick={closeRemoveTask}
              className="px-3 py-2 rounded-xl border border-stone-300 text-sm">Keep task</button>
            <button type="button" disabled={deletingTask} onClick={() => void confirmRemoveTask()}
              className="px-3 py-2 rounded-xl bg-red-700 text-white text-sm">{deletingTask ? 'Removing…' : 'Remove permanently'}</button>
          </div>
        </dialog>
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

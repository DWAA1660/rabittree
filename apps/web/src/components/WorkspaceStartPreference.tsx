import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { RabbitrySettings, WorkspaceStartView } from '@rabbittree/shared';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { startViewOptions, workspaceStartPath } from '../lib/workspaceStart';

export function WorkspaceStartPreference() {
  const { settings, setSettings } = useAuth();
  const { hash } = useLocation();
  const section = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<WorkspaceStartView>();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  useEffect(() => {
    if (hash === '#workspace-start-view') section.current?.scrollIntoView();
  }, [hash, Boolean(settings)]);
  if (!settings) return null;
  const current = settings.workspaceStartView ?? 'barn';
  const selected = draft ?? current;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setFeedback(undefined);
    setSaving(true);
    try {
      const updated = await apiFetch<RabbitrySettings & { offlineQueued?: boolean }>('/settings/start-view', {
        method: 'PUT',
        body: JSON.stringify({ workspaceStartView: selected }),
      });
      if (updated.offlineQueued) {
        setFeedback({ error: false, text: 'This change is queued and has not been saved to your account yet.' });
        return;
      }
      setSettings(updated);
      setDraft(undefined);
      setFeedback({ error: false, text: 'Start page saved to your account.' });
    } catch (error) {
      setFeedback({ error: true, text: error instanceof Error ? error.message : 'Could not save your start page.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form ref={section} onSubmit={save} id="workspace-start-view" className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3 scroll-mt-20">
      <h2 className="font-bold text-base text-[#1C241E]">Start page</h2>
      <p className="text-sm text-stone-600">Choose where ordinary sign-ins begin on your devices. Direct links still take you to the page you opened.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-semibold text-stone-700">
          Open after signing in
          <select value={selected} onChange={(event) => {
            setDraft(event.currentTarget.value as WorkspaceStartView);
            setFeedback(undefined);
          }} className="block rounded-xl border border-stone-300 bg-white p-2 text-sm">
            {startViewOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button type="submit" className="workspace-button workspace-button-primary" disabled={saving || current === selected}>
          {saving ? 'Saving…' : 'Save start page'}
        </button>
        <Link to={workspaceStartPath(selected)} className="workspace-button">Open this page</Link>
      </div>
      {feedback && <p role={feedback.error ? 'alert' : 'status'} className="text-sm text-stone-700">{feedback.text}</p>}
    </form>
  );
}

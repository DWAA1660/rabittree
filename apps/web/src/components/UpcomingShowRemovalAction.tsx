import { useEffect, useId, useRef, useState } from 'react';
import { CircleX } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { followDialogViewport } from '../lib/dialogViewport';

type RemovalPreview = {
  title: string;
  publiclyListed: boolean;
  cancelled: boolean;
  rsvpCount: number;
  entryCount: number;
  canDelete: boolean;
};

export function UpcomingShowRemovalAction({ showId, title, onRemoved }: {
  showId: string;
  title: string;
  onRemoved: (cancelled: boolean) => void;
}) {
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const sequence = useRef(0);
  const pending = useRef(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<RemovalPreview | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    if (!element.open) element.showModal();
    const detach = followDialogViewport(element);
    return () => { detach(); element.close(); };
  }, [open]);

  function close() {
    if (pending.current) return;
    sequence.current++;
    dialog.current?.close();
    setOpen(false);
    trigger.current?.focus();
  }

  async function review() {
    const request = ++sequence.current;
    setOpen(true);
    setPreview(null);
    setError('');
    setLoading(true);
    try {
      const next = await apiFetch<RemovalPreview>(`/shows/upcoming/${showId}/removal-preview`, { cache: 'no-store', offlineCache: false });
      if (sequence.current === request) setPreview(next);
    } catch {
      if (sequence.current === request) setError('Could not review this show. Try again.');
    } finally {
      if (sequence.current === request) setLoading(false);
    }
  }

  async function remove(cancelled: boolean) {
    if (!preview || pending.current || !(cancelled ? !preview.cancelled : preview.canDelete)) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      const base = `/shows/upcoming/${showId}`;
      if (cancelled) await apiFetch(`${base}/cancel`, { method: 'POST' });
      else await apiFetch(base, { method: 'DELETE' });
      pending.current = false;
      close();
      onRemoved(cancelled);
    } catch (problem) {
      if (!cancelled) setPreview(null);
      setError(problem instanceof Error ? problem.message : 'Could not update the show. Try again.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <button ref={trigger} type="button" className="workspace-icon-button"
        aria-label={`Review cancellation of ${title}`} onClick={() => void review()}>
        <CircleX size={16} aria-hidden="true" />
      </button>
      {open && (
        <dialog ref={dialog} aria-labelledby={headingId} className="transport-dialog"
          onCancel={(event) => { event.preventDefault(); close(); }}>
          <div className="transport-dialog-inner">
            <div className="transport-dialog-heading"><h2 id={headingId}>Review show cancellation</h2></div>
            <div className="transport-form">
              {loading && <p role="status">Checking show history…</p>}
              {error && <p role="alert" className="transport-error">{error}</p>}
              {preview && (
                <>
                  <p className="font-semibold">{preview.title}</p>
                  <p>{preview.rsvpCount} existing RSVPs and {preview.entryCount} entry records will be kept. New RSVPs will be closed.</p>
                  <p>{preview.publiclyListed
                    ? 'The same public link will show that the event is cancelled.'
                    : 'This show is not public and will remain private.'}</p>
                  <p>This does not send notifications or remove existing calendar reminders.</p>
                  {preview.cancelled && <p>This show is already cancelled and remains in history.</p>}
                  {preview.canDelete && <p>You may permanently delete this private show because it has no participant records.</p>}
                </>
              )}
              <div className="transport-form-actions">
                <button type="button" autoFocus disabled={saving} onClick={close} className="workspace-button">Keep show</button>
                {!loading && !preview && <button type="button" className="workspace-button" onClick={() => void review()}>Refresh preview</button>}
                {preview && !preview.cancelled && <button type="button" disabled={saving} onClick={() => void remove(true)} className="workspace-button workspace-button-primary">{saving ? 'Working…' : 'Record cancellation'}</button>}
                {preview?.canDelete && <button type="button" disabled={saving} onClick={() => void remove(false)} className="workspace-button">Permanently delete</button>}
              </div>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

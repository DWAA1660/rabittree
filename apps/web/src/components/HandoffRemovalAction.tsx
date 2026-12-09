import { useEffect, useId, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { PickupHandoff } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { followDialogViewport } from '../lib/dialogViewport';

type Preview = {
  handoff: PickupHandoff;
  reservation: { id: string; status: string; routeTitle: string; stopCity: string } | null;
  canCancel: boolean;
  canDelete: boolean;
  version: string;
};

export function HandoffRemovalAction({ pickupId, onRemoved }: {
  pickupId: string;
  onRemoved: (cancelled: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const sequence = useRef(0);
  const title = useId();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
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

  async function loadPreview() {
    if (pending.current) return;
    const request = ++sequence.current;
    setOpen(true);
    setPreview(null);
    setError('');
    setLoading(true);
    try {
      const next = await apiFetch<Preview>(`/deliveries/pickups/${pickupId}/removal-preview`, { cache: 'no-store', offlineCache: false });
      if (request === sequence.current) setPreview(next);
    } catch {
      if (request === sequence.current) setError('Could not load the removal preview. Try again.');
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }

  async function remove(cancelled: boolean) {
    if (!preview || pending.current || !(cancelled ? preview.canCancel : preview.canDelete)) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      const base = `/deliveries/pickups/${pickupId}`;
      if (cancelled) {
        await apiFetch(`${base}/cancel`, { method: 'POST', body: JSON.stringify({ version: preview.version }) });
      } else {
        await apiFetch(`${base}?preview=${encodeURIComponent(preview.version)}`, { method: 'DELETE' });
      }
      pending.current = false;
      close();
      onRemoved(cancelled);
    } catch (problem) {
      setPreview(null);
      setError(problem instanceof Error ? problem.message : 'Could not update the handoff. Refresh the preview to try again.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <button ref={trigger} type="button" aria-label="Review handoff removal" className="workspace-icon-button" onClick={() => void loadPreview()}>
        <Trash2 className="w-4 h-4" aria-hidden="true" />
      </button>
      {open && (
        <dialog ref={dialog} className="transport-dialog" aria-labelledby={title}
          onCancel={(event) => { event.preventDefault(); close(); }}>
          <div className="transport-dialog-inner">
            <div className="transport-dialog-heading"><h2 id={title}>Review handoff removal</h2></div>
            <div className="transport-form">
              {loading && <p role="status">Checking handoff details…</p>}
              {error && <p role="alert" className="transport-error">{error}</p>}
              {preview && (
                <>
                  <dl className="space-y-1 text-sm">
                    <div><dt className="inline font-semibold">Animal: </dt><dd className="inline">{preview.handoff.rabbitName ?? 'No animal linked'}{preview.handoff.rabbitTattoo ? ` (#${preview.handoff.rabbitTattoo})` : ''}</dd></div>
                    <div><dt className="inline font-semibold">Scheduled date: </dt><dd className="inline">{preview.handoff.scheduledDate}</dd></div>
                    <div><dt className="inline font-semibold">Contact: </dt><dd className="inline">{preview.handoff.contactName || 'No contact linked'}</dd></div>
                    <div><dt className="inline font-semibold">Linked reservation: </dt><dd className="inline">{preview.reservation
                      ? `${preview.reservation.routeTitle} · ${preview.reservation.stopCity || 'Stop not specified'} · ${preview.reservation.status}`
                      : 'No reservation recorded'}</dd></div>
                    {preview.handoff.routeTitle && <div><dt className="inline font-semibold">Assigned route: </dt><dd className="inline">{preview.handoff.routeTitle}</dd></div>}
                  </dl>
                  {preview.canCancel ? <p>Recording a cancellation keeps the handoff in History and clears any pending calendar reminder. It does not cancel a route reservation, send messages, or issue a refund.</p>
                    : <p>This handoff is finished and remains in History.</p>}
                  {preview.canDelete && <p>Permanent deletion removes the handoff and its pending reminder. It does not delete the animal.</p>}
                </>
              )}
              <div className="transport-form-actions">
                <button type="button" autoFocus disabled={saving} onClick={close} className="workspace-button">Keep handoff</button>
                {!loading && !preview && <button type="button" onClick={() => void loadPreview()} className="workspace-button">Refresh preview</button>}
                {preview?.canCancel && <button type="button" disabled={saving} onClick={() => void remove(true)} className="workspace-button workspace-button-primary">{saving ? 'Working…' : 'Record cancellation'}</button>}
                {preview?.canDelete && <button type="button" disabled={saving} onClick={() => void remove(false)} className="workspace-button">Permanently delete</button>}
              </div>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

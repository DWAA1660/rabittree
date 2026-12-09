import { useEffect, useId, useRef, useState } from 'react';
import { apiFetch } from '../lib/api';
import { followDialogViewport } from '../lib/dialogViewport';

type ListingAction = 'sold' | 'unlist';
type ListingVersion = { version: string; status: string; discoverable: boolean };
export type ListingActionResult = { status: string; discoverable: boolean; undo?: string };

export function MarketplaceListingActions({ id, label, onChanged }: {
  id: string;
  label: string;
  onChanged: (result: ListingActionResult) => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const request = useRef(0);
  const busy = useRef(false);
  const [action, setAction] = useState<ListingAction | null>(null);
  const [version, setVersion] = useState<ListingVersion | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current;
    if (!action || !element) return;
    if (!element.open) element.showModal();
    const detach = followDialogViewport(element);
    return () => { detach(); element.close(); };
  }, [action]);

  function close() {
    if (busy.current) return;
    request.current++;
    dialog.current?.close();
    setAction(null);
    trigger.current?.focus();
  }

  async function review(next: ListingAction) {
    if (busy.current) return;
    const token = ++request.current;
    setAction(next);
    setVersion(null);
    setError('');
    setLoading(true);
    try {
      const snapshot = await apiFetch<ListingVersion>(`/rabbits/${id}/listing-status`, { cache: 'no-store', offlineCache: false });
      if (request.current === token) setVersion(snapshot);
    } catch {
      if (request.current === token) setError('Could not check the current listing. Try again.');
    } finally {
      if (request.current === token) setLoading(false);
    }
  }

  async function confirm() {
    if (!version?.discoverable || !action || busy.current) return;
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await apiFetch<ListingActionResult>(`/rabbits/${id}/listing-status`, {
        method: 'POST', body: JSON.stringify({ action, version: version.version }),
      });
      if (!result.undo || result.discoverable) throw new Error('The updated listing was not confirmed.');
      busy.current = false;
      close();
      onChanged(result);
    } catch (problem) {
      setVersion(null);
      setError(problem instanceof Error ? problem.message : 'Could not update the listing.');
    } finally {
      setSaving(false);
      busy.current = false;
    }
  }

  return (
    <>
      <button type="button" className="workspace-button" aria-label={`Mark sold: ${label}`}
        onClick={(event) => { trigger.current = event.currentTarget; void review('sold'); }}>Mark sold</button>
      <button type="button" className="workspace-button" aria-label={`Unlist: ${label}`}
        onClick={(event) => { trigger.current = event.currentTarget; void review('unlist'); }}>Unlist</button>
      {action && (
        <dialog ref={dialog} className="transport-dialog" aria-labelledby={title}
          onCancel={(event) => { event.preventDefault(); close(); }}>
          <div className="transport-dialog-inner">
            <div className="transport-dialog-heading"><h2 id={title}>{action === 'sold' ? 'Mark listing sold' : 'Unlist animal'}</h2></div>
            <div className="transport-form">
              <p className="font-semibold">{label}</p>
              {loading && <p role="status">Checking the current listing…</p>}
              {error && <p role="alert" className="transport-error">{error}</p>}
              {version && (
                <p>{version.discoverable
                  ? action === 'sold'
                    ? 'This animal will be marked Sold in your herd and removed from the public Marketplace. This does not record a payment.'
                    : `This removes the public Marketplace listing without marking the animal sold. Its herd status will be ${version.status === 'for_sale' ? 'active' : version.status}.`
                  : 'This animal is no longer on Marketplace.'}</p>
              )}
              <div className="transport-form-actions">
                <button type="button" autoFocus disabled={saving} className="workspace-button" onClick={close}>Keep listing</button>
                {!loading && !version && <button type="button" className="workspace-button" onClick={() => void review(action)}>Review latest state</button>}
                {version?.discoverable && <button type="button" disabled={saving} className="workspace-button workspace-button-primary"
                  onClick={() => void confirm()}>{saving ? 'Working…' : action === 'sold' ? 'Confirm sold' : 'Confirm unlist'}</button>}
              </div>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

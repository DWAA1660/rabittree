import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

type DecisionEvent = {
  id: string | number;
  kind: string;
  status: string;
  stage?: string | null;
  pickupCity?: string | null;
  dropoffCity?: string | null;
  proposedDropoffCity?: string | null;
  reason?: string | null;
  deniedBy?: string | null;
  occurredAt: string;
};

const TITLE: Record<string, string> = {
  requested: 'Requested',
  approved: 'Approved',
  denied: 'Denied',
  revised: 'Revised',
  seller_approved: 'Seller approved',
  cancelled: 'Cancelled',
  updated: 'Decision updated',
  legacy_snapshot: 'Existing request — earlier decisions were not recorded',
};

const STATUS: Record<string, string> = { pending: 'Pending', approved: 'Approved', declined: 'Denied', cancelled: 'Cancelled' };
const ROLE: Record<string, string> = { buyer: 'Buyer', seller: 'Seller', driver: 'Transporter' };

export function ReservationDecisionTimeline({ reservationId, revision }: { reservationId: string; revision: string }) {
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ status: string; events: DecisionEvent[] } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setResult(null);
    setError(false);
    void apiFetch<{ status: string; events: DecisionEvent[] }>(
      `/deliveries/reservations/${reservationId}/timeline`, { cache: 'no-store', offlineCache: false },
    ).then((data) => { if (current) setResult(data); }, () => { if (current) setError(true); });
    return () => { current = false; };
  }, [open, reservationId, revision, attempt]);

  return (
    <details className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700"
      onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold underline">Decision history</summary>
      {open && error && <div className="mt-2">
        <p role="alert">Could not load reservation decision history.</p>
        <button type="button" className="workspace-button mt-1" onClick={() => setAttempt((n) => n + 1)}>Retry history</button>
      </div>}
      {open && !result && !error && <p role="status" className="mt-2">Loading decision history…</p>}
      {open && result && (
        <div className="mt-2 space-y-2">
          <p className="font-semibold">Current status: {STATUS[result.status] || result.status}</p>
          <ol className="space-y-2">
            {result.events.map((event) => {
              const at = new Date(event.occurredAt);
              return (
                <li key={event.id} className="break-words border-l-2 border-stone-200 pl-2">
                  <strong>{TITLE[event.kind] || 'Decision updated'}</strong>{' · '}
                  <time dateTime={event.occurredAt}>{Number.isFinite(at.getTime()) ?
                    at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : event.occurredAt}</time>
                  <p>Status: {STATUS[event.status] || event.status}</p>
                  {event.pickupCity && <p>Pickup: {event.pickupCity}</p>}
                  {event.proposedDropoffCity ? <p>Proposed drop-off: {event.proposedDropoffCity}</p> :
                    event.dropoffCity && <p>Drop-off: {event.dropoffCity}</p>}
                  {event.reason && <p>{event.deniedBy ? ROLE[event.deniedBy] || 'Participant' : 'Decision'} reason: {event.reason}</p>}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </details>
  );
}

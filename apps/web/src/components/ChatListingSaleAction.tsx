import { useId, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

export function ChatListingSaleAction({ listingName, onConfirm }: { listingName: string; onConfirm: () => Promise<void> }) {
  const id = useId();
  const [showReview, setShowReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);

  async function confirmSale() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      await onConfirm();
      setShowReview(false);
    } catch {
      setError('Could not confirm the listing was marked sold. Check the listing or try again.');
    } finally {
      setSaving(false);
      inFlight.current = false;
    }
  }

  return (
    <div className="relative">
      <button ref={trigger} type="button" aria-expanded={showReview} aria-controls={showReview ? id : undefined}
        className="workspace-button" onClick={() => { setShowReview(true); setError(''); }}>
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Mark Sold
      </button>
      {showReview && (
        <div id={id} role="group" aria-label={`Confirm sale of ${listingName}`}
          className="mt-2 max-w-80 space-y-2 rounded-xl border border-stone-200 bg-white p-3 text-xs text-stone-800"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || inFlight.current) return;
            event.preventDefault();
            setShowReview(false);
            trigger.current?.focus();
          }}>
          <p><strong>{listingName}</strong> will change to <strong>Sold</strong> and stop appearing in Marketplace. This conversation will remain in your inbox.</p>
          {error && <p role="alert" className="text-red-800">{error}</p>}
          {saving && <p role="status">Marking listing sold…</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus disabled={saving} className="workspace-button" onClick={() => {
              setShowReview(false);
              trigger.current?.focus();
            }}>Cancel</button>
            <button type="button" disabled={saving} className="workspace-button" onClick={() => void confirmSale()}>Confirm sold</button>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import { copyTransferLink, shareTransferLink } from '../lib/transferReview';

export function TransferLinkActions({ url }: { url: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [busy, setBusy] = useState(false);
  const canShare = typeof navigator.share === 'function';

  async function copy() {
    setBusy(true);
    try {
      setStatus(await copyTransferLink(url, navigator));
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    setBusy(true);
    setStatus('idle');
    try {
      if (await shareTransferLink(url, navigator) === 'manual') setStatus('manual');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <input
        aria-label="Private transfer link"
        readOnly
        spellCheck={false}
        autoComplete="off"
        value={url}
        onFocus={(event) => event.currentTarget.select()}
        className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base text-stone-700 sm:text-sm"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={copy}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] px-3 text-xs font-bold text-white disabled:opacity-50"
        >
          {status === 'copied' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy link
        </button>
        {canShare && (
          <button
            type="button"
            disabled={busy}
            onClick={share}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-[#1B4332] disabled:opacity-50"
          >
            <Share2 className="size-3.5" /> Share…
          </button>
        )}
      </div>
      <p role="status" className="text-xs text-stone-700">
        {status === 'copied' ? 'Link copied.' : status === 'manual' ? 'Select and copy the private link above manually.' : ''}
      </p>
    </div>
  );
}

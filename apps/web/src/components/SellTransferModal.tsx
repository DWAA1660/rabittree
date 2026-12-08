import { publicUrl } from '../lib/publicUrl';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, Check, ExternalLink, Search, X } from 'lucide-react';
import { formatCurrency, type BreederDirectoryItem, type PedigreeNode, type PedigreeTransfer, type Rabbit, type RabbitPhoto } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { countTransferAncestors, transferSaleActions, type PreviewCount } from '../lib/transferReview';
import { TransferLinkActions } from './TransferLinkActions';

function previewCount(value: PreviewCount, singular: string, plural: string): string {
  if (value.state === 'ready') return `${value.count} ${value.count === 1 ? singular : plural}`;
  return value.state === 'loading' ? 'Checking…' : 'Count unavailable.';
}

interface SellTransferModalProps {
  rabbit: Rabbit;
  pedigreeOnly?: boolean;
  defaultBuyerName?: string;
  defaultBuyerEmail?: string;
  defaultSalePriceCents?: number | null;
  onClose: () => void;
  onCreated?: (transfer: PedigreeTransfer) => void;
}

export function SellTransferModal({
  rabbit,
  pedigreeOnly = false,
  defaultBuyerName = '',
  defaultBuyerEmail = '',
  defaultSalePriceCents,
  onClose,
  onCreated,
}: SellTransferModalProps) {
  const [mode, setMode] = useState<'link' | 'breeder'>('breeder');
  const [directory, setDirectory] = useState<BreederDirectoryItem[]>([]);
  const [breederSearch, setBreederSearch] = useState('');
  const [selectedBreederId, setSelectedBreederId] = useState('');

  const [buyerName, setBuyerName] = useState(defaultBuyerName);
  const [buyerEmail, setBuyerEmail] = useState(defaultBuyerEmail);
  const [salePriceDollars, setSalePriceDollars] = useState(() => {
    const cents = defaultSalePriceCents !== undefined ? defaultSalePriceCents : rabbit.priceCents;
    return cents ? String(cents / 100) : '';
  });
  const [markSold, setMarkSold] = useState(true);
  const [recordSaleTransaction, setRecordSaleTransaction] = useState(true);
  const [includePhotoLog, setIncludePhotoLog] = useState(true);
  const [photoPreview, setPhotoPreview] = useState<PreviewCount>({ state: 'loading' });
  const [ancestorPreview, setAncestorPreview] = useState<PreviewCount>({ state: 'loading' });
  const [reviewing, setReviewing] = useState(false);
  const reviewSection = useRef<HTMLElement>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<PedigreeTransfer | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch<BreederDirectoryItem[]>('/community/directory', { signal })
      .then((list) => { if (!signal.aborted) setDirectory(list.filter((b) => !b.isMe)); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const options = { signal, cache: 'no-store' } as const;
    setAncestorPreview({ state: 'loading' });
    setPhotoPreview({ state: 'loading' });
    apiFetch<{ tree: PedigreeNode | null }>(`/rabbits/${rabbit.id}/pedigree?generations=8`, options)
      .then(({ tree }) => {
        if (signal.aborted) return;
        setAncestorPreview(tree
          ? { state: 'ready', count: countTransferAncestors(tree) }
          : { state: 'unavailable' });
      })
      .catch(() => { if (!signal.aborted) setAncestorPreview({ state: 'unavailable' }); });
    apiFetch<RabbitPhoto[]>(`/rabbits/${rabbit.id}/photos`, options)
      .then((list) => {
        if (signal.aborted) return;
        setPhotoPreview(Array.isArray(list)
          ? { state: 'ready', count: list.length }
          : { state: 'unavailable' });
      })
      .catch(() => { if (!signal.aborted) setPhotoPreview({ state: 'unavailable' }); });
    return () => controller.abort();
  }, [rabbit.id]);

  useEffect(() => {
    if (reviewing) reviewSection.current?.focus();
  }, [reviewing]);

  const filteredBreeders = directory.filter((b) => {
    const q = breederSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      b.rabbitryName.toLowerCase().includes(q) ||
      b.ownerName.toLowerCase().includes(q) ||
      b.location.toLowerCase().includes(q)
    );
  });

  const saleActions = transferSaleActions(pedigreeOnly, markSold, recordSaleTransaction, salePriceDollars);
  const selectedBreeder = directory.find((b) => b.userId === selectedBreederId);
  const readyToReview = mode !== 'breeder' || Boolean(selectedBreeder);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || !readyToReview) return;
    setError('');
    if (!reviewing) {
      setReviewing(true);
      return;
    }
    setSubmitting(true);
    try {
      const transfer = await apiFetch<PedigreeTransfer>('/transfers', {
        method: 'POST',
        body: JSON.stringify({
          rabbitId: rabbit.id,
          recipientUserId: mode === 'breeder' && selectedBreederId ? selectedBreederId : null,
          buyerName: mode === 'breeder' && selectedBreeder ? selectedBreeder.rabbitryName : buyerName.trim(),
          buyerEmail: mode === 'link' ? buyerEmail.trim() : '',
          ...saleActions,
          includePhotoLog,
          notes: notes.trim(),
        }),
      });
      setCreated(transfer);
      onCreated?.(transfer);
    } catch (err: any) {
      setError(err.message || 'Could not create pedigree transfer');
    } finally {
      setSubmitting(false);
    }
  }

  const claimUrl = created ? publicUrl(`/transfer/${created.transferToken}`) : '';

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 shadow-xl my-4 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EDF6F0] text-[#1B4332] flex items-center justify-center shrink-0">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-[#1C241E]">{pedigreeOnly ? 'Transfer pedigree' : 'Sell & transfer pedigree'}</h3>
              <p className="text-xs text-stone-500">
                {rabbit.prefix ? `${rabbit.prefix} ` : ''}{rabbit.name} {rabbit.tattoo ? `(#${rabbit.tattoo})` : ''}
              </p>
            </div>
          </div>
          <button type="button" aria-label="Close transfer" onClick={onClose} disabled={submitting} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer disabled:opacity-50">
            <X className="w-5 h-5" />
          </button>
        </div>

        {created ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#EDF6F0] border border-[#B7E4C7] p-4 space-y-2">
              <div className="font-bold text-sm text-[#1B4332]">
                Transfer Ready! ({created.ancestorsCount} ancestor{created.ancestorsCount === 1 ? '' : 's'}
                {created.photosCount > 0 ? ` & ${created.photosCount} growth photo${created.photosCount === 1 ? '' : 's'}` : ''} included)
              </div>
              <p className="text-xs text-stone-700">
                {created.recipientRabbitryName
                  ? `Sent directly to ${created.recipientRabbitryName}'s RabbitTree account! You can also share this claim link with them:`
                  : 'Share this private claim link with the buyer. When they open it, they can import this rabbit and its full multi-generation pedigree directly into their barn:'}
              </p>
              <TransferLinkActions url={claimUrl} />
            </div>

            <div className="flex items-center justify-between pt-1">
              <a
                href={claimUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B4332] hover:underline"
              >
                Preview Transfer Page <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <section aria-label="What the buyer receives" className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-700">
              <h4 className="font-bold text-[#1C241E]">What the buyer receives</h4>
              <dl className="space-y-1">
                <div><dt className="inline font-semibold">Animal record: </dt><dd className="inline">A snapshot of this animal and its notes{rabbit.photoUrl ? ', including its profile photo' : ''}. Your breeding and litter history stays in your barn.</dd></div>
                <div><dt className="inline font-semibold">Pedigree (up to 8 generations): </dt><dd className="inline">{previewCount(ancestorPreview, 'unique ancestor', 'unique ancestors')}</dd></div>
                <div><dt className="inline font-semibold">Photo Log: </dt><dd className="inline">{includePhotoLog ? previewCount(photoPreview, 'entry', 'entries') : 'Not included.'}</dd></div>
              </dl>
              <p>The final counts are confirmed when the transfer is created.</p>
            </section>

            {error && (
              <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {error}
              </div>
            )}

            {reviewing ? (
              <section ref={reviewSection} tabIndex={-1} aria-label="Final transfer confirmation" className="space-y-2 rounded-xl border border-[#B7E4C7] bg-[#EDF6F0] p-3 text-xs text-stone-700">
                <h4 className="font-bold text-[#1B4332]">Confirm transfer</h4>
                <p>{mode === 'breeder' && selectedBreeder
                  ? `Send directly to ${selectedBreeder.rabbitryName}.`
                  : 'Create a private claim link. Share it only with the intended buyer.'}</p>
                {mode === 'link' && buyerEmail.trim() && <p>If {buyerEmail.trim()} matches a RabbitTree account, the transfer will be addressed to that account. No email is sent.</p>}
                {saleActions.markSold && <p>This marks the animal as sold and removes it from the For-Sale Marketplace now, before the buyer claims it.</p>}
                {saleActions.recordSaleTransaction && <p>This records {formatCurrency(saleActions.salePriceCents)} in the Finances ledger now.</p>}
                {!saleActions.markSold && !saleActions.recordSaleTransaction && <p>Animal status and your Finances ledger will not change.</p>}
              </section>
            ) : (
              <>
            {/* Delivery Method Toggle */}
            <div className="grid grid-cols-2 bg-stone-100 p-1 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode('breeder')}
                className={`py-2 rounded-lg cursor-pointer transition ${
                  mode === 'breeder' ? 'bg-white text-[#1B4332] shadow-2xs' : 'text-stone-600'
                }`}
              >
                Send to RabbitTree Breeder
              </button>
              <button
                type="button"
                onClick={() => setMode('link')}
                className={`py-2 rounded-lg cursor-pointer transition ${
                  mode === 'link' ? 'bg-white text-[#1B4332] shadow-2xs' : 'text-stone-600'
                }`}
              >
                Shareable Link / Buyer Email
              </button>
            </div>

            {mode === 'breeder' ? (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-stone-700">Select Recipient Rabbitry</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={breederSearch}
                    onChange={(e) => setBreederSearch(e.target.value)}
                    placeholder="Filter rabbitries by name, owner, or location..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-300 text-xs"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto rounded-xl border border-stone-200 divide-y divide-stone-100">
                  {filteredBreeders.length === 0 ? (
                    <div className="p-3 text-center text-xs text-stone-500">
                      No other breeders found. Switch to <strong>Shareable Link / Buyer Email</strong> to send to anyone!
                    </div>
                  ) : (
                    filteredBreeders.map((b) => (
                      <button
                        type="button"
                        key={b.userId}
                        onClick={() => setSelectedBreederId(b.userId)}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between cursor-pointer ${
                          selectedBreederId === b.userId ? 'bg-[#EDF6F0] text-[#1B4332] font-bold' : 'hover:bg-stone-50'
                        }`}
                      >
                        <span>
                          {b.rabbitryName}{' '}
                          <span className="text-stone-500 font-normal">
                            ({b.ownerName}{b.location ? ` • ${b.location}` : ''})
                          </span>
                        </span>
                        {selectedBreederId === b.userId && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Buyer Name</label>
                  <input
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="e.g. Jordan Smith"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Buyer Email (optional)</label>
                  <input
                    type="email"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder="buyer@email.com"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Sale Price ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={salePriceDollars}
                  onChange={(e) => setSalePriceDollars(e.target.value)}
                  placeholder="125"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Transfer Note (optional)</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Show carrier, feed transition notes..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePhotoLog}
                  onChange={(e) => setIncludePhotoLog(e.target.checked)}
                  className="accent-[#1B4332]"
                />
                Include the Rabbit Photo Log with the transfer
              </label>
              {!pedigreeOnly && (
                <>
                  <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={markSold}
                      onChange={(e) => setMarkSold(e.target.checked)}
                      className="accent-[#1B4332]"
                    />
                    Mark this rabbit as <strong>Sold</strong> and remove from For-Sale Marketplace
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordSaleTransaction}
                      onChange={(e) => setRecordSaleTransaction(e.target.checked)}
                      className="accent-[#1B4332]"
                    />
                    Automatically log sale income in Finances ledger
                  </label>
                </>
              )}
            </div>

              </>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => reviewing ? setReviewing(false) : onClose()}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {reviewing ? 'Back to edit' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submitting || !readyToReview}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                {submitting ? 'Creating Transfer…' : reviewing ? 'Confirm & Create Transfer' : 'Review Transfer'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

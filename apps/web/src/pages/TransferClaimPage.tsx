import { publicUrl } from '../lib/publicUrl';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  ArrowRightLeft,
  Camera,
  CheckCircle2,
  GitFork,
  LogIn,
  MapPin,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import {
  formatCurrency,
  type PedigreeAnalysis,
  type PedigreeNode,
  type PedigreeTransfer,
} from '@rabbittree/shared';
import { ApiError, apiFetch, apiUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { PedigreeTree } from '../components/PedigreeTree';
import { TransferLinkActions } from '../components/TransferLinkActions';

interface SnapshotPhoto {
  photoUrl: string;
  takenDate: string;
  ageLabel: string;
  tag: string;
  caption: string;
}

interface PurchaseLedgerPreview {
  amountCents: number;
  currency: string;
  date: string;
}

function exactLedgerAmount({ amountCents, currency }: PurchaseLedgerPreview) {
  const digits = String(amountCents).padStart(3, '0');
  return `${currency} ${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

interface TransferPreviewPayload {
  transfer: PedigreeTransfer;
  tree: PedigreeNode | null;
  analysis: PedigreeAnalysis | null;
  photos?: SnapshotPhoto[];
  isSeller: boolean;
  canAccept: boolean;
  purchaseLedgerPreview?: PurchaseLedgerPreview | null;
}

export function TransferClaimPage() {
  const { token } = useParams();
  const { user, settings } = useAuth();
  const [data, setData] = useState<TransferPreviewPayload | null>(null);
  const [error, setError] = useState('');
  const [generations, setGenerations] = useState(4);

  // Buyer acceptance options
  const [buyerStatus, setBuyerStatus] = useState<'active' | 'junior'>('active');
  const [buyerCage, setBuyerCage] = useState('');
  const [recordPurchaseExpense, setRecordPurchaseExpense] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState('');
  const [importedRabbitId, setImportedRabbitId] = useState<string | null>(null);
  const [importedAncestorsCount, setImportedAncestorsCount] = useState(0);
  const [importedPhotosCount, setImportedPhotosCount] = useState(0);
  const [lightboxPhoto, setLightboxPhoto] = useState<SnapshotPhoto | null>(null);
  const photoDialog = useRef<HTMLDialogElement>(null);
  const photoClose = useRef<HTMLButtonElement>(null);
  const photoTrigger = useRef<HTMLButtonElement>(null);

  function openPhoto(photo: SnapshotPhoto, trigger: HTMLButtonElement) {
    const dialog = photoDialog.current;
    if (!dialog || dialog.open) return;
    photoTrigger.current = trigger;
    setLightboxPhoto(photo);
    dialog.showModal();
    photoClose.current?.focus();
  }

  function restorePhotoFocus() {
    setLightboxPhoto(null);
    if (photoTrigger.current?.isConnected) photoTrigger.current.focus({ preventScroll: true });
    photoTrigger.current = null;
  }


  async function load() {
    if (!token) return;
    try {
      const res = await apiFetch<TransferPreviewPayload>(`/public/transfers/${token}`, { cache: 'no-store', offlineCache: false });
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Transfer link not found');
    }
  }

  useEffect(() => {
    load();
  }, [token, user?.id]);

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !data?.canAccept || accepting) return;
    const pricedTransfer = (data.transfer.salePriceCents ?? 0) > 0;
    const recordExpense = pricedTransfer && recordPurchaseExpense;
    if (recordExpense && !data.purchaseLedgerPreview) {
      setAcceptError('Refresh the ledger preview or opt out before importing.');
      return;
    }
    setAccepting(true);
    setAcceptError('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        transfer: PedigreeTransfer;
        importedRabbitId: string;
        importedAncestorsCount: number;
        importedPhotosCount?: number;
      }>(`/transfers/${token}/accept`, {
        method: 'POST',
        body: JSON.stringify({
          status: buyerStatus,
          cage: buyerCage.trim(),
          recordPurchaseExpense: recordExpense,
          expectedPurchaseLedger: recordExpense ? data.purchaseLedgerPreview : undefined,
        }),
      });
      setImportedRabbitId(res.importedRabbitId);
      setImportedAncestorsCount(res.importedAncestorsCount);
      setImportedPhotosCount(res.importedPhotosCount || 0);
      load();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'purchase_ledger_preview_changed') await load();
      setAcceptError(err instanceof Error ? err.message : 'Failed to accept pedigree transfer');
    } finally {
      setAccepting(false);
    }
  }

  async function handleDecline() {
    if (!data || !confirm('Decline this incoming pedigree transfer?')) return;
    await apiFetch(`/transfers/${data.transfer.id}/decline`, { method: 'POST' });
    load();
  }

  async function handleCancel() {
    if (!data || !confirm('Cancel and revoke this pedigree transfer link?')) return;
    await apiFetch(`/transfers/${data.transfer.id}/cancel`, { method: 'POST' });
    load();
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-[#E5E2D8] max-w-md w-full p-8 text-center space-y-3">
          <XCircle className="w-10 h-10 text-stone-400 mx-auto" />
          <h1 className="text-lg font-bold text-[#1C241E]">Transfer Link Not Found</h1>
          <p className="text-sm text-stone-600">{error}</p>
          <Link to="/" className="inline-block px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold">
            Go to RabbitTree
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center text-stone-500 text-sm">
        Loading pedigree transfer...
      </div>
    );
  }

  const { transfer, tree, analysis, photos = [], isSeller, canAccept, purchaseLedgerPreview } = data;
  const pricedTransfer = (transfer.salePriceCents ?? 0) > 0;
  const fullRabbitName = `${transfer.rabbitPrefix ? `${transfer.rabbitPrefix} ` : ''}${transfer.rabbitName}`;
  const nextEncoded = encodeURIComponent(`/transfer/${transfer.transferToken}`);

  return (
    <div className="min-h-screen bg-[#F6F5F0] pb-12">
      {/* Top Bar */}
      <nav className="bg-white border-b border-[#E5E2D8]">
        <div className="max-w-6xl mx-auto px-4 h-12 flex items-center justify-between text-xs">
          <Link to={user ? '/rabbits' : '/'} className="font-extrabold text-[#1B4332] flex items-center gap-1.5">
            🐇 RabbitTree Pedigree Transfer
          </Link>
          {user ? (
            <Link to="/rabbits" className="px-3 py-1 rounded-lg bg-[#EDF6F0] text-[#1B4332] font-bold">
              My Barn
            </Link>
          ) : (
            <Link to={`/auth?mode=login&next=${nextEncoded}`} className="px-3 py-1 rounded-lg bg-[#1B4332] text-white font-bold">
              Sign In
            </Link>
          )}
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-4 pt-6 space-y-6">
        {/* Transfer Certificate Banner */}
        <div className="bg-white rounded-3xl border border-[#E5E2D8] overflow-hidden shadow-xs">
          <div className="bg-[#1B4332] text-white px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                <ArrowRightLeft className="w-6 h-6 text-[#D8F3DC]" />
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[#B7E4C7] font-bold">
                  Official RabbitTree Pedigree Transfer
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold">{fullRabbitName}</h1>
                <div className="text-xs text-[#D8F3DC] mt-0.5">
                  {transfer.rabbitBreed} • {transfer.rabbitVariety || 'Unspecified'} •{' '}
                  <span className="capitalize">{transfer.rabbitSex}</span>
                  {transfer.rabbitTattoo ? ` • Ear #${transfer.rabbitTattoo}` : ''}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-1">
              <span
                className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase ${
                  transfer.status === 'pending'
                    ? 'bg-amber-300 text-[#1C241E]'
                    : transfer.status === 'accepted'
                      ? 'bg-emerald-300 text-[#1C241E]'
                      : 'bg-stone-300 text-stone-800'
                }`}
              >
                {transfer.status === 'pending' ? 'Ready to Claim' : transfer.status}
              </span>
              {transfer.salePriceCents ? (
                <div className="text-sm font-bold text-[#D8F3DC]">
                  Sale Price: {formatCurrency(transfer.salePriceCents, purchaseLedgerPreview?.currency ?? settings?.currency)}
                </div>
              ) : null}
            </div>
          </div>

          <div className="p-6 grid md:grid-cols-12 gap-6 items-start">
            {/* Rabbit & Seller Details */}
            <div className="md:col-span-7 flex flex-col sm:flex-row gap-4">
              <div className="w-28 h-28 rounded-2xl bg-stone-100 border border-stone-200 overflow-hidden flex items-center justify-center shrink-0">
                {transfer.rabbitPhotoUrl ? (
                  <img src={apiUrl(transfer.rabbitPhotoUrl)} alt={fullRabbitName} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-4xl">🐇</span>
                )}
              </div>
              <div className="space-y-2 text-sm">
                <div className="text-xs text-stone-500 font-semibold uppercase tracking-wide">Transferred From</div>
                <div className="flex items-center gap-2">
                  <Link
                    to={`/r/${transfer.sellerSlug}`}
                    className="font-bold text-base text-[#1B4332] hover:underline"
                  >
                    {transfer.sellerRabbitryName}
                  </Link>
                </div>
                <div className="text-xs text-stone-500 flex flex-wrap items-center gap-2">
                  <span>{transfer.sellerOwnerName}</span>
                  {transfer.sellerLocation && (
                    <span className="inline-flex items-center gap-0.5">
                      • <MapPin className="w-3 h-3" /> {transfer.sellerLocation}
                    </span>
                  )}
                  <span>• {transfer.createdAt.slice(0, 10)}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#EDF6F0] text-[#1B4332] px-2.5 py-1 rounded-full">
                    <GitFork className="w-3.5 h-3.5" /> {transfer.ancestorsCount} pedigree ancestor{transfer.ancestorsCount === 1 ? '' : 's'}
                  </div>
                  {photos.length > 0 && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-full">
                      <Camera className="w-3.5 h-3.5" /> {photos.length} growth photo{photos.length === 1 ? '' : 's'} included
                    </div>
                  )}
                </div>
                {transfer.notes && (
                  <p className="text-xs text-stone-700 bg-stone-50 rounded-xl p-3 border border-stone-200">
                    <strong>Seller Note:</strong> {transfer.notes}
                  </p>
                )}
              </div>
            </div>

            {/* Action Box */}
            <div className="md:col-span-5">
              {importedRabbitId ? (
                <div className="rounded-2xl bg-[#EDF6F0] border border-[#B7E4C7] p-5 text-center space-y-3">
                  <CheckCircle2 className="w-10 h-10 text-[#1B4332] mx-auto" />
                  <h2 className="font-bold text-base text-[#1C241E]">Pedigree Imported Into Your Barn!</h2>
                  <p className="text-xs text-stone-600">
                    <strong>{fullRabbitName}</strong>,{' '}
                    <strong>{importedAncestorsCount} pedigree ancestor{importedAncestorsCount === 1 ? '' : 's'}</strong>
                    {importedPhotosCount > 0 ? (
                      <>
                        , and <strong>{importedPhotosCount} photo log entr{importedPhotosCount === 1 ? 'y' : 'ies'}</strong>
                      </>
                    ) : null}{' '}
                    are now in your RabbitTree herd.
                  </p>
                  <Link
                    to={`/rabbits/${importedRabbitId}`}
                    className="inline-flex items-center justify-center gap-1.5 w-full py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                  >
                    Open Rabbit &amp; Pedigree <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ) : transfer.status === 'accepted' ? (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 space-y-2 text-center">
                  <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto" />
                  <div className="font-bold text-sm text-emerald-900">Transfer Completed</div>
                  <p className="text-xs text-emerald-800">
                    Accepted on {transfer.acceptedAt?.slice(0, 10) || 'record'}
                    {transfer.recipientRabbitryName ? ` by ${transfer.recipientRabbitryName}` : ''}.
                  </p>
                  {transfer.importedRabbitId && user?.id === transfer.recipientUserId && (
                    <Link
                      to={`/rabbits/${transfer.importedRabbitId}`}
                      className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold mt-1"
                    >
                      View in My Barn <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>
              ) : transfer.status !== 'pending' ? (
                <div className="rounded-2xl bg-stone-100 border border-stone-200 p-5 text-center text-xs text-stone-600">
                  This transfer was <strong>{transfer.status}</strong> and can no longer be claimed.
                </div>
              ) : isSeller ? (
                <div className="rounded-2xl bg-stone-50 border border-stone-200 p-4 space-y-3">
                  <div className="font-bold text-xs text-[#1C241E]">Outgoing Transfer Link</div>
                  <p className="text-xs text-stone-600">
                    Send this link to the buyer so they can import the rabbit and full pedigree into their RabbitTree account.
                  </p>
                  <TransferLinkActions key={transfer.transferToken} url={publicUrl(`/transfer/${transfer.transferToken}`)} />
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="min-h-11 rounded-xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    Revoke
                  </button>
                </div>
              ) : !user ? (
                <div className="rounded-2xl bg-[#EDF6F0] border border-[#B7E4C7] p-5 space-y-3">
                  <div className="font-bold text-sm text-[#1C241E]">Claim This Pedigree in Your Barn</div>
                  <p className="text-xs text-stone-700">
                    Sign in or create a free RabbitTree account to import <strong>{fullRabbitName}</strong> and its complete multi-generation pedigree with one click.
                  </p>
                  <div className="flex flex-col gap-2">
                    <Link
                      to={`/auth?mode=register&next=${nextEncoded}`}
                      className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                    >
                      <UserPlus className="w-4 h-4" /> Sign Up Free &amp; Claim Pedigree
                    </Link>
                    <Link
                      to={`/auth?mode=login&next=${nextEncoded}`}
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white border border-[#B7E4C7] text-[#1B4332] text-xs font-bold"
                    >
                      <LogIn className="w-4 h-4" /> I Already Have an Account — Sign In
                    </Link>
                  </div>
                </div>
              ) : canAccept ? (
                <form onSubmit={handleAccept} className="rounded-2xl bg-[#EDF6F0] border border-[#B7E4C7] p-4 space-y-3">
                  <div className="font-bold text-sm text-[#1C241E]">Accept Into Your Rabbitry</div>
                  {acceptError && (
                    <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {acceptError}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">Import As</label>
                      <select
                        value={buyerStatus}
                        onChange={(e) => setBuyerStatus(e.target.value as 'active' | 'junior')}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 bg-white text-xs"
                      >
                        <option value="active">Active Breeder</option>
                        <option value="junior">Junior / Keeper</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">Cage # (optional)</label>
                      <input
                        value={buyerCage}
                        onChange={(e) => setBuyerCage(e.target.value)}
                        placeholder="e.g. A-04"
                        className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 bg-white text-xs"
                      />
                    </div>
                  </div>

                  <section aria-labelledby="transfer-ledger-preview" className="space-y-2 rounded-xl border border-[#B7E4C7] bg-white p-3 text-xs text-stone-700">
                    <h2 id="transfer-ledger-preview" className="font-semibold text-[#1C241E]">Purchase expense preview</h2>
                    {pricedTransfer && (
                      <label className="flex items-center gap-2">
                        <input type="checkbox" className="accent-[#1B4332]" checked={recordPurchaseExpense} disabled={accepting}
                          onChange={(e) => setRecordPurchaseExpense(e.target.checked)} />
                        Log purchase expense in Finances
                      </label>
                    )}
                    {pricedTransfer && recordPurchaseExpense ? purchaseLedgerPreview ? (
                      <dl className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <div><dt className="font-semibold">Amount</dt><dd>{exactLedgerAmount(purchaseLedgerPreview)}</dd></div>
                        <div><dt className="font-semibold">Account date</dt><dd>{purchaseLedgerPreview.date}</dd></div>
                      </dl>
                    ) : (
                      <div className="space-y-1">
                        <p>Could not load the ledger preview. Refresh it or opt out before importing.</p>
                        <button type="button" className="underline" onClick={() => void load()}>Refresh ledger preview</button>
                      </div>
                    ) : <p>No ledger entry will be created{pricedTransfer ? '.' : ' because this transfer has no positive purchase price.'}</p>}
                    <p>This only records an expense. No payment or currency conversion is made.</p>
                  </section>

                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={accepting || (pricedTransfer && recordPurchaseExpense && !purchaseLedgerPreview)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {accepting ? 'Importing Pedigree...' : 'Accept & Import Pedigree'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDecline}
                      className="px-3 py-2 rounded-xl border border-stone-300 bg-white text-stone-600 hover:bg-stone-50 text-xs font-semibold cursor-pointer"
                    >
                      Decline
                    </button>
                  </div>
                </form>
              ) : (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900">
                  This transfer is addressed to a different RabbitTree account. Ask the seller to verify the recipient email or create a shareable transfer link.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Included Photo Log Gallery Preview */}
        {photos.length > 0 && (
          <div className="bg-white rounded-3xl border border-[#E5E2D8] p-5 space-y-4">
            <div>
              <h2 className="font-bold text-base text-[#1C241E] flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-[#1B4332]" /> Included Visual Photo Log ({photos.length})
              </h2>
              <p className="text-xs text-stone-500">
                Growth &amp; conformation photos logged by {transfer.sellerRabbitryName} — imported directly into your rabbit&apos;s Photo Log upon acceptance.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {photos.map((p, idx) => (
                <button
                  type="button"
                  key={`${p.photoUrl}-${idx}`}
                  aria-label={`Preview photo ${idx + 1}${p.takenDate ? `, ${p.takenDate}` : ''}`}
                  aria-haspopup="dialog"
                  onClick={(event) => openPhoto(p, event.currentTarget)}
                  className="group min-w-0 cursor-pointer overflow-hidden rounded-2xl border border-stone-200 bg-stone-50 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332]"
                >
                  <span className="relative block h-40 overflow-hidden bg-stone-100">
                    <img
                      src={apiUrl(p.photoUrl)}
                      alt=""
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                    />
                    {p.ageLabel && (
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-bold">
                        {p.ageLabel}
                      </span>
                    )}
                  </span>
                  <span className="block space-y-0.5 p-2.5 text-xs [overflow-wrap:anywhere]">
                    <span className="flex flex-wrap items-center justify-between gap-1 font-bold text-[#1C241E]">
                      <span>{p.takenDate}</span>
                      <span className="text-[10px] font-semibold uppercase text-[#1B4332]">
                        {p.tag.replace('_', ' ')}
                      </span>
                    </span>
                    {p.caption && <span className="line-clamp-2 text-[11px] text-stone-600">{p.caption}</span>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Full Interactive Pedigree Preview */}
        {tree && (
          <div className="bg-white rounded-3xl border border-[#E5E2D8] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-base text-[#1C241E]">Included Pedigree Preview</h2>
                {analysis && (
                  <p className="text-xs text-stone-500">
                    Wright COI: <strong>{analysis.coiPercent.toFixed(2)}%</strong> •{' '}
                    Completeness: <strong>{analysis.completenessPercent}%</strong>
                  </p>
                )}
              </div>
              <div className="inline-flex bg-stone-100 rounded-xl p-1 text-xs font-bold">
                {[3, 4, 5, 6].map((g) => (
                  <button
                    key={g}
                    onClick={() => setGenerations(g)}
                    className={`px-3 py-1 rounded-lg cursor-pointer ${
                      generations === g ? 'bg-white text-[#1B4332] shadow-2xs' : 'text-stone-600'
                    }`}
                  >
                    {g} Gen
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto pb-2">
              <PedigreeTree tree={tree} generations={generations} weightUnit={settings?.weightUnit || 'lbs_oz'} readOnly />
            </div>
          </div>
        )}
      </main>

      <dialog
        ref={photoDialog}
        onClose={restorePhotoFocus}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        aria-labelledby="transfer-photo-preview-title"
        className="fixed inset-0 m-auto w-auto max-w-3xl overflow-hidden rounded-2xl bg-stone-950 text-white backdrop:bg-black/85"
        style={{
          maxHeight: 'calc(100dvh - max(8px, env(safe-area-inset-top)) - max(8px, env(safe-area-inset-bottom)))',
          width: 'calc(100% - max(8px, env(safe-area-inset-left)) - max(8px, env(safe-area-inset-right)))',
          transform: 'translate(calc((env(safe-area-inset-left) - env(safe-area-inset-right)) / 2), calc((env(safe-area-inset-top) - env(safe-area-inset-bottom)) / 2))',
        }}
      >
        <div className="flex min-h-0 flex-col [max-height:inherit]">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/20 px-3 py-1">
            <h2 id="transfer-photo-preview-title" className="text-sm font-bold">Photo preview</h2>
            <button
              type="button"
              ref={photoClose}
              onClick={() => photoDialog.current?.close()}
              className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <X aria-hidden="true" className="size-4" /> Close preview
            </button>
          </div>
          <div role="region" aria-label="Photo and caption" tabIndex={0}
            className="min-h-0 overflow-auto overscroll-contain p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white">
            {lightboxPhoto && (
              <figure className="space-y-2">
                <img
                  src={apiUrl(lightboxPhoto.photoUrl)}
                  alt={`Transfer photo${lightboxPhoto.tag ? `: ${lightboxPhoto.tag.replaceAll('_', ' ')}` : ''}`}
                  className="mx-auto max-h-[60dvh] max-w-full rounded-xl object-contain"
                />
                <figcaption className="rounded-xl bg-white/10 px-3 py-2 text-center text-sm [overflow-wrap:anywhere]">
                  <strong>{lightboxPhoto.takenDate}</strong>
                  {lightboxPhoto.ageLabel ? ` • ${lightboxPhoto.ageLabel}` : ''}
                  {lightboxPhoto.caption ? ` — ${lightboxPhoto.caption}` : ''}
                </figcaption>
              </figure>
            )}
          </div>
        </div>
      </dialog>
    </div>
  );
}

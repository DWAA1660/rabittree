import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  GitFork,
  Globe,
  Heart,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  QrCode,
  Send,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  formatCurrency,
  formatSexLabel,
  formatWeight,
  getSpeciesTerms,
  type AvailableRouteSummary,
  type Rabbit,
  type SpeciesMode,
  type WeightUnit,
} from '@rabbittree/shared';
import { ApiError, apiFetch, apiUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { AvailableRoutesModal } from '../components/AvailableRoutesModal';
import { RabbitTreeQrCard } from '../components/RabbitTreeQrCard';

interface PublicForSaleRabbit extends Rabbit {
  effectiveRouteMeetMiles?: number;
  availableRoutesCount?: number;
  availableRoutes?: AvailableRouteSummary[];
}

interface PublicRabbitryPayload {
  rabbitry: {
    userId: string;
    name: string;
    slug: string;
    rabbitreeNumber?: string;
    speciesMode?: SpeciesMode;
    prefix: string;
    arbaNumber: string;
    ownerName: string;
    location: string;
    maxRouteMeetMiles?: number;
    website?: string;
    email: string;
    phone: string;
    bio: string;
    avatarUrl?: string | null;
    coverUrl?: string | null;
    weightUnit: WeightUnit;
    currency: string;
    followersCount?: number;
    followingCount?: number;
    isFollowing?: boolean;
    breeds?: string[];
  };
  availableRabbits: PublicForSaleRabbit[];
  posts?: Array<{
    id: string;
    postType: string;
    title: string;
    body: string;
    photoUrl: string | null;
    breedTag: string;
    likesCount: number;
    commentsCount: number;
    createdAt: string;
  }>;
}

function ProfileDialog({ labelId, onClose, opener, wide, children }: {
  labelId: string;
  onClose: () => void;
  opener: HTMLElement | null;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-profile-dialog-focus]')?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelId}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => {
        if (event.key !== 'Tab') return;
        const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href]'
        )).filter(element => element.getClientRects().length > 0);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      className={`m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] overflow-x-hidden overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 shadow-xl backdrop:bg-black/50 sm:p-6 ${wide ? 'max-w-lg' : 'max-w-md'}`}
    >
      <div className="space-y-4">{children}</div>
    </dialog>
  );
}

export function PublicRabbitryPage() {
  const { slug, rtNumber } = useParams();
  return <PublicRabbitryContent key={rtNumber ? `rt:${rtNumber}` : `r:${slug}`} slug={slug} rtNumber={rtNumber} />;
}

function PublicRabbitryContent({ slug, rtNumber }: { slug?: string; rtNumber?: string }) {
  const { user } = useAuth();
  const messageTitleId = useId();
  const qrTitleId = useId();
  const messageOpener = useRef<HTMLElement | null>(null);
  const qrOpener = useRef<HTMLElement | null>(null);
  const profileMessageButton = useRef<HTMLButtonElement | null>(null);

  const [data, setData] = useState<PublicRabbitryPayload | null>(null);
  const [activeTab, setActiveTab] = useState<'sales' | 'posts'>('sales');
  const [routesModalRabbit, setRoutesModalRabbit] = useState<PublicForSaleRabbit | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [error, setError] = useState('');

  // Connect state (signed-in breeders)
  const [isFollowing, setIsFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);

  // Message modal state (works for BOTH signed-in breeders and guests!)
  const [showMessageModal, setShowMessageModal] = useState(false);
  const [msgRabbit, setMsgRabbit] = useState<PublicForSaleRabbit | null>(null);
  const [msgBody, setMsgBody] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [msgSentSuccess, setMsgSentSuccess] = useState(false);
  const [msgError, setMsgError] = useState('');
  const [inquiryReceipt, setInquiryReceipt] = useState<{ listing: string; reply: string; message: string } | null>(null);
  const [uncertainInquiry, setUncertainInquiry] = useState(false);
  const sendLock = useRef(false);

  function dismissMessage() {
    if (sendLock.current) return;
    setShowMessageModal(false);
    if (!uncertainInquiry) {
      setInquiryReceipt(null);
      setMsgBody('');
      setGuestName('');
      setGuestEmail('');
      setGuestPhone('');
    }
  }

  useEffect(() => {
    const endpoint = rtNumber
      ? `/public/rabbitree-number/${encodeURIComponent(rtNumber)}`
      : slug
        ? `/public/rabbitry/${encodeURIComponent(slug)}`
        : null;
    if (!endpoint) return;
    setError('');
    apiFetch<PublicRabbitryPayload>(endpoint)
      .then((res) => {
        setData(res);
        setIsFollowing(Boolean(res.rabbitry.isFollowing));
        setFollowersCount(res.rabbitry.followersCount || 0);
      })
      .catch((e) => setError(e.message));
  }, [slug, rtNumber]);

  async function handleToggleConnect() {
    if (!data || !user) return;
    const res = await apiFetch<{ following: boolean; followersCount: number }>(
      `/community/connect/${data.rabbitry.userId}`,
      { method: 'POST' }
    );
    setIsFollowing(res.following);
    setFollowersCount(res.followersCount);
  }

  function openMessageModal(opener: HTMLElement | null, prefill?: string, rabbit?: PublicForSaleRabbit | null) {
    messageOpener.current = opener;
    if (sendLock.current) return;
    if (uncertainInquiry) {
      setShowMessageModal(true);
      return;
    }
    setInquiryReceipt(null);
    setMsgSentSuccess(false);
    setMsgError('');
    setMsgRabbit(rabbit || null);
    setMsgBody(prefill || '');
    setShowMessageModal(true);
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!data || !msgBody.trim() || sendLock.current || uncertainInquiry) return;
    const guest = !user || user.id === data.rabbitry.userId;
    sendLock.current = true;
    setSendingMsg(true);
    setMsgError('');
    try {
      if (!guest) {
        // Signed-in breeder -> instant Direct Message with attached rabbit listing!
        await apiFetch('/community/messages', {
          method: 'POST',
          body: JSON.stringify({
            recipientUserId: data.rabbitry.userId,
            rabbitId: msgRabbit?.id || null,
            body: msgBody.trim(),
          }),
        });
      } else {
        const email = guestEmail.trim();
        const phone = guestPhone.trim();
        const message = msgBody.trim();
        const result = await apiFetch<{ ok: boolean; id: string }>(
          `/public/rabbitry/${encodeURIComponent(data.rabbitry.slug)}/inquire`,
          {
            method: 'POST',
            body: JSON.stringify({ senderName: guestName.trim(), senderEmail: email, senderPhone: phone,
              rabbitId: msgRabbit?.id || null, body: message }),
          },
        );
        if (result?.ok !== true || !result.id) throw new Error('The inquiry receipt was missing.');
        setInquiryReceipt({
          listing: msgRabbit ? [msgRabbit.prefix, msgRabbit.name].filter(Boolean).join(' ') : 'General rabbitry inquiry',
          reply: [email ? `Email: ${email}` : '', phone ? `Phone: ${phone}` : ''].filter(Boolean).join(' · ') ||
            'No reply contact was included.',
          message,
        });
        setGuestName('');
        setGuestEmail('');
        setGuestPhone('');
      }
      setMsgSentSuccess(true);
      setMsgBody('');
    } catch (err) {
      const definitelyRejected = err instanceof ApiError && [400, 404, 422, 429].includes(err.status);
      if (guest && !definitelyRejected) {
        setUncertainInquiry(true);
        setMsgError('Delivery could not be confirmed. The breeder may already have your inquiry. Check for a reply before sending another.');
      } else {
        setMsgError(err instanceof Error ? err.message : 'Could not send message.');
      }
    } finally {
      sendLock.current = false;
      setSendingMsg(false);
    }
  }

  if (error) {
    return <div className="min-h-screen flex items-center justify-center text-stone-600">{error}</div>;
  }
  if (!data) {
    return <div className="min-h-screen flex items-center justify-center text-stone-500">Loading rabbitry showcase...</div>;
  }

  const { rabbitry, availableRabbits, posts = [] } = data;
  const isOwner = Boolean(user && user.id === rabbitry.userId);
  const initials = (rabbitry.name || 'RT').trim().slice(0, 2).toUpperCase();
  const terms = getSpeciesTerms(rabbitry.speciesMode);

  return (
    <div className="min-h-screen bg-[#F6F5F0]">
      {/* Top Bar */}
      <nav className="bg-white/90 backdrop-blur-xs border-b border-[#E5E2D8] sticky top-0 z-30 [@media(max-height:420px)]:static">
        <div className="max-w-5xl mx-auto flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 text-xs">
          <Link to={user ? '/community' : '/'} className="font-extrabold text-[#1B4332] flex items-center gap-1.5">
            🐇 RabbitTree
          </Link>
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-2">
            <Link to="/marketplace" className="font-semibold text-stone-600 hover:text-[#1B4332]">
              Marketplace
            </Link>
            {user ? (
              <Link to="/community" className="px-3 py-1 rounded-lg bg-[#EDF6F0] text-[#1B4332] font-bold">
                Back to Community
              </Link>
            ) : (
              <Link to="/auth" className="px-3 py-1 rounded-lg bg-[#1B4332] text-white font-bold">
                Sign Up Free
              </Link>
            )}
          </div>
        </div>
      </nav>

      {/* Social Media Cover + Profile Hero */}
      <div className="max-w-5xl mx-auto px-4 pt-5">
        <div className="bg-white rounded-3xl border border-[#E5E2D8] overflow-hidden shadow-xs">
          {/* Cover Photo */}
          <div
            className="h-44 sm:h-56 bg-gradient-to-r from-[#1B4332] via-[#2D6A4F] to-[#40916C] bg-cover bg-center relative"
            style={rabbitry.coverUrl ? { backgroundImage: `url(${apiUrl(rabbitry.coverUrl)})` } : undefined}
          >
            {rabbitry.arbaNumber && (
              <span className="absolute top-4 right-4 px-3 py-1 rounded-full bg-black/50 backdrop-blur-xs text-white text-[11px] font-bold">
                ARBA #{rabbitry.arbaNumber}
              </span>
            )}
          </div>

          {/* Profile Avatar, Bio, Stats, & Actions */}
          <div className="px-6 pb-6">
            <div className="flex flex-col flex-wrap sm:flex-row sm:items-end justify-between gap-4 -mt-12 sm:-mt-14 mb-4">
              <div className="flex min-w-0 max-w-full flex-wrap items-end gap-4 sm:flex-[1_1_18rem]">
                <div className="aspect-square w-24 max-w-full sm:w-28 rounded-full ring-4 ring-white bg-[#EDF6F0] overflow-hidden shadow-md flex items-center justify-center shrink-0">
                  {rabbitry.avatarUrl ? (
                    <img src={apiUrl(rabbitry.avatarUrl)} alt={rabbitry.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-2xl sm:text-3xl font-extrabold text-[#1B4332]">{initials}</span>
                  )}
                </div>
                <div className="min-w-0 max-w-full flex-[1_1_7rem] pb-1 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1C241E] leading-tight">{rabbitry.name}</h1>
                    {rabbitry.rabbitreeNumber && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#1B4332] text-white font-mono text-xs font-extrabold tracking-wider">
                        {rabbitry.rabbitreeNumber}
                      </span>
                    )}
                    {rabbitry.speciesMode && rabbitry.speciesMode !== 'rabbits' && (
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                        {terms.emoji} {terms.programLabel}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-stone-500 mt-0.5">
                    {rabbitry.ownerName} {rabbitry.prefix ? `• Prefix "${rabbitry.prefix}"` : ''}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={event => { qrOpener.current = event.currentTarget; setShowQrModal(true); }}
                  className="inline-flex min-w-0 max-w-full items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-bold text-stone-700 cursor-pointer"
                  title="Show scannable RabbitTree QR code"
                >
                  <QrCode aria-hidden="true" className="w-3.5 h-3.5 shrink-0 text-[#1B4332]" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">QR Code</span>
                </button>
                {isOwner ? (
                  <Link
                    to="/settings"
                    className="inline-flex min-w-0 max-w-full items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-bold text-stone-700"
                  >
                    <Pencil aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">Edit Profile &amp; Photos</span>
                  </Link>
                ) : (
                  <>
                    {user && (
                      <button
                        onClick={handleToggleConnect}
                        className={`inline-flex min-w-0 max-w-full items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                          isFollowing
                            ? 'bg-[#EDF6F0] text-[#1B4332] border border-[#B7E4C7]'
                            : 'bg-stone-900 hover:bg-stone-800 text-white'
                        }`}
                      >
                        {isFollowing ? (
                          <>
                            <UserCheck aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                            <span className="min-w-0 [overflow-wrap:anywhere]">Connected</span>
                          </>
                        ) : (
                          <>
                            <UserPlus aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                            <span className="min-w-0 [overflow-wrap:anywhere]">Connect</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      ref={profileMessageButton}
                      onClick={event => openMessageModal(event.currentTarget)}
                      className="inline-flex min-w-0 max-w-full items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer shadow-xs"
                    >
                      <MessageSquare aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                      <span className="min-w-0 [overflow-wrap:anywhere]">Message Rabbitry</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Bio */}
            {rabbitry.bio && (
              <p className="text-sm text-stone-700 max-w-3xl leading-relaxed">{rabbitry.bio}</p>
            )}

            {/* Breeds Raised Pills */}
            {rabbitry.breeds && rabbitry.breeds.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3">
                {rabbitry.breeds.map((b) => (
                  <span key={b} className="px-2.5 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332] text-xs font-semibold">
                    🐇 {b}
                  </span>
                ))}
              </div>
            )}

            {/* Meta + Follower Stats */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-stone-600 mt-4 pt-4 border-t border-stone-100">
              <span className="inline-flex items-center gap-1 font-semibold text-[#1C241E]">
                <Users className="w-3.5 h-3.5 text-[#1B4332]" />
                <strong>{followersCount}</strong> followers · <strong>{rabbitry.followingCount || 0}</strong> following
              </span>
              {rabbitry.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-stone-400" /> {rabbitry.location}
                </span>
              )}
              {rabbitry.email && (
                <a href={`mailto:${rabbitry.email}`} className="inline-flex min-w-0 max-w-full items-start gap-1 hover:text-[#1B4332] hover:underline">
                  <Mail aria-hidden="true" className="w-3.5 h-3.5 shrink-0 text-stone-400" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{rabbitry.email}</span>
                </a>
              )}
              {rabbitry.phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-stone-400" /> {rabbitry.phone}
                </span>
              )}
              {rabbitry.website && (
                <a
                  href={rabbitry.website.startsWith('http') ? rabbitry.website : `https://${rabbitry.website}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#1B4332] font-semibold hover:underline"
                >
                  <Globe className="w-3.5 h-3.5" /> Website
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Tabs: For Sale & Barn Posts */}
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        <div className="flex gap-2 border-b border-[#E5E2D8] pb-3">
          <button
            onClick={() => setActiveTab('sales')}
            className={`px-4 py-2 rounded-xl text-sm font-bold cursor-pointer ${
              activeTab === 'sales' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
            }`}
          >
            For Sale ({availableRabbits.length})
          </button>
          <button
            onClick={() => setActiveTab('posts')}
            className={`px-4 py-2 rounded-xl text-sm font-bold cursor-pointer ${
              activeTab === 'posts' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
            }`}
          >
            Barn Posts ({posts.length})
          </button>
        </div>

        {activeTab === 'sales' && (
          <>
            {availableRabbits.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E5E2D8] p-10 text-center space-y-3">
                <p className="text-stone-600 text-sm">
                  No rabbits are currently listed for sale. Message {rabbitry.name} to join their waitlist!
                </p>
                {!isOwner && (
                  <button
                    type="button"
                    onClick={event => openMessageModal(event.currentTarget, `Hi ${rabbitry.name}, I'd love to ask about upcoming litters or your waitlist!`)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Send Waitlist Inquiry
                  </button>
                )}
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {availableRabbits.map((r) => (
                  <div key={r.id} className="bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden shadow-xs flex flex-col">
                    <div className="h-44 bg-stone-100 flex items-center justify-center overflow-hidden">
                      {r.photoUrl ? (
                        <img src={apiUrl(r.photoUrl)} alt={r.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-5xl">🐇</span>
                      )}
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold text-base text-[#1C241E]">
                            {r.prefix ? `${r.prefix} ` : ''}{r.name}
                          </h3>
                          {r.priceCents ? (
                            <span className="font-bold text-sm text-emerald-700">
                              {formatCurrency(r.priceCents, rabbitry.currency)}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-stone-600 mt-0.5">
                          {r.species === 'cavy' ? '🐹 ' : ''}
                          {r.breed} • {r.variety} • <span>{formatSexLabel(r.sex, r.species)}</span>
                        </p>
                        <p className="text-xs text-stone-500 mt-1">
                          {r.dob ? `DOB: ${r.dob}` : ''} {r.weightGrams ? `• ${formatWeight(r.weightGrams, rabbitry.weightUnit)}` : ''}
                        </p>
                        {(r.availableRoutesCount ?? 0) > 0 ? (
                          <button
                            type="button"
                            onClick={() => setRoutesModalRabbit(r)}
                            className="mt-2 w-full text-left rounded-xl bg-[#EDF6F0] hover:bg-[#D8F3DC] border border-[#B7E4C7] px-2.5 py-1.5 transition cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#1B4332]">
                                <Truck className="w-3.5 h-3.5 shrink-0" />
                                {r.availableRoutesCount} Available Route{r.availableRoutesCount === 1 ? '' : 's'}
                              </span>
                              <span className="text-[10px] font-bold text-[#1B4332] underline">View</span>
                            </div>
                            <div className="text-[11px] text-stone-600">
                              Seller drives up to <strong>{r.effectiveRouteMeetMiles ?? rabbitry.maxRouteMeetMiles ?? 50} mi</strong>
                            </div>
                          </button>
                        ) : (
                          <div className="mt-2 rounded-xl bg-stone-50 border border-stone-200 px-2.5 py-1.5 text-[11px] text-stone-600 inline-flex items-center gap-1.5 w-full">
                            <Truck className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            {(r.effectiveRouteMeetMiles ?? rabbitry.maxRouteMeetMiles ?? 50) === 0 ? (
                              <span>Local pickup only</span>
                            ) : (
                              <span>
                                0 open routes within{' '}
                                <strong>{r.effectiveRouteMeetMiles ?? rabbitry.maxRouteMeetMiles ?? 50} mi</strong>
                              </span>
                            )}
                          </div>
                        )}
                        {r.notes && <p className="text-xs text-stone-600 mt-2">{r.notes}</p>}
                      </div>

                      <div className="space-y-1.5">
                        {r.isPedigreePublic === false ? (
                          <button
                            type="button"
                            onClick={event =>
                              openMessageModal(
                                event.currentTarget,
                                `Hi ${rabbitry.name}, could you share the pedigree for ${r.prefix ? `${r.prefix} ` : ''}${r.name}?`,
                                r
                              )
                            }
                            className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold hover:bg-stone-200 cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5" /> Pedigree Private — Request
                          </button>
                        ) : (
                          <Link
                            to={`/p/${r.shareToken}`}
                            className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl bg-[#EDF6F0] text-[#1B4332] text-xs font-bold hover:bg-[#D8F3DC]"
                          >
                            <GitFork className="w-3.5 h-3.5" /> View 8-Gen Pedigree
                          </Link>
                        )}
                        {!isOwner && (
                          <button
                            type="button"
                            onClick={event =>
                              openMessageModal(
                                event.currentTarget,
                                `Hi ${rabbitry.name}, I'm interested in ${r.prefix ? `${r.prefix} ` : ''}${r.name} (${r.breed}). Is this rabbit still available?`,
                                r
                              )
                            }
                            className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl border border-[#E5E2D8] text-[#1C241E] text-xs font-bold hover:bg-stone-50 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-[#1B4332]" /> Inquire About Rabbit
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === 'posts' && (
          <>
            {posts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E5E2D8] p-10 text-center text-stone-500 text-sm">
                This rabbitry hasn&apos;t published any barn posts yet.
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {posts.map((p) => (
                  <div key={p.id} className="bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold uppercase text-[#1B4332]">
                        {p.breedTag ? `#${p.breedTag}` : p.postType.replace('_', ' ')}
                      </span>
                      <span className="text-stone-400">{p.createdAt.slice(0, 10)}</span>
                    </div>
                    {p.title && <h3 className="font-bold text-sm text-[#1C241E]">{p.title}</h3>}
                    <p className="text-xs text-stone-700 whitespace-pre-wrap leading-relaxed">{p.body}</p>
                    {p.photoUrl && (
                      <img src={apiUrl(p.photoUrl)} alt={p.title || 'Post'} className="rounded-xl max-h-60 w-full object-cover" />
                    )}
                    <div className="pt-2 border-t border-stone-100 flex items-center gap-4 text-[11px] text-stone-500">
                      <span className="inline-flex items-center gap-1">
                        <Heart className="w-3.5 h-3.5" /> {p.likesCount}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageCircle className="w-3.5 h-3.5" /> {p.commentsCount}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {/* MESSAGE PUBLIC PROFILE MODAL (Works for both Signed-In Breeders & Guests!) */}
      {showMessageModal && (
        <ProfileDialog labelId={messageTitleId} opener={messageOpener.current} onClose={dismissMessage}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-[#EDF6F0] overflow-hidden flex items-center justify-center shrink-0">
                  {rabbitry.avatarUrl ? (
                    <img src={apiUrl(rabbitry.avatarUrl)} alt={rabbitry.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xs font-bold text-[#1B4332]">{initials}</span>
                  )}
                </div>
                <div>
                  <h2 id={messageTitleId} className="font-bold text-sm text-[#1C241E] [overflow-wrap:anywhere]">Message {rabbitry.name}</h2>
                  <p className="text-[11px] text-stone-500">
                    {user ? 'Sends directly to their RabbitTree Messages inbox' : 'Delivered directly to the breeder\'s RabbitTree inbox'}
                  </p>
                </div>
              </div>
              <button type="button" aria-label="Close message" onClick={dismissMessage} disabled={sendingMsg} className="shrink-0 p-1 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {msgSentSuccess ? (
              <div className="rounded-xl bg-[#EDF6F0] border border-[#B7E4C7] p-5 text-center space-y-3">
                <CheckCircle2 className="w-8 h-8 text-[#1B4332] mx-auto" />
                <div role="status" className="font-bold text-sm text-[#1C241E]">{inquiryReceipt ? 'Inquiry sent' : 'Message Sent!'}</div>
                <p className="text-xs text-stone-600">
                  Your message has been delivered to <strong>{rabbitry.name}</strong>.
                </p>
                {inquiryReceipt && (
                  <dl aria-label="Your inquiry receipt" className="space-y-2 rounded-lg bg-white p-3 text-left text-xs">
                    <div><dt className="font-semibold">Listing</dt><dd>{inquiryReceipt.listing}</dd></div>
                    <div><dt className="font-semibold">Reply contact</dt><dd className="break-words">{inquiryReceipt.reply}</dd></div>
                    <div><dt className="font-semibold">Your message</dt><dd className="whitespace-pre-wrap break-words">{inquiryReceipt.message}</dd></div>
                  </dl>
                )}
                <div className="flex justify-center gap-2 pt-1">
                  {user && !inquiryReceipt && (
                    <Link
                      to={`/community?tab=messages&message=${rabbitry.userId}`}
                      className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold"
                    >
                      Open Full Chat →
                    </Link>
                  )}
                  <button
                    onClick={dismissMessage} disabled={sendingMsg}
                    className="px-4 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSendMessage} className="space-y-3">
                {msgError && (
                  <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {msgError}
                  </div>
                )}

                {(!user || isOwner) && (
                  <>
                    <div>
                      <label htmlFor={`${messageTitleId}-name`} className="block text-xs font-semibold text-stone-700 mb-1">Your Name *</label>
                      <input
                        id={`${messageTitleId}-name`}
                        data-profile-dialog-focus
                        required
                        aria-label="Your name"
                        maxLength={120}
                        readOnly={sendingMsg || uncertainInquiry}
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="Jane Doe"
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2">
                      <div>
                        <label htmlFor={`${messageTitleId}-email`} className="block text-xs font-semibold text-stone-700 mb-1">Email</label>
                        <input
                          id={`${messageTitleId}-email`}
                          type="email"
                          aria-label="Email"
                          maxLength={160}
                          readOnly={sendingMsg || uncertainInquiry}
                          value={guestEmail}
                          onChange={(e) => setGuestEmail(e.target.value)}
                          placeholder="you@email.com"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor={`${messageTitleId}-phone`} className="block text-xs font-semibold text-stone-700 mb-1">Phone</label>
                        <input
                          id={`${messageTitleId}-phone`}
                          aria-label="Phone"
                          maxLength={40}
                          readOnly={sendingMsg || uncertainInquiry}
                          value={guestPhone}
                          onChange={(e) => setGuestPhone(e.target.value)}
                          placeholder="555-0199"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor={`${messageTitleId}-body`} className="block text-xs font-semibold text-stone-700 mb-1">Message *</label>
                  <textarea
                    id={`${messageTitleId}-body`}
                    data-profile-dialog-focus={user && !isOwner ? "" : undefined}
                    required
                    rows={4}
                    aria-label="Message"
                    maxLength={!user || isOwner ? 2000 : undefined}
                    readOnly={sendingMsg || uncertainInquiry}
                    value={msgBody}
                    onChange={(e) => setMsgBody(e.target.value)}
                    placeholder={`Write your message to ${rabbitry.name}...`}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={dismissMessage} disabled={sendingMsg}
                    className="px-4 py-2 rounded-xl border border-stone-300 text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sendingMsg || uncertainInquiry || !msgBody.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" /> {sendingMsg ? 'Sending...' : 'Send Message'}
                  </button>
                  {uncertainInquiry && <button type="button" className="workspace-button" onClick={() => {
                    setUncertainInquiry(false);
                    setMsgError('');
                    setMsgBody('');
                    setGuestName('');
                    setGuestEmail('');
                    setGuestPhone('');
                  }}>Discard draft and start a different inquiry</button>}
                </div>
              </form>
            )}
        </ProfileDialog>
      )}

      {/* Available Delivery Routes Modal */}
      {routesModalRabbit && (
        <AvailableRoutesModal
          rabbitId={routesModalRabbit.id}
          rabbitName={`${routesModalRabbit.prefix ? `${routesModalRabbit.prefix} ` : ''}${routesModalRabbit.name}`}
          sellerName={rabbitry.name}
          sellerLocation={rabbitry.location}
          sellerUserId={rabbitry.userId}
          sellerSlug={rabbitry.slug}
          effectiveRouteMeetMiles={routesModalRabbit.effectiveRouteMeetMiles ?? rabbitry.maxRouteMeetMiles ?? 50}
          routes={routesModalRabbit.availableRoutes || []}
          currency={rabbitry.currency}
          isSignedIn={Boolean(user)}
          isOwner={isOwner}
          onClose={() => setRoutesModalRabbit(null)}
          onMessageSeller={() =>
            openMessageModal(
              profileMessageButton.current,
              `Hi ${rabbitry.name}, I saw ${routesModalRabbit.prefix ? `${routesModalRabbit.prefix} ` : ''}${routesModalRabbit.name} has delivery routes available — could we coordinate transport?`
            )
          }
        />
      )}
      {/* QR Code Share Modal */}
      {showQrModal && (
        <ProfileDialog labelId={qrTitleId} opener={qrOpener.current} onClose={() => setShowQrModal(false)} wide>
            <div className="flex items-center justify-between">
              <h2 id={qrTitleId} className="min-w-0 font-bold text-base text-[#1C241E] [overflow-wrap:anywhere]">
                <QrCode aria-hidden="true" className="mr-1 inline-block w-5 h-5 text-[#1B4332]" /> {rabbitry.name} — RabbitTree QR
              </h2>
              <button
                type="button"
                aria-label="Close QR code"
                data-profile-dialog-focus
                onClick={() => setShowQrModal(false)}
                className="shrink-0 p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <RabbitTreeQrCard
              name={rabbitry.name}
              slug={rabbitry.slug}
              rabbitreeNumber={rabbitry.rabbitreeNumber || ''}
              speciesMode={rabbitry.speciesMode}
              prefix={rabbitry.prefix}
              arbaNumber={rabbitry.arbaNumber}
              location={rabbitry.location}
              compact
            />
        </ProfileDialog>
      )}
    </div>
  );
}

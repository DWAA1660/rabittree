import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConversationMessageViewport } from '../components/ConversationMessageViewport';
import {
  ArrowLeft,
  ArrowRightLeft,
  Award,
  Camera,
  Check,
  ExternalLink,
  GitFork,
  Heart,
  ImagePlus,
  Inbox,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  Search,
  Send,
  Tag,
  Trash2,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ARBA_BREEDS,
  formatCurrency,
  formatSexLabel,
  type BreederDirectoryItem,
  type CommunityPost,
  type CommunityPostType,
  type DirectMessage,
  type MessageListingAttachment,
  type MessageThread,
  type PublicInquiry,
  type Rabbit,
  type RabbitrySettings,
} from '@rabbittree/shared';
import { apiFetch, apiUrl } from '../lib/api';
import { communityDraftKey, decodeCommunityDraft, decodeMessageDraft, EMPTY_POST, useComposerDraft, type CommunityDraft } from '../lib/communityDrafts';
import { useAuth } from '../context/AuthContext';
import { triggerNotificationsRefresh } from '../components/NotificationsMenu';
import { CommunitySafety, type SafetyTarget } from '../components/CommunitySafety';
import { ChatListingSaleAction } from '../components/ChatListingSaleAction';
import { SellTransferModal } from '../components/SellTransferModal';
import { ShowsPage } from './ShowsPage';

interface BreedGroup {
  breed: string;
  postsCount: number;
  breedersCount: number;
}

const SOCIAL_POST_TYPES: Array<Exclude<CommunityPostType, 'for_sale'>> = [
  'update',
  'litter_announcement',
  'show_win',
  'question',
  'transport',
];

const POST_TYPE_META: Record<CommunityPostType, { label: string; color: string }> = {
  update: { label: 'Barn Update', color: 'bg-stone-100 text-stone-700' },
  for_sale: { label: 'For Sale', color: 'bg-emerald-100 text-emerald-800' },
  litter_announcement: { label: 'Litter Alert', color: 'bg-pink-100 text-pink-800' },
  show_win: { label: 'Show Win', color: 'bg-amber-100 text-amber-800' },
  question: { label: 'Question', color: 'bg-blue-100 text-blue-800' },
  transport: { label: 'Transport / Train', color: 'bg-purple-100 text-purple-800' },
};

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return iso.slice(0, 10);
}

function Avatar({
  url,
  name,
  size = 'md',
}: {
  url?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}) {
  const dims =
    size === 'xs'
      ? 'w-6 h-6 text-[10px]'
      : size === 'sm'
        ? 'w-8 h-8 text-xs'
        : size === 'lg'
          ? 'w-14 h-14 text-base'
          : size === 'xl'
            ? 'w-16 h-16 text-lg'
            : 'w-10 h-10 text-xs';
  const initials = (name || 'RT').trim().slice(0, 2).toUpperCase();
  if (url) {
    return (
      <img
        src={apiUrl(url)}
        alt={name}
        className={`${dims} rounded-full object-cover border border-stone-200 bg-white shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${dims} rounded-full bg-[#EDF6F0] text-[#1B4332] border border-[#B7E4C7] font-bold flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  );
}

type CommunityTab = 'feed' | 'shows' | 'directory' | 'messages';

export function CommunityPage({ defaultTab = 'feed' }: { defaultTab?: CommunityTab }) {
  const { user } = useAuth();
  return <CommunityWorkspace key={user?.id ?? 'guest'} defaultTab={defaultTab} />;
}

type ResourcePhase = 'loading' | 'ready' | 'error';

function useCommunityResource<T>() {
  const [value, setValue] = useState<T[]>([]);
  const [phase, setPhase] = useState<ResourcePhase>('loading');
  const revision = useRef(0);

  async function load(fetchValue: () => Promise<T[]>, background = false) {
    const request = ++revision.current;
    if (!background) setPhase('loading');
    try {
      const next = await fetchValue();
      if (request !== revision.current) return;
      setValue(next);
      setPhase('ready');
    } catch {
      if (request === revision.current) setPhase('error');
    }
  }

  return { value, setValue, phase, load };
}

function CommunityResourceNotice({ phase, subject, hasResults, retry, label }: {
  phase: ResourcePhase;
  subject: string;
  hasResults: boolean;
  retry: () => void;
  label: string;
}) {
  if (phase === 'ready') return null;
  if (phase === 'loading') {
    return <p role="status" className="p-3 text-sm text-stone-600">Loading {subject}…{hasResults && ' Showing previous results.'}</p>;
  }
  return (
    <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      <p>Could not load {subject}.{hasResults && ' Showing previous results.'}</p>
      <button type="button" className="workspace-button mt-2" onClick={retry}>{label}</button>
    </div>
  );
}

function CommunityWorkspace({ defaultTab }: { defaultTab: CommunityTab }) {
  const { user, settings, setSettings } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as 'feed' | 'shows' | 'directory' | 'messages') || defaultTab;
  const [section, setSection] = useState<'feed' | 'shows' | 'directory' | 'messages'>(initialTab);

  // Feed & Breed Groups state
  const { value: posts, setValue: setPosts, phase: feedPhase, load: requestFeed } = useCommunityResource<CommunityPost>();
  const appliedFeedSearch = useRef('');
  const [feedRequestLabel, setFeedRequestLabel] = useState('community posts');
  const [breedGroups, setBreedGroups] = useState<BreedGroup[]>([]);
  const [selectedBreed, setSelectedBreed] = useState<string>('all');
  const [feedScope, setFeedScope] = useState<'all' | 'following' | 'mine'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [searchQ, setSearchQ] = useState('');
  const activeFeedFilters = useRef({ feedScope, typeFilter, selectedBreed });
  activeFeedFilters.current = { feedScope, typeFilter, selectedBreed };
  const [myRabbits, setMyRabbits] = useState<Rabbit[]>([]);

  // Quick Profile Bio / Avatar / Cover editing
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [showBioModal, setShowBioModal] = useState(false);
  const bioDialog = useRef<HTMLDialogElement>(null);
  const bioTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = bioDialog.current;
    if (showBioModal && dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [showBioModal]);
  const [bioDraft, setBioDraft] = useState('');
  const [locationDraft, setLocationDraft] = useState('');
  const [savingBio, setSavingBio] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // Composer state
  const postComposer = useComposerDraft(user ? communityDraftKey(user.id) : undefined, EMPTY_POST, decodeCommunityDraft);
  const { postType, title, body, linkedRabbitId, breedTag, photoName } = postComposer.value;
  const updatePost = (patch: Partial<CommunityDraft>) => postComposer.write({ ...postComposer.value, ...patch });
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const postingRef = useRef(false);
  const [postError, setPostError] = useState('');
  const hasPostDraft = Object.keys(EMPTY_POST).some((key) =>
    EMPTY_POST[key as keyof CommunityDraft] !== postComposer.value[key as keyof CommunityDraft]);
  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview(null);
      return;
    }
    const preview = URL.createObjectURL(photoFile);
    setPhotoPreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [photoFile]);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Comments input per post
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentSaving, setCommentSaving] = useState<Record<string, boolean>>({});
  const [commentErrors, setCommentErrors] = useState<Record<string, string>>({});
  const pendingComments = useRef(new Set<string>());
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [editingPost, setEditingPost] = useState<{
    id: string;
    postType: CommunityPostType;
    title: string;
    body: string;
    breedTag: string;
  } | null>(null);

  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [confirmDiscardEdit, setConfirmDiscardEdit] = useState(false);
  const originalEdit = useRef('');
  const editPending = useRef(false);
  const editDialog = useRef<HTMLDialogElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const [reactionSaving, setReactionSaving] = useState<Record<string, boolean>>({});
  const [reactionErrors, setReactionErrors] = useState<Record<string, string>>({});
  const pendingReactions = useRef(new Set<string>());
  const editingPostId = editingPost?.id;
  useEffect(() => {
    const dialog = editDialog.current;
    if (editingPostId && dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [editingPostId]);

  // Directory state
  const { value: directory, setValue: setDirectory, phase: directoryPhase, load: requestDirectory } = useCommunityResource<BreederDirectoryItem>();
  const appliedDirectorySearch = useRef('');
  const [directoryRequestLabel, setDirectoryRequestLabel] = useState('breeder directory');
  const [dirSearch, setDirSearch] = useState('');
  const [dirBreed, setDirBreed] = useState('all');

  // Messages & Public Inquiries state
  const [messagesBox, setMessagesBox] = useState<'dms' | 'inquiries'>(
    searchParams.get('box') === 'inquiries' ? 'inquiries' : 'dms'
  );
  const { value: threads, phase: threadsPhase, load: requestThreads } = useCommunityResource<MessageThread>();
  const { value: inquiries, setValue: setInquiries, phase: inquiriesPhase, load: requestInquiries } = useCommunityResource<PublicInquiry>();
  const activePartnerId = searchParams.get('message') || '';
  const listingMutationVersion = useRef(0);
  const attachmentVersions = useRef(new Map<string, number>());
  const activePartnerRef = useRef(activePartnerId);
  activePartnerRef.current = activePartnerId;
  const listingId = searchParams.get('rabbit') || '';
  const messageKey = user && activePartnerId ? communityDraftKey(user.id, activePartnerId, listingId || undefined) : undefined;
  const messageScopeRef = useRef(messageKey);
  messageScopeRef.current = messageKey;
  const [activePartner, setActivePartner] = useState<{
    userId: string;
    rabbitryName: string;
    slug: string;
    ownerName: string;
    location: string;
    avatarUrl?: string | null;
  } | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [communicationBlocked, setCommunicationBlocked] = useState(false);
  const [safetyTarget, setSafetyTarget] = useState<SafetyTarget | 'manage' | null>(null);
  const messageComposer = useComposerDraft(messageKey, '', decodeMessageDraft);
  const msgDraft = messageComposer.value;
  const [listingPreview, setAttachedListing] = useState<MessageListingAttachment | null>(null);
  const attachedListing = listingId && listingPreview?.id === listingId ? listingPreview : null;
  const [sending, setSending] = useState<string | undefined>();
  const sendingRef = useRef<string | undefined>(undefined);
  const [messageError, setMessageError] = useState<{ scope: string; message: string }>();
  const [listingError, setListingError] = useState('');
  const [chatTransferTarget, setChatTransferTarget] = useState<{
    rabbit: Rabbit;
    buyerName: string;
    priceCents: number | null;
  } | null>(null);

  // Stay synced whenever user clicks a Notification, Messages nav, or external Marketplace link
  useEffect(() => {
    const tabParam = searchParams.get('tab') as 'feed' | 'shows' | 'directory' | 'messages' | null;
    if (tabParam && ['feed', 'shows', 'directory', 'messages'].includes(tabParam)) {
      setSection(tabParam);
    } else {
      setSection(defaultTab);
    }
    const boxParam = searchParams.get('box');
    if (boxParam === 'inquiries') {
      setMessagesBox('inquiries');
    } else if (boxParam === 'dms' || searchParams.get('message')) {
      setMessagesBox('dms');
    }
    const draftParam = searchParams.get('draft');
    if (draftParam && messageKey) {
      // Prefilled route inquiries must not replace an existing message for this listing.
      if (!msgDraft) messageComposer.write(draftParam);
      const cleaned = new URLSearchParams(searchParams);
      cleaned.delete('draft');
      setSearchParams(cleaned, { replace: true });
    }
  }, [searchParams, messageKey, defaultTab]);

  useEffect(() => {
    setListingError('');
    setAttachedListing(null);
    if (!listingId) return;
    let current = true;
    const mutationVersion = attachmentVersions.current.get(listingId);
    apiFetch<MessageListingAttachment>(`/community/listing-preview/${encodeURIComponent(listingId)}`)
      .then((preview) => { if (current && mutationVersion === attachmentVersions.current.get(listingId)) setAttachedListing(preview); })
      .catch(() => { if (current) setListingError('Could not load the attached listing. Reopen the listing or remove the attachment to send.'); });
    return () => { current = false; };
  }, [listingId, activePartnerId]);

  function loadFeed() {
    const { feedScope, typeFilter, selectedBreed } = activeFeedFilters.current;
    const q = appliedFeedSearch.current;
    const qs = new URLSearchParams({ tab: feedScope });
    if (typeFilter !== 'all') qs.set('type', typeFilter);
    if (selectedBreed !== 'all') qs.set('breed', selectedBreed);
    if (q) qs.set('q', q);
    const filter = [feedScope === 'mine' ? 'my posts' : feedScope === 'following' ? 'following' : 'all posts'];
    if (typeFilter !== 'all') filter.push(POST_TYPE_META[typeFilter as CommunityPostType]?.label ?? typeFilter);
    if (selectedBreed !== 'all') filter.push(selectedBreed);
    if (q) filter.push(`“${q}”`);
    setFeedRequestLabel(`community posts (${filter.join(', ')})`);
    return requestFeed(() => apiFetch<CommunityPost[]>(`/community/posts?${qs.toString()}`, { offlineCache: false }));
  }

  function loadDirectory() {
    const q = appliedDirectorySearch.current;
    setDirectoryRequestLabel(q ? `breeder directory for “${q}”` : 'breeder directory');
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    return requestDirectory(() => apiFetch<BreederDirectoryItem[]>(`/community/directory${qs}`, { offlineCache: false }));
  }

  function submitDirectorySearch() {
    appliedDirectorySearch.current = dirSearch.trim();
    void loadDirectory();
  }

  function loadThreads(background = false) {
    return requestThreads(() => apiFetch<MessageThread[]>('/community/messages/threads', { offlineCache: false }), background);
  }

  function loadInquiries(background = false) {
    return requestInquiries(() => apiFetch<PublicInquiry[]>('/community/inquiries', { offlineCache: false }), background);
  }

  function loadThreadsAndInquiries(background = false) {
    return Promise.all([loadThreads(background), loadInquiries(background)]);
  }

  async function loadThreadMessages(otherUserId: string, liveOnly = false) {
    if (!otherUserId) return;
    const mutationVersion = listingMutationVersion.current;
    const res = await apiFetch<{ partner: any; messages: DirectMessage[]; communicationBlocked?: boolean }>(`/community/messages/${otherUserId}`, { offlineCache: !liveOnly });
    if (activePartnerRef.current !== otherUserId || mutationVersion !== listingMutationVersion.current) return;
    setActivePartner(res.partner);
    setMessages(res.messages);
    setCommunicationBlocked(Boolean(res.communicationBlocked));
    void loadThreadsAndInquiries().catch(() => {});
    triggerNotificationsRefresh();
  }

  useEffect(() => {
    if (section !== 'messages') return;
    const timer = window.setInterval(() => {
      if (!navigator.onLine) return;
      void loadThreadsAndInquiries(true);
      if (activePartnerId) {
        const mutationVersion = listingMutationVersion.current;
        apiFetch<{ partner: any; messages: DirectMessage[]; communicationBlocked?: boolean }>(`/community/messages/${activePartnerId}`, { offlineCache: false })
          .then((res) => {
            if (activePartnerRef.current !== activePartnerId || mutationVersion !== listingMutationVersion.current) return;
            setActivePartner(res.partner);
            setMessages(res.messages);
            setCommunicationBlocked(Boolean(res.communicationBlocked));
          })
          .catch(() => {});
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [section, activePartnerId]);

  useEffect(() => {
    apiFetch<Rabbit[]>('/rabbits').then(setMyRabbits).catch(() => {});
    void apiFetch<BreedGroup[]>('/community/breeds').then(setBreedGroups).catch(() => {});
  }, []);

  useEffect(() => {
    loadFeed();
  }, [feedScope, typeFilter, selectedBreed]);

  useEffect(() => {
    if (section === 'directory') loadDirectory();
    if (section === 'messages') {
      void loadThreadsAndInquiries().catch(() => {});
      if (activePartnerId) void loadThreadMessages(activePartnerId).catch(() => {});
    }
  }, [section, activePartnerId]);

  useEffect(() => {
    if (selectedBreed !== 'all') {
      updatePost({ breedTag: selectedBreed });
    }
  }, [selectedBreed]);

  async function handleQuickAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      const updated = await apiFetch<RabbitrySettings>('/settings/avatar', { method: 'POST', body: fd });
      setSettings(updated);
      loadFeed();
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  }

  async function handleQuickCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      const updated = await apiFetch<RabbitrySettings>('/settings/cover', { method: 'POST', body: fd });
      setSettings(updated);
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  }

  function openBioEditor(event: React.MouseEvent<HTMLButtonElement>) {
    bioTrigger.current = event.currentTarget;
    setBioDraft(settings?.bio || '');
    setLocationDraft(settings?.location || '');
    setShowBioModal(true);
  }

  function closeBioEditor() {
    bioDialog.current?.close();
    setShowBioModal(false);
    bioTrigger.current?.focus();
  }

  async function handleSaveQuickBio(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSavingBio(true);
    try {
      const updated = await apiFetch<RabbitrySettings>('/settings', {
        method: 'PUT',
        body: JSON.stringify({ ...settings, bio: bioDraft, location: locationDraft }),
      });
      setSettings(updated);
      closeBioEditor();
      loadFeed();
    } finally {
      setSavingBio(false);
    }
  }

  async function handlePublishPost(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !body.trim() || postingRef.current || (photoName && !photoFile)) return;
    setPostError('');
    if (!navigator.onLine) {
      setPostError('You’re offline. Reconnect and choose Publish Post again. Your draft has not been posted.');
      return;
    }
    postingRef.current = true;
    setPosting(true);
    try {
      const fd = new FormData();
      fd.append('postType', postType);
      fd.append('title', title);
      fd.append('body', body);
      if (linkedRabbitId) fd.append('rabbitId', linkedRabbitId);
      if (breedTag) fd.append('breedTag', breedTag);
      if (photoFile) fd.append('photo', photoFile);

      const published = await apiFetch<CommunityPost>('/community/posts', { method: 'POST', body: fd });
      if (!published?.id) throw new Error('The server did not confirm publication.');
      postComposer.clear();
      setPhotoFile(null);
      if (photoInputRef.current) photoInputRef.current.value = '';
      void loadFeed().catch(() => {});
    } catch {
      setPostError('Publication wasn’t confirmed. Check your feed before trying again. Your draft is still here.');
    } finally {
      postingRef.current = false;
      setPosting(false);
    }
  }

  async function handleLike(postId: string) {
    if (pendingReactions.current.has(postId)) return;
    pendingReactions.current.add(postId);
    setReactionSaving((current) => ({ ...current, [postId]: true }));
    setReactionErrors((current) => ({ ...current, [postId]: '' }));
    try {
      const result = await apiFetch<{ liked: boolean; likesCount: number }>(`/community/posts/${postId}/like`, { method: 'POST' });
      setPosts((previous) => previous.map((post) => (
        post.id === postId ? { ...post, likedByMe: result.liked, likesCount: result.likesCount } : post
      )));
    } catch {
      setReactionErrors((current) => ({ ...current, [postId]: 'Could not confirm the reaction. Check its current state before trying again.' }));
      // A lost response may still have reached the server; reconcile without sending another toggle.
      await loadFeed().catch(() => {});
    } finally {
      pendingReactions.current.delete(postId);
      setReactionSaving((current) => ({ ...current, [postId]: false }));
    }
  }

  async function handleAddComment(e: React.FormEvent<HTMLFormElement>, postId: string) {
    e.preventDefault();
    const draft = commentDrafts[postId] || '';
    const text = draft.trim();
    if (!text || pendingComments.current.has(postId)) return;
    const form = e.currentTarget;
    const input = form.querySelector('input');
    pendingComments.current.add(postId);
    setCommentSaving((current) => ({ ...current, [postId]: true }));
    setCommentErrors((current) => ({ ...current, [postId]: '' }));
    try {
      const comment = await apiFetch<CommunityPost['comments'][number]>(`/community/posts/${postId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: text }),
      });
      setCommentDrafts((current) => current[postId] === draft ? { ...current, [postId]: '' } : current);
      setExpandedComments((current) => ({ ...current, [postId]: true }));
      setPosts((previous) => previous.map((post) => (
        post.id === postId && !post.comments.some((existing) => existing.id === comment.id)
          ? { ...post, commentsCount: post.commentsCount + 1, comments: [...post.comments, comment] }
          : post
      )));
    } catch {
      setCommentErrors((current) => ({ ...current, [postId]: 'Could not post the comment. Your text was kept. Try again.' }));
      if (input?.isConnected && (document.activeElement === document.body || form.contains(document.activeElement))) {
        input.focus();
      }
    } finally {
      pendingComments.current.delete(postId);
      setCommentSaving((current) => ({ ...current, [postId]: false }));
    }
  }

  async function handleDeletePost(postId: string) {
    if (!confirm('Delete this post?')) return;
    await apiFetch(`/community/posts/${postId}`, { method: 'DELETE' });
    loadFeed();
  }

  function openEditPost(post: CommunityPost, trigger: HTMLButtonElement) {
    const draft = { id: post.id, postType: post.postType, title: post.title, body: post.body, breedTag: post.breedTag };
    originalEdit.current = JSON.stringify(draft);
    editTrigger.current = trigger;
    setEditError('');
    setConfirmDiscardEdit(false);
    setEditingPost(draft);
  }

  function closeEditPost() {
    editDialog.current?.close();
    setConfirmDiscardEdit(false);
    setEditingPost(null);
    if (editTrigger.current?.isConnected) editTrigger.current.focus();
  }

  function requestEditClose() {
    if (editPending.current || !editingPost) return;
    if (JSON.stringify(editingPost) !== originalEdit.current) setConfirmDiscardEdit(true);
    else closeEditPost();
  }

  async function handleSaveEditPost(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingPost || editPending.current || confirmDiscardEdit) return;
    const { id, ...changes } = editingPost;
    editPending.current = true;
    setEditSaving(true);
    setEditError('');
    try {
      await apiFetch(`/community/posts/${id}`, { method: 'PUT', body: JSON.stringify(changes) });
      closeEditPost();
      void loadFeed().catch(() => {});
    } catch {
      setEditError('Could not save this post. Your changes were kept. Try again.');
    } finally {
      editPending.current = false;
      setEditSaving(false);
    }
  }

  async function handleToggleConnect(targetUserId: string) {
    const res = await apiFetch<{ following: boolean; followersCount: number }>(
      `/community/connect/${targetUserId}`,
      { method: 'POST' }
    );
    setPosts((prev) =>
      prev.map((p) => (p.userId === targetUserId ? { ...p, isFollowingAuthor: res.following } : p))
    );
    setDirectory((prev) =>
      prev.map((d) =>
        d.userId === targetUserId
          ? { ...d, isFollowing: res.following, followersCount: res.followersCount }
          : d
      )
    );
  }

  function openMessageWith(targetUserId: string) {
    setMessagesBox('dms');
    setSection('messages');
    setSearchParams({ tab: 'messages', message: targetUserId });
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (communicationBlocked || !messageKey || !msgDraft.trim() || sendingRef.current || (listingId && !attachedListing)) return;
    const scope = messageKey;
    setMessageError(undefined);
    if (!navigator.onLine) {
      setMessageError({ scope, message: 'You’re offline. Reconnect and choose Send again.' });
      return;
    }
    sendingRef.current = scope;
    setSending(scope);
    try {
      const sent = await apiFetch<DirectMessage>('/community/messages', {
        method: 'POST',
        body: JSON.stringify({
          recipientUserId: activePartnerId,
          rabbitId: attachedListing?.id || null,
          body: msgDraft.trim(),
        }),
      });
      if (!sent?.id) throw new Error('The server did not confirm sending.');
      messageComposer.clear();
      if (messageScopeRef.current === scope) {
        setMessages((prev) => prev.some((message) => message.id === sent.id) ? prev : [...prev, sent]);
        if (listingId) {
          const cleaned = new URLSearchParams(searchParams);
          cleaned.delete('rabbit');
          setSearchParams(cleaned, { replace: true });
        }
      }
      void loadThreadsAndInquiries().catch(() => {});
      triggerNotificationsRefresh();
    } catch {
      setMessageError({ scope, message: 'Sending wasn’t confirmed. Check the conversation before trying again. Your draft is still here.' });
    } finally {
      sendingRef.current = undefined;
      setSending(undefined);
    }
  }

  function removeListing() {
    // A listing draft stays saved with that listing when returning to the conversation.
    const cleaned = new URLSearchParams(searchParams);
    cleaned.delete('rabbit');
    setSearchParams(cleaned, { replace: true });
  }

  async function handleMarkListingSoldFromChat(listing: MessageListingAttachment) {
    // This deliberate state change needs live confirmation, not a future offline replay.
    const updated = await apiFetch<Rabbit>(`/rabbits/${listing.id}`, {
      method: 'PUT',
      signal: new AbortController().signal,
      body: JSON.stringify({ status: 'sold', isPublicForSale: false }),
    });
    if (updated?.id !== listing.id || updated.status !== 'sold' || updated.isPublicForSale !== false) {
      throw new Error('The server did not confirm the sale status');
    }
    listingMutationVersion.current++;
    attachmentVersions.current.set(listing.id, listingMutationVersion.current);
    const sold = (value: MessageListingAttachment): MessageListingAttachment => (
      value.id === listing.id ? { ...value, status: 'sold', isPublicForSale: false } : value
    );
    setAttachedListing((current) => current ? sold(current) : current);
    setMessages((current) => current.map((message) => message.rabbitSummary
      ? { ...message, rabbitSummary: sold(message.rabbitSummary) } : message));
    setMyRabbits((current) => current.map((rabbit) => rabbit.id === listing.id ? updated : rabbit));
    // Refresh from the current thread, not whichever conversation started the request.
    if (activePartnerRef.current) void loadThreadMessages(activePartnerRef.current, true).catch(() => {});
    else void loadThreadsAndInquiries(true);
  }

  function handleOpenTransferFromChat(listing: MessageListingAttachment) {
    const fullRabbit = myRabbits.find((r) => r.id === listing.id);
    if (!fullRabbit) return;
    setChatTransferTarget({
      rabbit: fullRabbit,
      buyerName: activePartner?.ownerName || activePartner?.rabbitryName || '',
      priceCents: listing.priceCents,
    });
  }

  async function handleMarkInquiryRead(id: string) {
    await apiFetch(`/community/inquiries/${id}/read`, { method: 'PUT' });
    setInquiries((prev) => prev.map((inq) => (inq.id === id ? { ...inq, readAt: new Date().toISOString() } : inq)));
    triggerNotificationsRefresh();
  }

  const latestMessageListing: MessageListingAttachment | null = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].rabbitSummary) return messages[i].rabbitSummary!;
    }
    const matchingThread = threads.find((t) => t.otherUserId === activePartnerId);
    return matchingThread?.latestListing || null;
  })();
  const pinnedChatListing = attachedListing || latestMessageListing;

  const dmUnread = threads.reduce((acc, t) => acc + t.unreadCount, 0);
  const inquiryUnread = inquiries.filter((i) => !i.readAt).length;
  const totalUnread = dmUnread + inquiryUnread;

  const filteredDirectory = directory.filter((item) => {
    if (dirBreed !== 'all' && !item.breeds.some((b) => b.trim().toLowerCase() === dirBreed.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header + Main Section Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">{defaultTab === 'messages' ? 'Messages' : 'Community'}</h1>
          <button type="button" className="workspace-button mt-2" onClick={() => setSafetyTarget('manage')}>Community safety</button>
          {safetyTarget && <CommunitySafety target={safetyTarget} onClose={() => setSafetyTarget(null)} onChanged={() => {
            void loadFeed().catch(() => {});
            void loadThreadsAndInquiries().catch(() => {});
            if (activePartnerId) void loadThreadMessages(activePartnerId).catch(() => {});
            triggerNotificationsRefresh();
          }} />}
          <p className="text-sm text-stone-600">
            Profiles, Breed Groups, barn updates, breeder connections, and messaging. Looking to buy or list rabbits? Visit the{' '}
            <Link to="/marketplace" className="font-bold text-[#1B4332] hover:underline">
              For-Sale Marketplace →
            </Link>
          </p>
        </div>

        <div className="grid grid-cols-2 sm:inline-flex bg-white rounded-xl border border-[#E5E2D8] p-1 w-full sm:w-auto sm:self-start gap-1">
          <button
            onClick={() => { setSection('feed'); setSearchParams({ tab: 'feed' }); }}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer text-center ${
              section === 'feed' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            Barn Feed
          </button>
          <button
            onClick={() => { setSection('shows'); setSearchParams({ tab: 'shows' }); }}
            className={`inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              section === 'shows' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <Award className="w-3.5 h-3.5" /> Shows
          </button>
          <button
            onClick={() => { setSection('directory'); setSearchParams({ tab: 'directory' }); }}
            className={`inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              section === 'directory' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Breeders
          </button>
          <button
            onClick={() => { setSection('messages'); setSearchParams({ tab: 'messages' }); }}
            className={`inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              section === 'messages' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" /> Messages
            {totalUnread > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-amber-400 text-[#1C241E] text-[10px] font-extrabold">
                {totalUnread}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* SECTION: SHOWS & LEGS */}
      {section === 'shows' && <ShowsPage embedded />}

      {/* SECTION 1: BARN FEED + SOCIAL PROFILE CARD + BREED GROUPS */}
      {section === 'feed' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Rail: My Social Profile Card + Breed Groups Selector */}
          <aside className="lg:col-span-3 min-w-0 space-y-4">
            {/* My Social Profile Card */}
            {settings && (
              <div className="bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden shadow-2xs">
                {/* Cover Banner */}
                <div
                  className="h-20 relative bg-gradient-to-r from-[#1B4332] via-[#2D6A4F] to-[#40916C] bg-cover bg-center"
                  style={settings.coverUrl ? { backgroundImage: `url(${apiUrl(settings.coverUrl)})` } : undefined}
                >
                  <button
                    type="button"
                    onClick={() => coverInputRef.current?.click()}
                    disabled={uploadingCover}
                    title="Upload cover banner"
                    className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/45 hover:bg-black/65 text-white text-[10px] font-semibold backdrop-blur-xs cursor-pointer"
                  >
                    <ImagePlus className="w-3 h-3" /> {uploadingCover ? '...' : 'Cover'}
                  </button>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleQuickCoverUpload}
                  />
                </div>

                {/* Avatar & Info */}
                <div className="px-4 pb-4">
                  <div className="flex items-end justify-between -mt-8 mb-2.5">
                    <div className="relative">
                      <div className="rounded-full ring-4 ring-white bg-white">
                        <Avatar url={settings.avatarUrl} name={settings.name} size="xl" />
                      </div>
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        disabled={uploadingAvatar}
                        title="Upload profile picture"
                        className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-[#1B4332] hover:bg-[#2D6A4F] text-white flex items-center justify-center ring-2 ring-white shadow cursor-pointer"
                      >
                        <Camera className="w-3 h-3" />
                      </button>
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleQuickAvatarUpload}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={openBioEditor}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 hover:bg-stone-50 text-[11px] font-semibold text-stone-700 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" /> Edit Bio
                    </button>
                  </div>

                  <Link
                    to={`/r/${settings.slug}`}
                    className="font-bold text-sm text-[#1C241E] hover:text-[#1B4332] hover:underline block truncate"
                  >
                    {settings.name}
                  </Link>
                  <div className="text-[11px] text-stone-500 flex flex-wrap items-center gap-1 mt-0.5">
                    <span>{settings.ownerName}</span>
                    {settings.location && (
                      <span className="inline-flex items-center gap-0.5">
                        • <MapPin className="w-2.5 h-2.5" /> {settings.location}
                      </span>
                    )}
                  </div>

                  {settings.bio ? (
                    <p className="text-xs text-stone-600 mt-2 leading-relaxed line-clamp-3">{settings.bio}</p>
                  ) : (
                    <button
                      type="button"
                      onClick={openBioEditor}
                      className="mt-2 text-xs text-[#1B4332] font-semibold hover:underline cursor-pointer"
                    >
                      + Add your rabbitry bio
                    </button>
                  )}

                  <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between text-[11px]">
                    <Link
                      to={`/r/${settings.slug}`}
                      className="inline-flex items-center gap-1 font-bold text-[#1B4332] hover:underline"
                    >
                      View Public Profile <ExternalLink className="w-3 h-3" />
                    </Link>
                    <Link to="/settings" className="text-stone-500 hover:text-stone-800 font-medium">
                      Settings
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* Breed Groups Card */}
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-sm text-[#1C241E] flex items-center gap-1.5">
                  <Tag className="w-4 h-4 text-[#1B4332]" /> Breed Groups
                </h2>
                {selectedBreed !== 'all' && (
                  <button
                    onClick={() => setSelectedBreed('all')}
                    className="text-[11px] font-semibold text-[#1B4332] hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              <select
                value={selectedBreed}
                onChange={(e) => setSelectedBreed(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold bg-white"
              >
                <option value="all">🌐 All Breeds (Everyone)</option>
                {ARBA_BREEDS.map((b) => (
                  <option key={b} value={b}>
                    🐇 {b}
                  </option>
                ))}
              </select>

              <div className="space-y-1 pt-1">
                <button
                  onClick={() => setSelectedBreed('all')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition ${
                    selectedBreed === 'all'
                      ? 'bg-[#1B4332] text-white'
                      : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <span>All Breeds Feed</span>
                  <span className="opacity-80">All</span>
                </button>

                {breedGroups.map((g) => (
                  <button
                    key={g.breed}
                    onClick={() => setSelectedBreed(g.breed)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition ${
                      selectedBreed.toLowerCase() === g.breed.toLowerCase()
                        ? 'bg-[#1B4332] text-white'
                        : 'text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <span className="truncate">{g.breed}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                        selectedBreed.toLowerCase() === g.breed.toLowerCase()
                          ? 'bg-white/20 text-white'
                          : 'bg-stone-100 text-stone-600'
                      }`}
                    >
                      {g.postsCount}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Main Column: Composer + Filters + Posts */}
          <div className="lg:col-span-9 min-w-0 space-y-5">
            {selectedBreed !== 'all' && (
              <div className="rounded-2xl bg-[#1B4332] text-white px-5 py-3.5 flex items-center justify-between">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#B7E4C7] font-bold">
                    Breed Group Channel
                  </div>
                  <div className="text-lg font-bold">{selectedBreed} Breeders</div>
                </div>
                <button
                  onClick={() => setSelectedBreed('all')}
                  className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/20 text-xs font-semibold cursor-pointer"
                >
                  Back to All Breeds
                </button>
              </div>
            )}

            {/* Post Composer */}
            <form onSubmit={handlePublishPost} className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
              <fieldset disabled={posting} className="min-w-0 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 max-w-full items-start gap-2.5">
                  <Avatar url={settings?.avatarUrl} name={settings?.name || 'RT'} size="sm" />
                  <div className="min-w-0 font-bold text-sm text-[#1C241E] [overflow-wrap:anywhere]">
                    Post as <span className="text-[#1B4332]">{settings?.name || 'Your Rabbitry'}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SOCIAL_POST_TYPES.map((pt) => (
                    <button
                      type="button"
                      key={pt}
                      onClick={() => updatePost({ postType: pt })}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition ${
                        postType === pt
                          ? 'bg-[#1B4332] text-white'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      {POST_TYPE_META[pt].label}
                    </button>
                  ))}
                </div>
              </div>

              <input
                value={title}
                onChange={(e) => updatePost({ title: e.target.value })}
                placeholder="Headline (optional — e.g. 6 New Zealand kits born, Show transport to Ohio...)"
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />

              <textarea
                rows={3}
                required
                value={body}
                onChange={(e) => updatePost({ body: e.target.value })}
                placeholder="Share a barn update, litter news, show win, or ask fellow breeders a question..."
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />

              {photoName && !photoFile && (
                <p role="status" className="text-sm text-amber-900">
                  Reselect the photo ({photoName}) to publish this draft, or
                  {' '}<button type="button" className="underline" onClick={() => updatePost({ photoName: '' })}>remove it from the draft</button>.
                </p>
              )}
              {photoPreview && (
                <div className="relative inline-block">
                  <img src={photoPreview} alt="Upload preview" className="h-32 rounded-xl border border-stone-200 object-cover" />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => {
                      setPhotoFile(null);
                      updatePost({ photoName: '' });
                      if (photoInputRef.current) photoInputRef.current.value = '';
                    }}
                    className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" /> Photo
                  </button>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (f.size > 8 * 1024 * 1024) {
                        setPostError('Choose a photo smaller than 8 MB. Your draft is unchanged.');
                        e.target.value = '';
                        return;
                      }
                      setPostError('');
                      setPhotoFile(f);
                      updatePost({ photoName: f.name });
                    }}
                  />

                  <select
                    value={breedTag}
                    onChange={(e) => updatePost({ breedTag: e.target.value })}
                    className="max-w-full min-w-0 px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs bg-white font-medium"
                  >
                    <option value="">All Breeds (General)</option>
                    {ARBA_BREEDS.map((b) => (
                      <option key={b} value={b}>
                        Breed Group: {b}
                      </option>
                    ))}
                  </select>

                  <select
                    value={linkedRabbitId}
                    onChange={(e) => {
                      const id = e.target.value;
                      const rab = myRabbits.find((r) => r.id === id);
                      updatePost({ linkedRabbitId: id, breedTag: breedTag || rab?.breed || '' });
                    }}
                    className="max-w-full min-w-0 px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs bg-white font-medium"
                  >
                    <option value="">Attach Rabbit Card (optional)</option>
                    {myRabbits.map((r) => (
                      <option key={r.id} value={r.id}>
                        🐇 {r.name} ({r.breed || r.variety || r.tattoo})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={posting || !body.trim() || (!!photoName && !photoFile)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" /> {posting ? (photoFile ? 'Uploading and publishing…' : 'Publishing…') : postError ? 'Retry Publish' : 'Publish Post'}
                </button>
              </div>
              {postError && <p role="alert" className="text-sm text-rose-700">{postError}</p>}
              {hasPostDraft && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
                  <p role="status">{postComposer.persisted
                    ? (photoFile ? 'Draft text saved on this device. A reopened draft may need the photo again.' : 'Draft saved on this device. Not posted.')
                    : 'This device could not save your draft. Keep this page open.'}</p>
                  <button type="button" className="underline" onClick={() => {
                    if (!window.confirm('Discard this unsent post draft?')) return;
                    postComposer.clear(true);
                    setPhotoFile(null);
                    setPostError('');
                    if (photoInputRef.current) photoInputRef.current.value = '';
                  }}>Discard draft</button>
                </div>
              )}
              </fieldset>
            </form>

            {/* Feed Filter Bar */}
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3 flex flex-wrap items-center gap-2.5">
              <div className="inline-flex bg-stone-100 rounded-xl p-0.5">
                {[
                  { id: 'all', label: 'All Rabbitries' },
                  { id: 'following', label: 'Following' },
                  { id: 'mine', label: 'My Posts' },
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setFeedScope(t.id as any)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      feedScope === t.id ? 'bg-white text-[#1B4332] shadow-2xs' : 'text-stone-600'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-stone-200 text-xs font-medium bg-white"
              >
                <option value="all">All Social Posts</option>
                {SOCIAL_POST_TYPES.map((pt) => (
                  <option key={pt} value={pt}>
                    {POST_TYPE_META[pt].label}
                  </option>
                ))}
              </select>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  appliedFeedSearch.current = searchQ.trim();
                  void loadFeed();
                }}
                className="w-full sm:flex-1 sm:min-w-[180px] relative"
              >
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search posts, breeds, cities..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-stone-200 text-xs"
                />
              </form>
            </div>

            {/* Posts List */}
            <CommunityResourceNotice phase={feedPhase} subject={feedRequestLabel} hasResults={posts.length > 0} retry={() => void loadFeed()} label="Retry feed" />
            {posts.length === 0 ? feedPhase === 'ready' && (
              <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center space-y-2">
                <p className="font-semibold text-stone-700">
                  No posts in {selectedBreed === 'all' ? 'this feed' : `the ${selectedBreed} group`} yet.
                </p>
                <p className="text-xs text-stone-500">
                  Publish the first update above or switch to All Breeds to see posts from across RabbitTree!
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {posts.map((post) => {
                  const isMine = post.userId === user?.id;
                  const meta = POST_TYPE_META[post.postType] || POST_TYPE_META.update;
                  const showComments = expandedComments[post.id] || post.comments.length <= 2;

                  return (
                    <article key={post.id} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3.5">
                      {/* Author Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <Link to={`/r/${post.authorSlug}`} className="shrink-0 mt-0.5">
                            <Avatar url={post.authorAvatarUrl} name={post.authorRabbitryName} size="md" />
                          </Link>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                to={`/r/${post.authorSlug}`}
                                className="font-bold text-sm text-[#1C241E] hover:text-[#1B4332] hover:underline truncate"
                              >
                                {post.authorRabbitryName}
                              </Link>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meta.color}`}>
                                {meta.label}
                              </span>
                              {post.breedTag && (
                                <button
                                  onClick={() => setSelectedBreed(post.breedTag)}
                                  className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332] hover:bg-[#D8F3DC] cursor-pointer"
                                >
                                  #{post.breedTag}
                                </button>
                              )}
                            </div>
                            <div className="text-[11px] text-stone-500 flex flex-wrap items-center gap-1.5">
                              <span>{post.authorOwnerName}</span>
                              {post.locationTag && (
                                <span className="inline-flex items-center gap-0.5">
                                  • <MapPin className="w-3 h-3" /> {post.locationTag}
                                </span>
                              )}
                              <span>• {timeAgo(post.createdAt)}</span>
                            </div>
                            {post.authorBio && (
                              <div className="text-[11px] text-stone-500 italic truncate max-w-md mt-0.5">
                                {post.authorBio}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isMine ? (
                            <>
                              <button
                                onClick={() => handleToggleConnect(post.userId)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                                  post.isFollowingAuthor
                                    ? 'bg-[#EDF6F0] text-[#1B4332]'
                                    : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                                }`}
                              >
                                {post.isFollowingAuthor ? (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5" /> Connected
                                  </>
                                ) : (
                                  <>
                                    <UserPlus className="w-3.5 h-3.5" /> Connect
                                  </>
                                )}
                              </button>
                              <button
                                onClick={() => openMessageWith(post.userId)}
                                className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 cursor-pointer"
                                title="Message rabbitry"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </button>
                              <button type="button" className="workspace-button" aria-label={`Safety controls for ${post.authorRabbitryName}'s post`}
                                onClick={() => setSafetyTarget({ kind: 'post', targetId: post.id, userId: post.userId, name: post.authorRabbitryName })}>Safety</button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                aria-label="Edit post"
                                onClick={(event) => openEditPost(post, event.currentTarget)}
                                className="p-1.5 rounded-lg text-stone-400 hover:text-[#1B4332] hover:bg-stone-100 cursor-pointer"
                                title="Edit post"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDeletePost(post.id)}
                                className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                title="Delete post"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Content */}
                      <div className="space-y-1.5">
                        {post.title && <h3 className="font-bold text-base text-[#1C241E]">{post.title}</h3>}
                        <p className="text-sm text-stone-700 whitespace-pre-wrap leading-relaxed">{post.body}</p>
                      </div>

                      {post.photoUrl && (
                        <img
                          src={apiUrl(post.photoUrl)}
                          alt={post.title || 'Post photo'}
                          className="rounded-2xl max-h-96 w-full object-cover border border-stone-200"
                        />
                      )}

                      {/* Attached Rabbit Card */}
                      {post.rabbitSummary && (
                        <div className="rounded-xl border border-[#B7E4C7] bg-[#EDF6F0]/60 p-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-12 h-12 rounded-xl bg-white border border-stone-200 overflow-hidden shrink-0 flex items-center justify-center">
                              {post.rabbitSummary.photoUrl ? (
                                <img
                                  src={apiUrl(post.rabbitSummary.photoUrl)}
                                  alt={post.rabbitSummary.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <span className="text-xl">🐇</span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-[#1C241E] truncate">
                                {post.rabbitSummary.prefix ? `${post.rabbitSummary.prefix} ` : ''}
                                {post.rabbitSummary.name}
                              </div>
                              <div className="text-xs text-stone-600 truncate">
                                {post.rabbitSummary.breed} • {post.rabbitSummary.variety || '—'} •{' '}
                                <span className="capitalize">{post.rabbitSummary.sex}</span>
                                {post.rabbitSummary.priceCents
                                  ? ` • ${formatCurrency(post.rabbitSummary.priceCents, settings?.currency)}`
                                  : ''}
                              </div>
                            </div>
                          </div>
                          <Link
                            to={`/p/${post.rabbitSummary.shareToken}`}
                            target="_blank"
                            className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#B7E4C7] text-[#1B4332] text-xs font-bold hover:bg-[#D8F3DC]"
                          >
                            <GitFork className="w-3.5 h-3.5" /> Pedigree
                          </Link>
                        </div>
                      )}

                      {/* Like & Comment Action Bar */}
                      <div className="pt-2 border-t border-stone-100 flex items-center gap-4 text-xs">
                        <button
                          type="button"
                          aria-label={`Like post, ${post.likesCount} ${post.likesCount === 1 ? 'like' : 'likes'}`}
                          aria-pressed={Boolean(post.likedByMe)}
                          aria-disabled={Boolean(reactionSaving[post.id])}
                          aria-describedby={reactionErrors[post.id] ? `reaction-error-${post.id}` : undefined}
                          onClick={() => void handleLike(post.id)}
                          className={`inline-flex items-center gap-1.5 font-semibold cursor-pointer ${
                            post.likedByMe ? 'text-rose-600' : 'text-stone-500 hover:text-rose-600'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${post.likedByMe ? 'fill-rose-600' : ''}`} />
                          {post.likesCount} {post.likesCount === 1 ? 'Like' : 'Likes'}
                        </button>
                        <button
                          onClick={() =>
                            setExpandedComments((ex) => ({ ...ex, [post.id]: !showComments }))
                          }
                          className="inline-flex items-center gap-1.5 font-semibold text-stone-500 hover:text-[#1B4332] cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                          {post.commentsCount} {post.commentsCount === 1 ? 'Comment' : 'Comments'}
                        </button>
                      </div>

                      {reactionSaving[post.id] && <p role="status" className="text-xs text-stone-600">Updating reaction…</p>}
                      {reactionErrors[post.id] && <p id={`reaction-error-${post.id}`} role="alert" className="text-xs text-amber-900">{reactionErrors[post.id]}</p>}

                      {/* Comments Thread */}
                      {showComments && (
                        <div className="space-y-2 pt-1">
                          {post.comments.map((c) => (
                            <div key={c.id} className="flex items-start gap-2 rounded-xl bg-stone-50 px-3 py-2 text-xs">
                              <Link to={`/r/${c.authorSlug}`} className="shrink-0 mt-0.5">
                                <Avatar url={c.authorAvatarUrl} name={c.authorRabbitryName} size="xs" />
                              </Link>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <Link
                                    to={`/r/${c.authorSlug}`}
                                    className="font-bold text-[#1C241E] hover:underline truncate"
                                  >
                                    {c.authorRabbitryName}
                                  </Link>
                                  <span className="text-[10px] text-stone-400 shrink-0">{timeAgo(c.createdAt)}</span>
                                </div>
                                <p className="text-stone-700 mt-0.5 [overflow-wrap:anywhere]">{c.body}</p>
                              </div>
                            </div>
                          ))}

                          <form onSubmit={(e) => handleAddComment(e, post.id)} aria-busy={Boolean(commentSaving[post.id])} className="flex flex-wrap items-center gap-2 pt-1">
                            <Avatar url={settings?.avatarUrl} name={settings?.name || 'RT'} size="xs" />
                            <input
                              value={commentDrafts[post.id] || ''}
                              onChange={(e) =>
                                setCommentDrafts((d) => ({ ...d, [post.id]: e.target.value }))
                              }
                              placeholder="Write a comment..."
                              aria-label="Write a comment"
                              readOnly={Boolean(commentSaving[post.id])}
                              aria-describedby={commentErrors[post.id] ? `comment-error-${post.id}` : undefined}
                              className="min-w-0 flex-[1_1_7rem] px-3 py-1.5 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                            />
                            <button
                              type="submit"
                              disabled={Boolean(commentSaving[post.id])}
                              className="min-w-0 max-w-full px-3 py-1.5 rounded-xl bg-stone-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 [overflow-wrap:anywhere]"
                            >
                              {commentSaving[post.id] ? 'Posting…' : 'Reply'}
                            </button>
                          </form>
                          {commentSaving[post.id] && <p role="status" className="text-xs text-stone-600">Posting comment…</p>}
                          {commentErrors[post.id] && <p id={`comment-error-${post.id}`} role="alert" className="text-xs text-amber-900">{commentErrors[post.id]}</p>}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: BREEDER DIRECTORY & SOCIAL PROFILE CARDS */}
      {section === 'directory' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 flex flex-wrap gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitDirectorySearch();
              }}
              className="w-full sm:flex-1 sm:min-w-[200px] relative"
            >
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Search rabbitry/caviary, RabbitTree # (RT-...), owner, city, breed..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 text-sm"
              />
            </form>
            <select
              value={dirBreed}
              onChange={(e) => setDirBreed(e.target.value)}
              className="px-3 py-2 rounded-xl border border-stone-200 text-sm bg-white"
            >
              <option value="all">All Breeds Raised</option>
              {ARBA_BREEDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <button
              onClick={submitDirectorySearch}
              className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
            >
              Search
            </button>
          </div>

          <CommunityResourceNotice phase={directoryPhase} subject={directoryRequestLabel} hasResults={filteredDirectory.length > 0} retry={() => void loadDirectory()} label="Retry directory" />
          {directoryPhase === 'ready' && filteredDirectory.length === 0 && <p role="status" className="p-4 text-sm text-stone-600">No breeders match this search.</p>}
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDirectory.map((item) => (
              <div
                key={item.userId}
                className="bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden flex flex-col justify-between shadow-2xs"
              >
                <div>
                  {/* Card Cover Banner */}
                  <div
                    className="h-20 bg-gradient-to-r from-[#1B4332] via-[#2D6A4F] to-[#40916C] bg-cover bg-center relative"
                    style={item.coverUrl ? { backgroundImage: `url(${apiUrl(item.coverUrl)})` } : undefined}
                  >
                    {item.isMe && (
                      <span className="absolute top-2.5 right-2.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/90 text-[#1B4332]">
                        You
                      </span>
                    )}
                  </div>

                  {/* Overlapping Avatar + Info */}
                  <div className="px-5 pb-4">
                    <div className="-mt-7 mb-2.5 inline-block rounded-full ring-4 ring-white bg-white">
                      <Link to={`/r/${item.slug}`}>
                        <Avatar url={item.avatarUrl} name={item.rabbitryName} size="lg" />
                      </Link>
                    </div>

                    <Link
                      to={`/r/${item.slug}`}
                      className="font-bold text-base text-[#1C241E] hover:text-[#1B4332] hover:underline block truncate"
                    >
                      {item.speciesMode === 'cavies' ? '🐹 ' : ''}{item.rabbitryName}
                    </Link>
                    {item.rabbitreeNumber && (
                      <Link
                        to={`/rt/${item.rabbitreeNumber}`}
                        className="inline-block mt-0.5 mb-1 px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332] font-mono text-[10px] font-extrabold tracking-wider hover:bg-[#D8F3DC]"
                      >
                        {item.rabbitreeNumber}
                      </Link>
                    )}
                    <div className="text-xs text-stone-500 flex flex-wrap items-center gap-1">
                      <span>{item.ownerName}</span>
                      {item.location && (
                        <span className="inline-flex items-center gap-0.5">
                          • <MapPin className="w-3 h-3" /> {item.location}
                        </span>
                      )}
                    </div>

                    {item.bio && <p className="text-xs text-stone-600 line-clamp-2 mt-2 leading-relaxed">{item.bio}</p>}

                    {item.breeds.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-2.5">
                        {item.breeds.map((b) => (
                          <span key={b} className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                            {b}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="text-[11px] text-stone-500 flex gap-3 pt-2.5">
                      <span><strong>{item.followersCount}</strong> followers</span>
                      <span><strong>{item.postsCount}</strong> posts</span>
                      <span><strong>{item.forSaleCount}</strong> for sale</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 px-5 py-3 border-t border-stone-100 bg-stone-50/50">
                  {!item.isMe && (
                    <>
                      <button
                        onClick={() => handleToggleConnect(item.userId)}
                        className={`flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                          item.isFollowing
                            ? 'bg-[#EDF6F0] text-[#1B4332]'
                            : 'bg-[#1B4332] text-white hover:bg-[#2D6A4F]'
                        }`}
                      >
                        {item.isFollowing ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5" /> Connected
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3.5 h-3.5" /> Connect
                          </>
                        )}
                      </button>
                      <button
                        onClick={() => openMessageWith(item.userId)}
                        className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold hover:bg-stone-50 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Message
                      </button>
                    </>
                  )}
                  <Link
                    to={`/r/${item.slug}`}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs font-semibold text-stone-600 hover:bg-stone-50"
                  >
                    Profile <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 3: DIRECT MESSAGES & PUBLIC PROFILE INQUIRIES */}
      {section === 'messages' && (
        <div className="space-y-4">
          {/* Sub-switcher: Direct messages vs Profile inquiries */}
          <div className="inline-flex bg-white rounded-xl border border-[#E5E2D8] p-1">
            <button
              onClick={() => setMessagesBox('dms')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                messagesBox === 'dms' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" /> Direct messages
              {dmUnread > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-[#1C241E] text-[10px] font-extrabold">
                  {dmUnread}
                </span>
              )}
            </button>
            <button
              onClick={() => setMessagesBox('inquiries')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                messagesBox === 'inquiries' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              <Inbox className="w-3.5 h-3.5" /> Profile inquiries
              {inquiryUnread > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-[#1C241E] text-[10px] font-extrabold">
                  {inquiryUnread}
                </span>
              )}
            </button>
          </div>

          {messagesBox === 'dms' && <CommunityResourceNotice phase={threadsPhase} subject="direct messages" hasResults={threads.length > 0} retry={() => void loadThreads()} label="Retry direct messages" />}
          {messagesBox === 'inquiries' && <CommunityResourceNotice phase={inquiriesPhase} subject="public inquiries" hasResults={inquiries.length > 0} retry={() => void loadInquiries()} label="Retry public inquiries" />}
          {messagesBox === 'dms' ? (
            <div className="grid md:grid-cols-12 gap-4 bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden min-h-[460px]">
              {/* Threads List */}
              <div className={`md:col-span-4 md:border-r border-stone-200 divide-y divide-stone-100 ${activePartnerId ? 'hidden md:block' : ''}`}>
                <div className="p-4 font-bold text-sm text-[#1C241E] bg-stone-50">Conversations</div>
                {threads.length === 0 ? threadsPhase === 'ready' && (
                  <div className="p-6 text-center text-xs text-stone-500">
                    No direct messages yet. Visit the <strong>Breeders</strong> tab or any public profile to start a conversation!
                  </div>
                ) : (
                  threads.map((t) => (
                    <button
                      key={t.otherUserId}
                      onClick={() => {
                        setSearchParams({ tab: 'messages', message: t.otherUserId });
                      }}
                      className={`w-full text-left p-3.5 hover:bg-stone-50 cursor-pointer transition flex items-start gap-3 ${
                        activePartnerId === t.otherUserId ? 'bg-[#EDF6F0]' : ''
                      }`}
                    >
                      <Avatar url={t.avatarUrl} name={t.rabbitryName} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-[#1C241E] truncate">{t.rabbitryName}</span>
                          {t.unreadCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                              {t.unreadCount}
                            </span>
                          )}
                        </div>
                        {t.latestListing && (
                          <div className="mt-0.5 inline-flex items-center gap-1.5 max-w-full text-[11px] font-semibold text-[#1B4332] bg-white/80 border border-[#B7E4C7] rounded-md px-1.5 py-0.5">
                            <span className="truncate">
                              {t.latestListing.species === 'cavy' ? '🐹' : '🐇'}{' '}
                              {t.latestListing.prefix ? `${t.latestListing.prefix} ` : ''}{t.latestListing.name}
                            </span>
                            {t.latestListing.priceCents !== null && (
                              <span className="text-emerald-700 font-bold shrink-0">
                                {formatCurrency(t.latestListing.priceCents, t.latestListing.currency)}
                              </span>
                            )}
                            {t.latestListing.status === 'sold' && (
                              <span className="text-[9px] uppercase font-extrabold px-1 rounded bg-stone-200 text-stone-700 shrink-0">
                                Sold
                              </span>
                            )}
                          </div>
                        )}
                        <div className="text-xs text-stone-500 truncate mt-0.5">{t.lastMessage}</div>
                      </div>
                    </button>
                  ))
                )}
              </div>

              {/* Active Chat */}
              <div className={`md:col-span-8 min-w-0 flex-col ${activePartnerId ? 'flex' : 'hidden md:flex'}`}>
                {activePartnerId && (
                  <button type="button" className="md:hidden self-start workspace-button m-3" onClick={() => {
                    setActivePartner(null);
                    setSearchParams({ tab: 'messages' });
                  }}>
                    <ArrowLeft size={16} /> Conversations
                  </button>
                )}
                {activePartner?.userId === activePartnerId ? (
                  <>
                    <div className="p-4 border-b border-stone-200 flex items-center gap-3 bg-stone-50">
                      <Link to={`/r/${activePartner.slug}`}>
                        <Avatar url={activePartner.avatarUrl} name={activePartner.rabbitryName} size="md" />
                      </Link>
                      <div>
                        <Link to={`/r/${activePartner.slug}`} className="font-bold text-sm text-[#1C241E] hover:underline">
                          {activePartner.rabbitryName}
                        </Link>
                        <div className="text-xs text-stone-500">
                          {activePartner.ownerName} {activePartner.location ? `• ${activePartner.location}` : ''}
                        </div>
                      </div>
                      <button type="button" className="workspace-button ml-auto" aria-label="Conversation safety controls"
                        onClick={() => setSafetyTarget({ kind: 'conversation', targetId: activePartnerId, userId: activePartnerId, name: activePartner.rabbitryName })}>Safety</button>
                    </div>

                    {/* Pinned Marketplace Listing Context Banner (Facebook Marketplace style!) */}
                    {pinnedChatListing && (
                      <div className="px-4 py-3 bg-[#EDF6F0]/60 border-b border-[#B7E4C7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 h-12 rounded-xl bg-white border border-stone-200 overflow-hidden flex items-center justify-center shrink-0">
                            {pinnedChatListing.photoUrl ? (
                              <img
                                src={apiUrl(pinnedChatListing.photoUrl)}
                                alt={pinnedChatListing.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-2xl">{pinnedChatListing.species === 'cavy' ? '🐹' : '🐇'}</span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-sm text-[#1C241E] truncate">
                                {pinnedChatListing.prefix ? `${pinnedChatListing.prefix} ` : ''}{pinnedChatListing.name}
                              </span>
                              <span className="text-xs font-extrabold text-[#1B4332]">
                                {pinnedChatListing.priceCents !== null
                                  ? formatCurrency(pinnedChatListing.priceCents, pinnedChatListing.currency)
                                  : 'Contact for Price'}
                              </span>
                              <span
                                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                  pinnedChatListing.status === 'sold'
                                    ? 'bg-stone-200 text-stone-700'
                                    : pinnedChatListing.status === 'for_sale' || pinnedChatListing.isPublicForSale
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-stone-100 text-stone-600'
                                }`}
                              >
                                {pinnedChatListing.status === 'sold' ? 'Sold' : 'Available'}
                              </span>
                            </div>
                            <div className="text-[11px] text-stone-600 truncate">
                              {pinnedChatListing.breed || 'Rabbit'} • {pinnedChatListing.variety || 'Unspecified'} •{' '}
                              {formatSexLabel(pinnedChatListing.sex, pinnedChatListing.species)}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {pinnedChatListing.userId === user?.id ? (
                            <>
                              {pinnedChatListing.status !== 'sold' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenTransferFromChat(pinnedChatListing)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-[11px] font-bold cursor-pointer"
                                  >
                                    <ArrowRightLeft className="w-3 h-3" /> Sell &amp; Transfer
                                  </button>
                                  <ChatListingSaleAction
                                    key={pinnedChatListing.id}
                                    listingName={[pinnedChatListing.prefix, pinnedChatListing.name].filter(Boolean).join(' ') || 'Unnamed animal'}
                                    onConfirm={() => handleMarkListingSoldFromChat(pinnedChatListing)}
                                  />
                                </>
                              )}
                              <Link
                                to={`/deliveries?${new URLSearchParams({ newHandoff: '1', rabbitId: pinnedChatListing.id, buyer: activePartner.ownerName || activePartner.rabbitryName })}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-[11px] font-semibold"
                              >
                                <Truck className="w-3 h-3" /> Schedule handoff
                              </Link>
                              <Link
                                to={`/rabbits/${pinnedChatListing.id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-[#1B4332] text-[11px] font-semibold"
                              >
                                Profile
                              </Link>
                            </>
                          ) : (
                            <>
                              {pinnedChatListing.isPedigreePublic && (
                                <Link
                                  to={`/p/${pinnedChatListing.shareToken}`}
                                  target="_blank"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-[#B7E4C7] hover:bg-[#D8F3DC] text-[#1B4332] text-[11px] font-bold"
                                >
                                  <GitFork className="w-3 h-3" /> 8-Gen Pedigree
                                </Link>
                              )}
                              <Link
                                to={`/r/${activePartner.slug}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-[11px] font-semibold"
                              >
                                Showcase
                              </Link>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    <ConversationMessageViewport key={activePartnerId} messageIds={messages.map((message) => message.id)} label={`Messages with ${activePartner.rabbitryName}`}>
                      {messages.length === 0 ? (
                        <div className="text-center text-xs text-stone-400 py-8">
                          Start the conversation with {activePartner.rabbitryName}!
                        </div>
                      ) : (
                        messages.map((m) => {
                          const isMe = m.senderUserId === user?.id;
                          return (
                            <div key={m.id} data-conversation-message-id={m.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                              <div
                                className={`min-w-0 max-w-[82%] px-3.5 py-2.5 rounded-2xl text-sm space-y-2 ${
                                  isMe
                                    ? 'bg-[#1B4332] text-white rounded-br-sm'
                                    : 'bg-stone-100 text-[#1C241E] rounded-bl-sm'
                                }`}
                              >
                                {m.rabbitSummary && (
                                  <div
                                    className={`rounded-xl p-2 flex items-center gap-2.5 border ${
                                      isMe
                                        ? 'bg-white/10 border-white/20 text-white'
                                        : 'bg-white border-stone-200 text-[#1C241E]'
                                    }`}
                                  >
                                    <div className="w-10 h-10 rounded-lg bg-stone-100 overflow-hidden flex items-center justify-center shrink-0">
                                      {m.rabbitSummary.photoUrl ? (
                                        <img
                                          src={apiUrl(m.rabbitSummary.photoUrl)}
                                          alt={m.rabbitSummary.name}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <span className="text-lg">
                                          {m.rabbitSummary.species === 'cavy' ? '🐹' : '🐇'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-xs truncate">
                                          {m.rabbitSummary.prefix ? `${m.rabbitSummary.prefix} ` : ''}
                                          {m.rabbitSummary.name}
                                        </span>
                                        {m.rabbitSummary.priceCents !== null && (
                                          <span
                                            className={`text-[11px] font-extrabold shrink-0 ${
                                              isMe ? 'text-[#D8F3DC]' : 'text-[#1B4332]'
                                            }`}
                                          >
                                            {formatCurrency(m.rabbitSummary.priceCents, m.rabbitSummary.currency)}
                                          </span>
                                        )}
                                      </div>
                                      <div
                                        className={`text-[10px] truncate ${
                                          isMe ? 'text-[#B7E4C7]' : 'text-stone-500'
                                        }`}
                                      >
                                        {m.rabbitSummary.breed || 'Rabbit'} • {m.rabbitSummary.variety || 'Unspecified'} •{' '}
                                        {m.rabbitSummary.status === 'sold' ? 'SOLD' : 'Listing'}
                                      </div>
                                    </div>
                                  </div>
                                )}
                                <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.body}</div>
                                <div className={`text-[10px] ${isMe ? 'text-[#B7E4C7]' : 'text-stone-400'}`}>
                                  {timeAgo(m.createdAt)}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </ConversationMessageViewport>

                    {communicationBlocked ? (
                      <p className="border-t border-stone-200 p-3 text-sm text-stone-600">You can view past messages, but sending is unavailable in this conversation.</p>
                    ) : <form onSubmit={handleSendMessage} className="p-3 border-t border-stone-200 space-y-2">
                      {listingId && !attachedListing && (
                        <p role="status" className="text-xs text-stone-600">
                          {listingError || 'Loading attached listing…'}
                          {' '}<button type="button" className="underline" onClick={removeListing}>Remove attachment</button>
                        </p>
                      )}
                      {attachedListing && (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#EDF6F0] border border-[#B7E4C7] text-xs">
                          <span className="font-semibold text-[#1B4332] truncate">
                            Attaching listing: <strong>{attachedListing.prefix ? `${attachedListing.prefix} ` : ''}{attachedListing.name}</strong>
                            {attachedListing.priceCents !== null
                              ? ` (${formatCurrency(attachedListing.priceCents, attachedListing.currency)})`
                              : ''}
                          </span>
                          <button
                            type="button"
                            onClick={removeListing}
                            disabled={sending === messageKey}
                            className="p-0.5 rounded hover:bg-white/60 text-stone-600 cursor-pointer shrink-0"
                            title="Detach listing"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          value={msgDraft}
                          onChange={(e) => messageComposer.write(e.target.value || undefined)}
                          disabled={!!sending && sending === messageKey}
                          aria-label="Message draft"
                          placeholder={`Message ${activePartner.rabbitryName}...`}
                          className="flex-1 px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                        />
                        <button
                          type="submit"
                          disabled={!!sending || !msgDraft.trim() || (!!listingId && !attachedListing)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" /> {sending === messageKey ? 'Sending…' : 'Send'}
                        </button>
                      </div>
                      {messageError?.scope === messageKey && messageError && <p role="alert" className="text-xs text-rose-700">{messageError.message}</p>}
                      {msgDraft && <p role="status" className="text-xs text-stone-600">{messageComposer.persisted
                        ? 'Draft saved on this device. Not sent.'
                        : 'This device could not save your message draft. Keep this page open.'}</p>}
                    </form>}
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-stone-500">
                    Select a conversation on the left or click &ldquo;Message&rdquo; on any rabbitry profile.
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Public Profile Guest Inquiries */
            <div className="bg-white rounded-2xl border border-[#E5E2D8] divide-y divide-stone-100 overflow-hidden">
              <div className="p-4 bg-stone-50 flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-sm text-[#1C241E]">Messages from Your Public Profile</h2>
                  <p className="text-xs text-stone-500">
                    Visitors who aren&apos;t signed in can still message your public showcase at{' '}
                    {settings?.slug ? (
                      <Link to={`/r/${settings.slug}`} className="font-semibold text-[#1B4332] hover:underline">
                        /r/{settings.slug}
                      </Link>
                    ) : (
                      'your public profile'
                    )}.
                  </p>
                </div>
              </div>

              {inquiries.length === 0 ? inquiriesPhase === 'ready' && (
                <div className="p-10 text-center text-sm text-stone-500">
                  No public inquiries yet. Share your public profile link to receive buyer &amp; pedigree messages!
                </div>
              ) : (
                inquiries.map((inq) => (
                  <div
                    key={inq.id}
                    className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                      !inq.readAt ? 'bg-[#EDF6F0]/40' : ''
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-[#1C241E]">{inq.senderName}</span>
                        {!inq.readAt && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 text-[10px] font-bold">
                            New
                          </span>
                        )}
                        <span className="text-xs text-stone-400">{timeAgo(inq.createdAt)}</span>
                      </div>
                      <p className="text-sm text-stone-700 whitespace-pre-wrap">{inq.body}</p>
                      {inq.rabbitSummary && (
                        <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-[#B7E4C7] text-xs">
                          <span>{inq.rabbitSummary.species === 'cavy' ? '🐹' : '🐇'}</span>
                          <span className="font-bold text-[#1C241E]">
                            {inq.rabbitSummary.prefix ? `${inq.rabbitSummary.prefix} ` : ''}{inq.rabbitSummary.name}
                          </span>
                          {inq.rabbitSummary.priceCents !== null && (
                            <span className="font-extrabold text-[#1B4332]">
                              {formatCurrency(inq.rabbitSummary.priceCents, inq.rabbitSummary.currency)}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-3 text-xs text-stone-600 pt-0.5">
                        {inq.senderEmail && (
                          <a href={`mailto:${inq.senderEmail}`} className="inline-flex items-center gap-1 text-[#1B4332] font-semibold hover:underline">
                            <Mail className="w-3.5 h-3.5" /> {inq.senderEmail}
                          </a>
                        )}
                        {inq.senderPhone && (
                          <a href={`tel:${inq.senderPhone}`} className="inline-flex items-center gap-1 text-[#1B4332] font-semibold hover:underline">
                            <Phone className="w-3.5 h-3.5" /> {inq.senderPhone}
                          </a>
                        )}
                      </div>
                    </div>

                    {!inq.readAt && (
                      <button
                        onClick={() => handleMarkInquiryRead(inq.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-stone-700 shrink-0 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5 text-emerald-600" /> Mark Read
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* QUICK BIO / LOCATION EDIT MODAL */}
      {showBioModal && (
        <dialog
          ref={bioDialog}
          aria-labelledby="community-bio-title"
          onCancel={(event) => { event.preventDefault(); closeBioEditor(); }}
          className="m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-md overflow-auto rounded-2xl bg-white p-4 shadow-xl backdrop:bg-black/50 sm:p-6"
        >
          <div className="min-w-0 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <h3 id="community-bio-title" className="min-w-0 font-bold text-base text-[#1C241E]">Edit Your Social Bio</h3>
              <button type="button" aria-label="Close bio editor" onClick={closeBioEditor} className="shrink-0 p-1 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveQuickBio} className="space-y-3">
              <div>
                <label htmlFor="community-bio-location" className="block text-xs font-semibold text-stone-700 mb-1">Location (City, State)</label>
                <input
                  id="community-bio-location"
                  value={locationDraft}
                  onChange={(e) => setLocationDraft(e.target.value)}
                  placeholder="e.g. Lexington, KY"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label htmlFor="community-bio-text" className="block text-xs font-semibold text-stone-700 mb-1">Rabbitry Bio</label>
                <textarea
                  id="community-bio-text"
                  rows={4}
                  value={bioDraft}
                  onChange={(e) => setBioDraft(e.target.value)}
                  placeholder="Tell fellow breeders what breeds you raise, your breeding philosophy, show goals, or waitlist details..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Link to="/settings" className="text-xs font-semibold text-[#1B4332] hover:underline">
                  Full profile &amp; photo settings →
                </Link>
                <div className="flex min-w-0 flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={closeBioEditor}
                    className="px-3.5 py-2 rounded-xl border border-stone-300 text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingBio}
                    className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingBio ? 'Saving...' : 'Save Bio'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </dialog>
      )}

      {/* EDIT POST MODAL */}
      {editingPost && (
        <dialog ref={editDialog} aria-labelledby="community-edit-post-title" onCancel={(event) => {
          event.preventDefault();
          requestEditClose();
        }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl backdrop:bg-black/50 sm:p-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 id="community-edit-post-title" className="font-bold text-base">Edit Post</h3>
              <button type="button" aria-label="Close post editor" disabled={editSaving} onClick={requestEditClose} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditPost} aria-busy={editSaving} className="space-y-3">
              <fieldset disabled={editSaving || confirmDiscardEdit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Post type"
                  value={editingPost.postType}
                  onChange={(e) => setEditingPost({ ...editingPost, postType: e.target.value as CommunityPostType })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-xs bg-white font-semibold"
                >
                  {SOCIAL_POST_TYPES.map((pt) => (
                    <option key={pt} value={pt}>{POST_TYPE_META[pt].label}</option>
                  ))}
                </select>
                <select
                  aria-label="Breed"
                  value={editingPost.breedTag}
                  onChange={(e) => setEditingPost({ ...editingPost, breedTag: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-xs bg-white font-semibold"
                >
                  <option value="">All Breeds</option>
                  {ARBA_BREEDS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <input
                aria-label="Headline (optional)"
                placeholder="Headline (optional)"
                value={editingPost.title}
                onChange={(e) => setEditingPost({ ...editingPost, title: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-semibold"
              />
              <textarea
                rows={4}
                required
                aria-label="Post text"
                value={editingPost.body}
                onChange={(e) => setEditingPost({ ...editingPost, body: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              </fieldset>
              {editError && <p role="alert" className="text-sm text-amber-900">{editError}</p>}
              {editSaving && <p role="status" className="text-sm text-stone-600">Saving post…</p>}
              {confirmDiscardEdit ? (
                <div className="space-y-2 rounded-xl border border-amber-200 p-3">
                  <p role="status" className="text-sm">Discard unsaved changes to this post?</p>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" className="workspace-button" onClick={() => setConfirmDiscardEdit(false)}>Keep editing</button>
                    <button type="button" className="workspace-button" onClick={closeEditPost}>Discard changes</button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" disabled={editSaving} onClick={requestEditClose} className="workspace-button">Cancel</button>
                  <button type="submit" disabled={editSaving} className="workspace-button">{editSaving ? 'Saving…' : 'Save Post'}</button>
                </div>
              )}
            </form>
          </div>
        </dialog>
      )}

      {/* SELL & TRANSFER PEDIGREE RIGHT FROM MARKETPLACE CHAT */}
      {chatTransferTarget && (
        <SellTransferModal
          rabbit={chatTransferTarget.rabbit}
          defaultBuyerName={chatTransferTarget.buyerName}
          defaultSalePriceCents={chatTransferTarget.priceCents ?? undefined}
          onClose={() => setChatTransferTarget(null)}
          onCreated={() => {
            if (activePartnerId) void loadThreadMessages(activePartnerId).catch(() => {});
            apiFetch<Rabbit[]>('/rabbits').then(setMyRabbits).catch(() => {});
          }}
        />
      )}
    </div>
  );
}

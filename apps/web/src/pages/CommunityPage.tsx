import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Camera,
  ExternalLink,
  GitFork,
  Heart,
  MapPin,
  MessageCircle,
  MessageSquare,
  Pencil,
  Search,
  Send,
  Tag,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ARBA_BREEDS,
  formatCurrency,
  type BreederDirectoryItem,
  type CommunityPost,
  type CommunityPostType,
  type DirectMessage,
  type MessageThread,
  type Rabbit,
} from '@rabbittree/shared';
import { apiFetch, apiUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';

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

export function CommunityPage() {
  const { user, settings } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as 'feed' | 'directory' | 'messages') || 'feed';
  const [section, setSection] = useState<'feed' | 'directory' | 'messages'>(initialTab);

  // Feed & Breed Groups state
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [breedGroups, setBreedGroups] = useState<BreedGroup[]>([]);
  const [selectedBreed, setSelectedBreed] = useState<string>('all');
  const [feedScope, setFeedScope] = useState<'all' | 'following' | 'mine'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [searchQ, setSearchQ] = useState('');
  const [myRabbits, setMyRabbits] = useState<Rabbit[]>([]);

  // Composer state
  const [postType, setPostType] = useState<CommunityPostType>('update');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [linkedRabbitId, setLinkedRabbitId] = useState('');
  const [breedTag, setBreedTag] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Comments input per post
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [editingPost, setEditingPost] = useState<{
    id: string;
    postType: CommunityPostType;
    title: string;
    body: string;
    breedTag: string;
  } | null>(null);

  // Directory state
  const [directory, setDirectory] = useState<BreederDirectoryItem[]>([]);
  const [dirSearch, setDirSearch] = useState('');
  const [dirBreed, setDirBreed] = useState('all');

  // Messages state
  const [threads, setThreads] = useState<MessageThread[]>([]);
  const [activePartnerId, setActivePartnerId] = useState<string>(searchParams.get('message') || '');
  const [activePartner, setActivePartner] = useState<{
    userId: string;
    rabbitryName: string;
    slug: string;
    ownerName: string;
    location: string;
  } | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [msgDraft, setMsgDraft] = useState('');

  async function loadFeed() {
    const qs = new URLSearchParams();
    qs.set('tab', feedScope);
    if (typeFilter !== 'all') qs.set('type', typeFilter);
    if (selectedBreed !== 'all') qs.set('breed', selectedBreed);
    if (searchQ.trim()) qs.set('q', searchQ.trim());

    const [p, bg] = await Promise.all([
      apiFetch<CommunityPost[]>(`/community/posts?${qs.toString()}`),
      apiFetch<BreedGroup[]>('/community/breeds'),
    ]);
    setPosts(p);
    setBreedGroups(bg);
  }

  async function loadDirectory() {
    const qs = dirSearch.trim() ? `?q=${encodeURIComponent(dirSearch.trim())}` : '';
    const list = await apiFetch<BreederDirectoryItem[]>(`/community/directory${qs}`);
    setDirectory(list);
  }

  async function loadThreads() {
    const list = await apiFetch<MessageThread[]>('/community/messages/threads');
    setThreads(list);
  }

  async function loadThreadMessages(otherUserId: string) {
    if (!otherUserId) return;
    const res = await apiFetch<{ partner: any; messages: DirectMessage[] }>(`/community/messages/${otherUserId}`);
    setActivePartner(res.partner);
    setMessages(res.messages);
    loadThreads();
  }

  useEffect(() => {
    apiFetch<Rabbit[]>('/rabbits').then(setMyRabbits).catch(() => {});
    loadThreads();
  }, []);

  useEffect(() => {
    loadFeed();
  }, [feedScope, typeFilter, selectedBreed]);

  useEffect(() => {
    if (section === 'directory') loadDirectory();
    if (section === 'messages') {
      loadThreads();
      if (activePartnerId) loadThreadMessages(activePartnerId);
    }
  }, [section, activePartnerId]);

  // Keep composer breed pre-filled when browsing a specific Breed Group
  useEffect(() => {
    if (selectedBreed !== 'all') {
      setBreedTag(selectedBreed);
    }
  }, [selectedBreed]);

  async function handlePublishPost(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setPosting(true);
    try {
      const fd = new FormData();
      fd.append('postType', postType);
      fd.append('title', title);
      fd.append('body', body);
      if (linkedRabbitId) fd.append('rabbitId', linkedRabbitId);
      if (breedTag) fd.append('breedTag', breedTag);
      if (photoFile) fd.append('photo', photoFile);

      await apiFetch('/community/posts', { method: 'POST', body: fd });
      setTitle('');
      setBody('');
      setLinkedRabbitId('');
      setPhotoFile(null);
      setPhotoPreview(null);
      loadFeed();
    } finally {
      setPosting(false);
    }
  }

  async function handleLike(postId: string) {
    const res = await apiFetch<{ liked: boolean; likesCount: number }>(`/community/posts/${postId}/like`, {
      method: 'POST',
    });
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, likedByMe: res.liked, likesCount: res.likesCount } : p))
    );
  }

  async function handleAddComment(e: React.FormEvent, postId: string) {
    e.preventDefault();
    const text = (commentDrafts[postId] || '').trim();
    if (!text) return;
    const comment = await apiFetch(`/community/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: text }),
    });
    setCommentDrafts((d) => ({ ...d, [postId]: '' }));
    setExpandedComments((ex) => ({ ...ex, [postId]: true }));
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, commentsCount: p.commentsCount + 1, comments: [...p.comments, comment] }
          : p
      )
    );
  }

  async function handleDeletePost(postId: string) {
    if (!confirm('Delete this post?')) return;
    await apiFetch(`/community/posts/${postId}`, { method: 'DELETE' });
    loadFeed();
  }

  async function handleSaveEditPost(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPost) return;
    await apiFetch(`/community/posts/${editingPost.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        postType: editingPost.postType,
        title: editingPost.title,
        body: editingPost.body,
        breedTag: editingPost.breedTag,
      }),
    });
    setEditingPost(null);
    loadFeed();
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
    setActivePartnerId(targetUserId);
    setSection('messages');
    setSearchParams({ tab: 'messages', message: targetUserId });
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activePartnerId || !msgDraft.trim()) return;
    const sent = await apiFetch<DirectMessage>('/community/messages', {
      method: 'POST',
      body: JSON.stringify({ recipientUserId: activePartnerId, body: msgDraft.trim() }),
    });
    setMessages((prev) => [...prev, sent]);
    setMsgDraft('');
    loadThreads();
  }

  const totalUnread = threads.reduce((acc, t) => acc + t.unreadCount, 0);

  const filteredDirectory = directory.filter((item) => {
    if (dirBreed !== 'all' && !item.breeds.some((b) => b.toLowerCase() === dirBreed.toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header + Main Section Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Rabbitry Posts &amp; Connections</h1>
          <p className="text-sm text-stone-600">
            Social posts, Breed Groups, breeder connections, and direct messaging. Looking to buy or list rabbits? Visit the{' '}
            <Link to="/marketplace" className="font-bold text-[#1B4332] hover:underline">
              For-Sale Marketplace →
            </Link>
          </p>
        </div>

        <div className="inline-flex bg-white rounded-xl border border-[#E5E2D8] p-1 self-start">
          <button
            onClick={() => { setSection('feed'); setSearchParams({ tab: 'feed' }); }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              section === 'feed' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            Barn Feed
          </button>
          <button
            onClick={() => { setSection('directory'); setSearchParams({ tab: 'directory' }); }}
            className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              section === 'directory' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Connect
          </button>
          <button
            onClick={() => { setSection('messages'); setSearchParams({ tab: 'messages' }); }}
            className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              section === 'messages' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" /> Messages
            {totalUnread > 0 && (
              <span className="ml-1 px-1.5 py-0.2 rounded-full bg-amber-400 text-[#1C241E] text-[10px] font-extrabold">
                {totalUnread}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* SECTION 1: BARN FEED + BREED GROUPS */}
      {section === 'feed' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Rail: Breed Groups Selector */}
          <aside className="lg:col-span-3 space-y-4">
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

              {/* Search / Pick ANY ARBA Breed Group */}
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
          <div className="lg:col-span-9 space-y-5">
            {/* Active Breed Group Header */}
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
            <form onSubmit={handlePublishPost} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm text-[#1C241E]">
                  Post as <span className="text-[#1B4332]">{settings?.name || 'Your Rabbitry'}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SOCIAL_POST_TYPES.map((pt) => (
                    <button
                      type="button"
                      key={pt}
                      onClick={() => setPostType(pt)}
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
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Headline (optional — e.g. 6 New Zealand kits born, Show transport to Ohio...)"
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />

              <textarea
                rows={3}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Share a barn update, litter news, show win, available stock, or ask fellow breeders a question..."
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />

              {photoPreview && (
                <div className="relative inline-block">
                  <img src={photoPreview} alt="Upload preview" className="h-32 rounded-xl border border-stone-200 object-cover" />
                  <button
                    type="button"
                    onClick={() => { setPhotoFile(null); setPhotoPreview(null); }}
                    className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-2">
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
                      if (f) {
                        setPhotoFile(f);
                        setPhotoPreview(URL.createObjectURL(f));
                      }
                    }}
                  />

                  <select
                    value={breedTag}
                    onChange={(e) => setBreedTag(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs bg-white font-medium"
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
                      setLinkedRabbitId(id);
                      const rab = myRabbits.find((r) => r.id === id);
                      if (rab?.breed && !breedTag) setBreedTag(rab.breed);
                    }}
                    className="px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs bg-white font-medium"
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
                  disabled={posting || !body.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" /> {posting ? 'Publishing...' : 'Publish Post'}
                </button>
              </div>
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
                  loadFeed();
                }}
                className="flex-1 min-w-[180px] relative"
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
            {posts.length === 0 ? (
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
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-[#EDF6F0] text-[#1B4332] font-bold flex items-center justify-center shrink-0">
                            {post.authorRabbitryName.slice(0, 2).toUpperCase()}
                          </div>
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
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() =>
                                  setEditingPost({
                                    id: post.id,
                                    postType: post.postType,
                                    title: post.title,
                                    body: post.body,
                                    breedTag: post.breedTag,
                                  })
                                }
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
                          onClick={() => handleLike(post.id)}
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

                      {/* Comments Thread */}
                      {showComments && (
                        <div className="space-y-2 pt-1">
                          {post.comments.map((c) => (
                            <div key={c.id} className="rounded-xl bg-stone-50 px-3 py-2 text-xs">
                              <div className="flex items-center justify-between">
                                <Link
                                  to={`/r/${c.authorSlug}`}
                                  className="font-bold text-[#1C241E] hover:underline"
                                >
                                  {c.authorRabbitryName}
                                </Link>
                                <span className="text-[10px] text-stone-400">{timeAgo(c.createdAt)}</span>
                              </div>
                              <p className="text-stone-700 mt-0.5">{c.body}</p>
                            </div>
                          ))}

                          <form onSubmit={(e) => handleAddComment(e, post.id)} className="flex gap-2 pt-1">
                            <input
                              value={commentDrafts[post.id] || ''}
                              onChange={(e) =>
                                setCommentDrafts((d) => ({ ...d, [post.id]: e.target.value }))
                              }
                              placeholder="Write a comment..."
                              className="flex-1 px-3 py-1.5 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                            />
                            <button
                              type="submit"
                              className="px-3 py-1.5 rounded-xl bg-stone-800 text-white text-xs font-semibold cursor-pointer"
                            >
                              Reply
                            </button>
                          </form>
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

      {/* SECTION 2: BREEDER DIRECTORY & CONNECTIONS */}
      {section === 'directory' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 flex flex-wrap gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadDirectory();
              }}
              className="flex-1 min-w-[220px] relative"
            >
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Search rabbitry name, owner, location, breed..."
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
              onClick={loadDirectory}
              className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
            >
              Search
            </button>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDirectory.map((item) => (
              <div key={item.userId} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/r/${item.slug}`}
                        className="font-bold text-base text-[#1C241E] hover:text-[#1B4332] hover:underline block truncate"
                      >
                        {item.rabbitryName}
                      </Link>
                      <div className="text-xs text-stone-500">
                        {item.ownerName} {item.location ? `• ${item.location}` : ''}
                      </div>
                    </div>
                    {item.isMe && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                        You
                      </span>
                    )}
                  </div>

                  {item.bio && <p className="text-xs text-stone-600 line-clamp-2">{item.bio}</p>}

                  {item.breeds.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {item.breeds.map((b) => (
                        <span key={b} className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                          {b}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="text-[11px] text-stone-500 flex gap-3 pt-1">
                    <span><strong>{item.followersCount}</strong> followers</span>
                    <span><strong>{item.postsCount}</strong> posts</span>
                    <span><strong>{item.forSaleCount}</strong> for sale</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-100">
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
                        className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Message
                      </button>
                    </>
                  )}
                  <Link
                    to={`/r/${item.slug}`}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-600 hover:bg-stone-50"
                  >
                    Showcase <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 3: DIRECT MESSAGES */}
      {section === 'messages' && (
        <div className="grid md:grid-cols-12 gap-4 bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden min-h-[460px]">
          {/* Threads List */}
          <div className="md:col-span-4 border-r border-stone-200 divide-y divide-stone-100">
            <div className="p-4 font-bold text-sm text-[#1C241E] bg-stone-50">Conversations</div>
            {threads.length === 0 ? (
              <div className="p-6 text-center text-xs text-stone-500">
                No messages yet. Visit the <strong>Connect</strong> tab to message another rabbitry!
              </div>
            ) : (
              threads.map((t) => (
                <button
                  key={t.otherUserId}
                  onClick={() => setActivePartnerId(t.otherUserId)}
                  className={`w-full text-left p-3.5 hover:bg-stone-50 cursor-pointer transition ${
                    activePartnerId === t.otherUserId ? 'bg-[#EDF6F0]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-[#1C241E] truncate">{t.rabbitryName}</span>
                    {t.unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#1B4332] text-white text-[10px] font-bold">
                        {t.unreadCount}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-stone-500 truncate mt-0.5">{t.lastMessage}</div>
                </button>
              ))
            )}
          </div>

          {/* Active Chat */}
          <div className="md:col-span-8 flex flex-col">
            {activePartner ? (
              <>
                <div className="p-4 border-b border-stone-200 flex items-center justify-between bg-stone-50">
                  <div>
                    <Link to={`/r/${activePartner.slug}`} className="font-bold text-sm text-[#1C241E] hover:underline">
                      {activePartner.rabbitryName}
                    </Link>
                    <div className="text-xs text-stone-500">
                      {activePartner.ownerName} {activePartner.location ? `• ${activePartner.location}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[380px]">
                  {messages.length === 0 ? (
                    <div className="text-center text-xs text-stone-400 py-8">
                      Start the conversation with {activePartner.rabbitryName}!
                    </div>
                  ) : (
                    messages.map((m) => {
                      const isMe = m.senderUserId === user?.id;
                      return (
                        <div key={m.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[78%] px-3.5 py-2 rounded-2xl text-sm ${
                              isMe
                                ? 'bg-[#1B4332] text-white rounded-br-sm'
                                : 'bg-stone-100 text-[#1C241E] rounded-bl-sm'
                            }`}
                          >
                            <div>{m.body}</div>
                            <div className={`text-[10px] mt-1 ${isMe ? 'text-[#B7E4C7]' : 'text-stone-400'}`}>
                              {timeAgo(m.createdAt)}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="p-3 border-t border-stone-200 flex gap-2">
                  <input
                    value={msgDraft}
                    onChange={(e) => setMsgDraft(e.target.value)}
                    placeholder={`Message ${activePartner.rabbitryName}...`}
                    className="flex-1 px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> Send
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-stone-500">
                Select a conversation on the left or click &ldquo;Message&rdquo; on any rabbitry in the Connect directory.
              </div>
            )}
          </div>
        </div>
      )}
      {/* EDIT POST MODAL */}
      {editingPost && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Edit Post</h3>
              <button onClick={() => setEditingPost(null)} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditPost} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={editingPost.postType}
                  onChange={(e) => setEditingPost({ ...editingPost, postType: e.target.value as CommunityPostType })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-xs bg-white font-semibold"
                >
                  {SOCIAL_POST_TYPES.map((pt) => (
                    <option key={pt} value={pt}>{POST_TYPE_META[pt].label}</option>
                  ))}
                </select>
                <select
                  value={editingPost.breedTag}
                  onChange={(e) => setEditingPost({ ...editingPost, breedTag: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-xs bg-white font-semibold"
                >
                  <option value="">All Breeds</option>
                  {ARBA_BREEDS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <input
                placeholder="Headline (optional)"
                value={editingPost.title}
                onChange={(e) => setEditingPost({ ...editingPost, title: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-semibold"
              />
              <textarea
                rows={4}
                required
                value={editingPost.body}
                onChange={(e) => setEditingPost({ ...editingPost, body: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setEditingPost(null)} className="px-4 py-2 rounded-xl border border-stone-300 text-xs cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">Save Post</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

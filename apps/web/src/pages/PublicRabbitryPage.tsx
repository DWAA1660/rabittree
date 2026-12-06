import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { GitFork, Mail, MapPin, MessageSquare, Phone, Users } from 'lucide-react';
import { formatCurrency, formatWeight, type Rabbit, type WeightUnit } from '@rabbittree/shared';
import { apiFetch, apiUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface PublicRabbitryPayload {
  rabbitry: {
    userId: string;
    name: string;
    slug: string;
    prefix: string;
    arbaNumber: string;
    ownerName: string;
    location: string;
    email: string;
    phone: string;
    bio: string;
    weightUnit: WeightUnit;
    currency: string;
    followersCount?: number;
  };
  availableRabbits: Rabbit[];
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

export function PublicRabbitryPage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState<PublicRabbitryPayload | null>(null);
  const [activeTab, setActiveTab] = useState<'sales' | 'posts'>('sales');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!slug) return;
    apiFetch<PublicRabbitryPayload>(`/public/rabbitry/${slug}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [slug]);

  if (error) {
    return <div className="min-h-screen flex items-center justify-center text-stone-600">{error}</div>;
  }
  if (!data) {
    return <div className="min-h-screen flex items-center justify-center text-stone-500">Loading rabbitry showcase...</div>;
  }

  const { rabbitry, availableRabbits, posts = [] } = data;

  return (
    <div className="min-h-screen bg-[#F6F5F0]">
      <header className="bg-[#1B4332] text-white py-10 px-4">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-3">
            <div className="text-xs uppercase tracking-widest text-[#B7E4C7] font-bold">
              RabbitTree Breeder Showcase {rabbitry.arbaNumber ? `• ARBA #${rabbitry.arbaNumber}` : ''}
            </div>
            <h1 className="text-3xl font-bold">{rabbitry.name}</h1>
            {rabbitry.bio && <p className="text-sm text-[#D8F3DC] max-w-2xl">{rabbitry.bio}</p>}
            <div className="flex flex-wrap gap-4 text-xs text-[#D8F3DC] pt-1">
              {rabbitry.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" /> {rabbitry.location}
                </span>
              )}
              {rabbitry.email && (
                <a href={`mailto:${rabbitry.email}`} className="inline-flex items-center gap-1 hover:underline">
                  <Mail className="w-3.5 h-3.5" /> {rabbitry.email}
                </a>
              )}
              {rabbitry.phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5" /> {rabbitry.phone}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5" /> {rabbitry.followersCount || 0} connected
              </span>
            </div>
          </div>

          {user && user.id !== rabbitry.userId && (
            <Link
              to={`/community?tab=messages&message=${rabbitry.userId}`}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#D8F3DC] text-[#1B4332] text-xs font-bold hover:bg-white shrink-0"
            >
              <MessageSquare className="w-4 h-4" /> Message Rabbitry
            </Link>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8 space-y-6">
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
              <div className="bg-white rounded-2xl border border-[#E5E2D8] p-10 text-center text-stone-500 text-sm">
                No rabbits are currently listed for sale. Reach out directly to join our waitlist!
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
                          {r.breed} • {r.variety} • <span className="capitalize">{r.sex}</span>
                        </p>
                        <p className="text-xs text-stone-500 mt-1">
                          {r.dob ? `DOB: ${r.dob}` : ''} {r.weightGrams ? `• ${formatWeight(r.weightGrams, rabbitry.weightUnit)}` : ''}
                        </p>
                        {r.notes && <p className="text-xs text-stone-600 mt-2">{r.notes}</p>}
                      </div>
                      <Link
                        to={`/p/${r.shareToken}`}
                        className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl bg-[#EDF6F0] text-[#1B4332] text-xs font-bold hover:bg-[#D8F3DC]"
                      >
                        <GitFork className="w-3.5 h-3.5" /> View 8-Gen Pedigree
                      </Link>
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
                  <div key={p.id} className="bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold uppercase text-[#1B4332]">
                        {p.breedTag ? `#${p.breedTag}` : p.postType.replace('_', ' ')}
                      </span>
                      <span className="text-stone-400">{p.createdAt.slice(0, 10)}</span>
                    </div>
                    {p.title && <h3 className="font-bold text-sm text-[#1C241E]">{p.title}</h3>}
                    <p className="text-xs text-stone-600 whitespace-pre-wrap">{p.body}</p>
                    {p.photoUrl && (
                      <img src={apiUrl(p.photoUrl)} alt={p.title || 'Post'} className="rounded-xl max-h-56 w-full object-cover" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

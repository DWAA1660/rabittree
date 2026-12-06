import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  GitFork,
  MapPin,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Tag,
  X,
} from 'lucide-react';
import {
  ARBA_BREEDS,
  formatCurrency,
  formatWeight,
  type Rabbit,
  type WeightUnit,
} from '@rabbittree/shared';
import { apiFetch, apiUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface MarketplaceListing extends Rabbit {
  rabbitryName: string;
  rabbitrySlug: string;
  rabbitryOwner: string;
  rabbitryLocation: string;
  rabbitryEmail: string;
  rabbitryPhone: string;
  weightUnit: WeightUnit;
  currency: string;
}

interface MarketplaceResponse {
  listings: MarketplaceListing[];
  breeds: Array<{ breed: string; count: number }>;
}

export function MarketplacePage({ standalone = false }: { standalone?: boolean }) {
  const { user } = useAuth();
  const [data, setData] = useState<MarketplaceResponse>({ listings: [], breeds: [] });
  const [myRabbits, setMyRabbits] = useState<Rabbit[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedBreed, setSelectedBreed] = useState('all');
  const [sex, setSex] = useState('all');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState('newest');
  const [q, setQ] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);

  // Quick List / Edit Sale Listing Modal
  const [showListModal, setShowListModal] = useState(false);
  const [listRabbitId, setListRabbitId] = useState('');
  const [listPriceDollars, setListPriceDollars] = useState('');
  const [listNotes, setListNotes] = useState('');

  async function load() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (selectedBreed !== 'all') qs.set('breed', selectedBreed);
      if (sex !== 'all') qs.set('sex', sex);
      if (maxPrice && Number(maxPrice) > 0) qs.set('maxPriceCents', String(Math.round(Number(maxPrice) * 100)));
      if (sort !== 'newest') qs.set('sort', sort);
      if (q.trim()) qs.set('q', q.trim());

      const res = await apiFetch<MarketplaceResponse>(`/public/marketplace?${qs.toString()}`);
      setData(res);

      if (user) {
        const mine = await apiFetch<Rabbit[]>('/rabbits');
        setMyRabbits(mine.filter((r) => ['active', 'junior', 'for_sale'].includes(r.status)));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [selectedBreed, sex, sort, user]);

  function openEditListing(r: Rabbit) {
    setListRabbitId(r.id);
    setListPriceDollars(r.priceCents ? String(r.priceCents / 100) : '');
    setListNotes(r.notes || '');
    setShowListModal(true);
  }

  async function handleSaveListing(e: React.FormEvent) {
    e.preventDefault();
    if (!listRabbitId) return;
    await apiFetch(`/rabbits/${listRabbitId}`, {
      method: 'PUT',
      body: JSON.stringify({
        status: 'for_sale',
        isPublicForSale: true,
        priceCents: listPriceDollars ? Math.round(Number(listPriceDollars) * 100) : null,
        notes: listNotes,
      }),
    });
    setShowListModal(false);
    setListRabbitId('');
    setListPriceDollars('');
    setListNotes('');
    load();
  }

  async function markSoldOrUnlist(id: string, nextStatus: 'sold' | 'active') {
    await apiFetch(`/rabbits/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus, isPublicForSale: false }),
    });
    load();
  }

  const visibleListings = onlyMine && user ? data.listings.filter((l) => l.userId === user.id) : data.listings;

  const content = (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Rabbits For Sale Marketplace</h1>
          <p className="text-sm text-stone-600">
            Browse available breeding stock, show prospects, and meat stock listed by RabbitTree breeders — cleanly separated from community posts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user ? (
            <>
              <Link
                to="/community"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E5E2D8] text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                Barn Posts Feed →
              </Link>
              <button
                onClick={() => {
                  setListRabbitId(myRabbits[0]?.id || '');
                  setListPriceDollars('');
                  setListNotes('');
                  setShowListModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> List a Rabbit For Sale
              </button>
            </>
          ) : (
            <Link
              to="/auth?mode=register"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
            >
              Sign Up to List or Message Sellers
            </Link>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Breed Groups Sidebar */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm text-[#1C241E] flex items-center gap-1.5">
                <Tag className="w-4 h-4 text-[#1B4332]" /> Shop by Breed
              </h2>
              {selectedBreed !== 'all' && (
                <button
                  onClick={() => setSelectedBreed('all')}
                  className="text-[11px] font-semibold text-[#1B4332] hover:underline cursor-pointer"
                >
                  All
                </button>
              )}
            </div>

            <select
              value={selectedBreed}
              onChange={(e) => setSelectedBreed(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold bg-white"
            >
              <option value="all">🌐 All Breeds</option>
              {ARBA_BREEDS.map((b) => (
                <option key={b} value={b}>
                  🐇 {b}
                </option>
              ))}
            </select>

            <div className="space-y-1">
              <button
                onClick={() => setSelectedBreed('all')}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  selectedBreed === 'all' ? 'bg-[#1B4332] text-white' : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                <span>All Available Breeds</span>
                <span>{data.listings.length}</span>
              </button>
              {data.breeds.map((b) => (
                <button
                  key={b.breed}
                  onClick={() => setSelectedBreed(b.breed)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                    selectedBreed.toLowerCase() === b.breed.toLowerCase()
                      ? 'bg-[#1B4332] text-white'
                      : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <span className="truncate">{b.breed}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                      selectedBreed.toLowerCase() === b.breed.toLowerCase()
                        ? 'bg-white/20 text-white'
                        : 'bg-stone-100 text-stone-600'
                    }`}
                  >
                    {b.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Main Marketplace Listings Column */}
        <div className="lg:col-span-9 space-y-4">
          {/* Filters Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load();
            }}
            className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 flex flex-wrap items-center gap-2.5"
          >
            <div className="relative w-full sm:flex-1 sm:min-w-[180px]">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search breed, color, rabbitry, city..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-stone-200 text-xs"
              />
            </div>
            <select
              value={sex}
              onChange={(e) => setSex(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs bg-white font-medium"
            >
              <option value="all">All Sexes</option>
              <option value="buck">Bucks</option>
              <option value="doe">Does</option>
            </select>
            <input
              type="number"
              min="0"
              placeholder="Max Price ($)"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="w-28 px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs"
            />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs bg-white font-medium"
            >
              <option value="newest">Newest Listed</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
            {user && (
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyMine}
                  onChange={(e) => setOnlyMine(e.target.checked)}
                  className="accent-[#1B4332]"
                />
                My Listings
              </label>
            )}
            <button type="submit" className="px-3.5 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">
              Filter
            </button>
          </form>

          {/* Listings Grid */}
          {loading ? (
            <div className="py-12 text-center text-sm text-stone-500">Loading available rabbits...</div>
          ) : visibleListings.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center space-y-2">
              <ShoppingBag className="w-10 h-10 text-stone-300 mx-auto" />
              <p className="font-semibold text-stone-700">No rabbits currently listed for sale matching these filters.</p>
              {user && (
                <button
                  onClick={() => setShowListModal(true)}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> List One of Your Rabbits
                </button>
              )}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleListings.map((r) => {
                const isMine = user && r.userId === user.id;
                return (
                  <div
                    key={r.id}
                    className="bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden shadow-xs flex flex-col justify-between"
                  >
                    <div>
                      <div className="h-44 bg-stone-100 relative flex items-center justify-center overflow-hidden">
                        {r.photoUrl ? (
                          <img src={apiUrl(r.photoUrl)} alt={r.name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-5xl">🐇</span>
                        )}
                        <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-xl bg-[#1B4332] text-white font-extrabold text-xs shadow">
                          {r.priceCents ? formatCurrency(r.priceCents, r.currency) : 'Contact for Price'}
                        </div>
                        <span
                          className={`absolute top-2.5 left-2.5 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            r.sex === 'buck'
                              ? 'bg-blue-100 text-blue-800'
                              : r.sex === 'doe'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-white/90 text-stone-700'
                          }`}
                        >
                          {r.sex}
                        </span>
                      </div>

                      <div className="p-4 space-y-2">
                        <div>
                          <h3 className="font-bold text-base text-[#1C241E]">
                            {r.prefix ? `${r.prefix} ` : ''}{r.name}
                          </h3>
                          <p className="text-xs text-stone-600">
                            <strong>{r.breed || 'Rabbit'}</strong> • {r.variety || 'Unspecified'}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2 text-[11px] text-stone-500">
                          {r.dob && <span>DOB: {r.dob}</span>}
                          {r.weightGrams ? <span>• {formatWeight(r.weightGrams, r.weightUnit)}</span> : null}
                          {r.legsCount ? (
                            <span className="inline-flex items-center gap-0.5 text-amber-700 font-bold">
                              • <Award className="w-3 h-3" /> {r.legsCount} Leg{r.legsCount > 1 ? 's' : ''}
                            </span>
                          ) : null}
                        </div>

                        <div className="pt-1 text-xs text-stone-600 border-t border-stone-100">
                          <Link to={`/r/${r.rabbitrySlug}`} className="font-bold text-[#1B4332] hover:underline">
                            {r.rabbitryName}
                          </Link>
                          {r.rabbitryLocation && (
                            <div className="text-[11px] text-stone-500 inline-flex items-center gap-1 ml-1.5">
                              <MapPin className="w-3 h-3" /> {r.rabbitryLocation}
                            </div>
                          )}
                        </div>

                        {r.notes && <p className="text-xs text-stone-600 line-clamp-3">{r.notes}</p>}
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-2 flex flex-wrap gap-2">
                      {r.isPedigreePublic ? (
                        <Link
                          to={`/p/${r.shareToken}`}
                          target="_blank"
                          className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-[#EDF6F0] hover:bg-[#D8F3DC] text-[#1B4332] text-xs font-bold"
                        >
                          <GitFork className="w-3.5 h-3.5" /> 8-Gen Pedigree
                        </Link>
                      ) : (
                        <span className="flex-1 inline-flex items-center justify-center py-2 rounded-xl bg-stone-100 text-stone-500 text-[11px] font-semibold">
                          Pedigree on Request
                        </span>
                      )}
                      {isMine ? (
                        <>
                          <button
                            onClick={() => openEditListing(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-stone-300 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
                            title="Edit price or notes"
                          >
                            <Pencil className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button
                            onClick={() => markSoldOrUnlist(r.id, 'sold')}
                            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                            title="Mark Sold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Sold
                          </button>
                        </>
                      ) : user ? (
                        <Link
                          to={`/community?tab=messages&message=${r.userId}`}
                          className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Message Seller
                        </Link>
                      ) : (
                        <Link
                          to={`/r/${r.rabbitrySlug}`}
                          className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                        >
                          Contact Breeder
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* List / Edit Sale Listing Modal */}
      {showListModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base text-[#1C241E]">List Rabbit on For-Sale Marketplace</h2>
              <button onClick={() => setShowListModal(false)} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveListing} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Select Rabbit from Your Herd</label>
                <select
                  required
                  value={listRabbitId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setListRabbitId(id);
                    const rab = myRabbits.find((x) => x.id === id);
                    if (rab) {
                      setListPriceDollars(rab.priceCents ? String(rab.priceCents / 100) : '');
                      setListNotes(rab.notes || '');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                >
                  <option value="">Choose a rabbit...</option>
                  {myRabbits.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.prefix ? `${r.prefix} ` : ''}{r.name} ({r.breed || 'Rabbit'} • {r.status})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Asking Price ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 125"
                  value={listPriceDollars}
                  onChange={(e) => setListPriceDollars(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Listing Description &amp; Pickup Info</label>
                <textarea
                  rows={3}
                  placeholder="Temperament, show potential, pedigree availability, show/transport options..."
                  value={listNotes}
                  onChange={(e) => setListNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowListModal(false)} className="px-4 py-2 rounded-xl border border-stone-300 text-xs cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">
                  Publish Sale Listing
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );

  if (!standalone) return content;

  return (
    <div className="min-h-screen bg-[#F6F5F0]">
      <header className="bg-[#1B4332] text-white py-4 px-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <Link to="/home" className="inline-flex items-center gap-2 font-bold text-sm">
            <ArrowLeft className="w-4 h-4" /> 🐇 RabbitTree Home
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/auth?mode=login" className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#D8F3DC] hover:bg-white/10">
              Sign In
            </Link>
            <Link to="/auth?mode=register" className="px-3.5 py-1.5 rounded-lg bg-[#D8F3DC] text-[#1B4332] text-xs font-bold">
              Sign Up Free
            </Link>
          </div>
        </div>
      </header>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">{content}</div>
    </div>
  );
}

import { publicUrl } from '../lib/publicUrl';
import { RouteItinerary } from '../components/RouteItinerary';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Calendar,
  Check,
  Copy,
  DollarSign,
  ExternalLink,
  GitFork,
  MapPin,
  MessageSquare,
  Navigation,
  Pin,
  Repeat,
  Search,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import {
  formatCurrency,
  formatSexLabel,
  formatWeight,
  formatRouteEta,
  type PublicRouteDetail,
  type RouteAvailableRabbit,
  type Species,
} from '@rabbittree/shared';
import { ApiError, apiFetch, apiUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';

const ROUTE_TYPE_LABELS: Record<PublicRouteDetail['route']['routeType'], string> = {
  delivery_run: 'Delivery Run',
  show_run: 'ARBA Show Run',
  rabbit_train: 'Rabbit Train',
};

export function PublicRoutePage({ standalone = false }: { standalone?: boolean }) {
  const { id } = useParams<{ id: string }>();
  return <PublicRouteContent key={id} id={id} standalone={standalone} />;
}

function PublicRouteContent({ id, standalone }: { id?: string; standalone: boolean }) {
  const { user } = useAuth();
  const [data, setData] = useState<PublicRouteDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'not-found' | 'unavailable' | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const [copied, setCopied] = useState(false);

  // Filters
  const [pickupStopIndex, setPickupStopIndex] = useState<string>('');
  const [selectedBreed, setSelectedBreed] = useState('all');
  const [speciesFilter, setSpeciesFilter] = useState<'all' | Species>('all');
  const [sex, setSex] = useState('all');
  const [maxPrice, setMaxPrice] = useState('');
  const [q, setQ] = useState('');

  async function load() {
    if (!id) {
      setLoading(false);
      setError('not-found');
      return;
    }
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (pickupStopIndex !== '') qs.set('pickupStopIndex', pickupStopIndex);
      if (selectedBreed !== 'all') qs.set('breed', selectedBreed);
      if (speciesFilter !== 'all') qs.set('species', speciesFilter);
      if (sex !== 'all') qs.set('sex', sex);
      if (maxPrice && Number(maxPrice) > 0) qs.set('maxPriceCents', String(Math.round(Number(maxPrice) * 100)));
      if (q.trim()) qs.set('q', q.trim());

      const res = await apiFetch<PublicRouteDetail>(`/public/routes/${encodeURIComponent(id)}?${qs.toString()}`, {
        signal: request.signal,
        offlineCache: false,
        cache: 'no-store',
      });
      if (!res?.route) throw new Error('Unrecognized route response');
      if (activeRequest.current === request && !request.signal.aborted) setData(res);
    } catch (error) {
      if (request.signal.aborted || activeRequest.current !== request) return;
      const gone = error instanceof ApiError && (error.status === 404 || error.status === 410);
      setError(gone ? 'not-found' : 'unavailable');
      setData(null);
    } finally {
      if (activeRequest.current === request && !request.signal.aborted) {
        activeRequest.current = null;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    void load();
    return () => activeRequest.current?.abort();
  }, [id, pickupStopIndex, selectedBreed, speciesFilter, sex]);

  function copyShareUrl() {
    const url = publicUrl(`/routes/${id}`);
    navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  function buildMessageDraft(r: RouteAvailableRabbit, route: PublicRouteDetail['route'], pickupCity: string) {
    const rabName = `${r.prefix ? `${r.prefix} ` : ''}${r.name}`;
    const priceStr = r.priceCents ? ` (${formatCurrency(r.priceCents, r.currency)})` : '';
    const pickupPart = pickupCity ? ` for pickup at ${pickupCity}` : '';
    return `Hi! I saw ${rabName}${priceStr} is available along "${route.title}" departing ${route.departureDate} (driver pickup from seller at ${r.boardingStopCity}${pickupPart}). Is it still available?`;
  }

  const route = data?.route;
  const selectedPickupWp =
    route && pickupStopIndex !== '' ? route.waypoints[Number(pickupStopIndex)] || null : null;

  const content = (
    <div className="space-y-5">
      {/* Top breadcrumb / back link */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={user ? '/deliveries?tab=trains' : '/marketplace'}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B4332] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {user ? 'Back to Rabbit Trains' : 'Back to Marketplace'}
        </Link>
        {route && (
          <button
            type="button"
            onClick={copyShareUrl}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-bold cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" /> Share Link Copied!
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" /> Copy Shareable Route Link
              </>
            )}
          </button>
        )}
      </div>

      {loading && !data ? (
        <div role="status" className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center text-sm text-stone-500">
          Loading delivery route &amp; available rabbits...
        </div>
      ) : error || !route ? (
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center space-y-2">
          <Truck className="w-10 h-10 text-stone-300 mx-auto" />
          {error === 'unavailable' ? (
            <>
              <h1 role="alert" className="font-bold text-stone-700">Could not load this delivery route</h1>
              <p className="text-sm text-stone-600">The connection or server may be temporarily unavailable. You can retry without leaving this link.</p>
              <button type="button" onClick={() => void load()} className="inline-flex px-4 py-2 rounded-xl border border-stone-300 text-sm font-bold">
                Retry loading route
              </button>
            </>
          ) : (
            <>
              <h1 className="font-bold text-stone-700">Delivery route not found</h1>
              <p className="text-sm text-stone-600">The route may have been removed or unpublished.</p>
            </>
          )}
          <Link
            to="/marketplace"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold"
          >
            Browse For-Sale Marketplace
          </Link>
        </div>
      ) : (
        <>
          {/* Route Hero Card */}
          <div className="bg-gradient-to-br from-[#1B4332] to-[#2D6A4F] text-white rounded-2xl p-5 sm:p-6 shadow-md space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 max-w-full space-y-1 [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-white/15 text-[#D8F3DC]">
                    {ROUTE_TYPE_LABELS[route.routeType]}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-white/15 text-white">
                    {route.isRoundTrip ? (
                      <>
                        <Repeat className="w-3 h-3" /> Round-Trip (Both Directions)
                      </>
                    ) : (
                      'One-Way Route'
                    )}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold">{route.title}</h1>
                <div className="text-sm text-[#D8F3DC] font-semibold">
                  {route.origin} → {route.destination}
                </div>
              </div>

              <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-right space-y-0.5">
                <div className="text-sm font-extrabold">
                  {route.openSpots} of {route.totalSpots} spot{route.totalSpots === 1 ? '' : 's'} open
                </div>
                <div className="text-xs text-[#D8F3DC] inline-flex items-center gap-0.5">
                  <DollarSign className="w-3.5 h-3.5" />
                  {route.feePerHoleCents !== null
                    ? `${formatCurrency(route.feePerHoleCents, route.currency)} / hole`
                    : 'Free / Show Meetup'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#D8F3DC]">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Departs <strong className="text-white">{route.departureDate} ({route.departureTimeZone || 'time zone not specified'})</strong>
                {route.returnDate ? (
                  <>
                    {' '}
                    • Returns <strong className="text-white">{route.returnDate}</strong>
                  </>
                ) : null}
              </span>
              <span>
                Driver:{' '}
                <Link to={`/r/${route.driverSlug}`} className="font-bold text-white underline">
                  {route.driverRabbitryName}
                </Link>
              </span>
              <span className="inline-flex items-center gap-1">
                <ShoppingBag className="w-3.5 h-3.5" />
                <strong className="text-white">{data.listings.length}</strong> for-sale animal
                {data.listings.length === 1 ? '' : 's'} matching
              </span>
            </div>

            {route.notes && (
              <p className="text-xs text-white/90 bg-black/15 rounded-xl px-3.5 py-2 [overflow-wrap:anywhere]">{route.notes}</p>
            )}

            {/* Interactive Clickable Stops Strip */}
            {route.waypoints.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-[#D8F3DC]">
                  Choose where you’ll collect from the driver.
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPickupStopIndex('')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition ${
                      pickupStopIndex === ''
                        ? 'bg-white text-[#1B4332]'
                        : 'bg-white/15 text-white hover:bg-white/25'
                    }`}
                  >
                    All Stops
                  </button>
                  {route.waypoints.map((wp) => {
                    const active = pickupStopIndex === String(wp.index);
                    return (
                      <button
                        key={wp.index}
                        type="button"
                        onClick={() => setPickupStopIndex(active ? '' : String(wp.index))}
                        className={`inline-flex min-w-0 max-w-full items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition [overflow-wrap:anywhere] ${
                          active
                            ? 'bg-amber-300 text-[#1C241E]'
                            : 'bg-white/15 text-white hover:bg-white/25'
                        }`}
                      >
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="min-w-0">
                          {wp.city.split(',')[0]}
                          {wp.kind === 'origin' ? ' (Start)' : wp.kind === 'destination' ? ' (End)' : ''}
                          {wp.eta && ` — ${formatRouteEta(wp.eta, wp.timeZone)}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <RouteItinerary
            stops={route.waypoints}
            departure={`${route.departureDate} (${route.departureTimeZone || 'time zone not specified'})`}
            notes={route.notes}
          />

          {/* Filter Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load();
            }}
            className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 flex flex-wrap items-center gap-2.5"
          >
            <select
              value={pickupStopIndex}
              aria-label="Your pickup from driver"
              onChange={(e) => setPickupStopIndex(e.target.value)}
              className="min-w-0 max-w-full px-2.5 py-1.5 rounded-xl border border-[#B7E4C7] bg-[#EDF6F0] text-[#1B4332] text-xs font-bold"
            >
              <option value="">Your pickup from driver: Any stop</option>
              {route.waypoints.map((wp) => (
                <option key={wp.index} value={String(wp.index)}>
                  Pickup at: {wp.city}
                  {wp.meetingSpot ? ` (${wp.meetingSpot})` : ''}
                </option>
              ))}
            </select>

            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search breed, color, seller..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-stone-200 text-xs"
              />
            </div>

            <select
              value={speciesFilter}
              onChange={(e) => setSpeciesFilter(e.target.value as 'all' | Species)}
              className="px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs bg-white font-medium"
            >
              <option value="all">All Species</option>
              <option value="rabbit">🐇 Rabbits</option>
              <option value="cavy">🐹 Cavies</option>
            </select>

            {data.breeds.length > 0 && (
              <select
                value={selectedBreed}
                onChange={(e) => setSelectedBreed(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs bg-white font-medium"
              >
                <option value="all">All Breeds</option>
                {data.breeds.map((b) => (
                  <option key={b.breed} value={b.breed}>
                    {b.breed} ({b.count})
                  </option>
                ))}
              </select>
            )}

            <select
              value={sex}
              onChange={(e) => setSex(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs bg-white font-medium"
            >
              <option value="all">All Sexes</option>
              <option value="buck">Bucks / Boars</option>
              <option value="doe">Does / Sows</option>
            </select>

            <input
              type="number"
              min="0"
              placeholder="Max Price ($)"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="w-28 px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs"
            />

            <button type="submit" className="px-3.5 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">
              Filter
            </button>
          </form>

          {selectedPickupWp && (
            <div className="text-xs text-[#1B4332] bg-[#EDF6F0] border border-[#B7E4C7] rounded-xl px-3.5 py-2 font-medium">
              Showing for-sale animals that can reach <strong>{selectedPickupWp.city}</strong>
              {route.isRoundTrip
                ? ' (round-trip route — eligible in either direction).'
                : ' (the driver reaches the seller first).'}
            </div>
          )}

          {/* Available Rabbits Grid */}
          {data.listings.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center space-y-2">
              <ShoppingBag className="w-10 h-10 text-stone-300 mx-auto" />
              <p className="font-semibold text-stone-700">
                No for-sale animals currently match this route
                {selectedPickupWp ? ` for pickup at ${selectedPickupWp.city}` : ''}.
              </p>
              <p className="text-xs text-stone-500">
                Sellers along this route can list rabbits for sale or pin this route onto any for-sale rabbit to appear here.
              </p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {data.listings.map((r) => {
                const rabDisplayName = `${r.prefix ? `${r.prefix} ` : ''}${r.name}`;
                const isMine = Boolean(user && r.userId === user.id);
                const reserveQuery = new URLSearchParams({
                  tab: 'trains',
                  routeId: route.id,
                  driverPickup: r.boardingStopCity,
                  reserveStop: selectedPickupWp?.city || '',
                  rabbit: rabDisplayName,
                });
                const reserveUrl = `/deliveries?${reserveQuery}`;
                const msgUrl = `/community?tab=messages&message=${encodeURIComponent(r.userId)}&draft=${encodeURIComponent(buildMessageDraft(r, route, selectedPickupWp?.city || ''))}`;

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
                          <span className="text-5xl">{r.species === 'cavy' ? '🐹' : '🐇'}</span>
                        )}
                        <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-xl bg-[#1B4332] text-white font-extrabold text-xs shadow text-right">
                          <div>{r.priceCents ? formatCurrency(r.priceCents, r.currency) : 'Contact for Price'}</div>
                          {route.feePerHoleCents !== null && (
                            <div className="text-[10px] font-semibold text-[#D8F3DC]">
                              + {formatCurrency(route.feePerHoleCents, route.currency)}/hole
                            </div>
                          )}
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
                          {r.species === 'cavy' ? '🐹 ' : ''}
                          {formatSexLabel(r.sex, r.species)}
                        </span>
                      </div>

                      <div className="p-4 space-y-2">
                        <div>
                          <h3 className="font-bold text-base text-[#1C241E]">{rabDisplayName}</h3>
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
                            <span className="text-[11px] text-stone-500 inline-flex items-center gap-1 ml-1.5">
                              <MapPin className="w-3 h-3" /> {r.rabbitryLocation}
                            </span>
                          )}
                        </div>

                        {/* Boarding Stop Info */}
                        <div className="rounded-xl bg-[#EDF6F0] border border-[#B7E4C7] px-3 py-2 text-[11px] space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-bold text-[#1B4332] inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 shrink-0" /> Driver pickup from seller: {r.boardingStopCity}
                            </span>
                            {r.matchType === 'pinned' ? (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                                <Pin className="w-2.5 h-2.5" /> Seller Pinned
                              </span>
                            ) : r.matchType === 'seller_route' ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                Driver&apos;s Own
                              </span>
                            ) : r.sellerDistanceMiles !== null ? (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-800">
                                <Navigation className="w-2.5 h-2.5" /> {r.sellerDistanceMiles} mi from seller
                              </span>
                            ) : null}
                          </div>
                          {r.boardingStopSpot && (
                            <div className="text-[10px] text-stone-600 truncate">{r.boardingStopSpot}</div>
                          )}
                        </div>

                        {r.notes && <p className="text-xs text-stone-600 line-clamp-3">{r.notes}</p>}
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-2 flex flex-wrap gap-2">
                      {r.isPedigreePublic && (
                        <Link
                          to={`/p/${r.shareToken}`}
                          target="_blank"
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-[#EDF6F0] hover:bg-[#D8F3DC] text-[#1B4332] text-xs font-bold"
                        >
                          <GitFork className="w-3.5 h-3.5" /> Pedigree
                        </Link>
                      )}

                      {user ? (
                        <>
                          {route.openSpots > 0 && user.id !== route.userId && (
                            <Link
                              to={reserveUrl}
                              className="flex-1 inline-flex items-center justify-center gap-1 py-2 px-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                            >
                              <ExternalLink className="w-3.5 h-3.5" /> Request transport
                            </Link>
                          )}
                          {!isMine && (
                            <Link
                              to={msgUrl}
                              className="flex-1 inline-flex items-center justify-center gap-1 py-2 px-2.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-bold"
                            >
                              <MessageSquare className="w-3.5 h-3.5" /> Message Seller
                            </Link>
                          )}
                        </>
                      ) : (
                        <>
                          <Link
                            to={`/auth?mode=login&next=${encodeURIComponent(reserveUrl)}`}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-2 px-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                          >
                            Sign in to request transport
                          </Link>
                          <Link
                            to={`/r/${r.rabbitrySlug}`}
                            className="inline-flex items-center justify-center gap-1 py-2 px-2.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-bold"
                          >
                            Contact Seller
                          </Link>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );

  if (!standalone) return content;

  return (
    <div className="min-h-screen bg-[#F6F5F0]">
      <header className="bg-[#1B4332] text-white py-4 px-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <Link to="/home" className="inline-flex items-center gap-2 font-bold text-sm">
            <ArrowLeft className="w-4 h-4" /> 🐇 RabbitTree
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/marketplace" className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#D8F3DC] hover:bg-white/10">
              Marketplace
            </Link>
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

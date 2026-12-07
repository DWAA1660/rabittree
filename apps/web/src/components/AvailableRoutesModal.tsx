import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  DollarSign,
  ExternalLink,
  MapPin,
  MessageSquare,
  Navigation,
  Pin,
  Repeat,
  ShoppingBag,
  Truck,
  X,
} from 'lucide-react';
import { formatCurrency, type AvailableRouteSummary } from '@rabbittree/shared';
import { apiUrl } from '../lib/api';
import { RouteLoopMap } from './RouteLoopMap';

const ROUTE_TYPE_LABELS: Record<AvailableRouteSummary['routeType'], string> = {
  delivery_run: 'Delivery Run',
  show_run: 'ARBA Show Run',
  rabbit_train: 'Rabbit Train',
};

interface AvailableRoutesModalProps {
  rabbitId?: string;
  rabbitName: string;
  rabbitPriceCents?: number | null;
  sellerName: string;
  sellerLocation: string;
  sellerUserId: string;
  sellerSlug: string;
  effectiveRouteMeetMiles: number;
  buyerCity?: string;
  buyerMaxMiles?: number;
  routes: AvailableRouteSummary[];
  currency?: string;
  isSignedIn: boolean;
  isOwner: boolean;
  hasDiscussedWithSeller?: boolean;
  onClose: () => void;
  onMessageSeller?: () => void;
}

export function AvailableRoutesModal({
  rabbitId,
  rabbitName,
  rabbitPriceCents,
  sellerName,
  sellerLocation,
  sellerUserId,
  sellerSlug,
  effectiveRouteMeetMiles,
  buyerCity,
  buyerMaxMiles,
  routes,
  currency = 'USD',
  isSignedIn,
  isOwner,
  hasDiscussedWithSeller = false,
  onClose,
  onMessageSeller,
}: AvailableRoutesModalProps) {
  function buildMessageDraft(rt: AvailableRouteSummary) {
    const pricePart = rabbitPriceCents ? ` (${formatCurrency(rabbitPriceCents, currency)})` : '';
    const pickupPart = rt.buyerPickupCity ? `, with buyer pickup in ${rt.buyerPickupCity}` : '';
    return `Hi! I'm interested in ${rabbitName}${pricePart} and saw it can ride "${rt.title}" departing ${rt.departureDate} (driver pickup from the seller in ${rt.nearestStopCity}${pickupPart}). Is it still available?`;
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl border border-[#E5E2D8]">
        <div className="sticky top-0 z-10 bg-white px-4 sm:px-6 py-4 border-b border-stone-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-bold text-base sm:text-lg text-[#1C241E] flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#1B4332] shrink-0" />
              <span className="truncate">Possible Routes for {rabbitName}</span>
            </h2>
            <p className="text-xs text-stone-600 mt-0.5">
              Showing routes departing within the next <strong>3 weeks</strong> that pass within{' '}
              <strong>{effectiveRouteMeetMiles} miles</strong> of {sellerName}
              {sellerLocation ? ` (${sellerLocation})` : ''}.{' '}
              <span className="font-semibold text-amber-900">
                Possible option only — buyer must contact the route director to schedule and confirm a hole.
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close available routes"
            className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-500 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-3">
          {routes.length === 0 ? (
            <div className="p-6 text-center rounded-2xl bg-stone-50 border border-stone-200 space-y-2">
              <Truck className="w-8 h-8 text-stone-300 mx-auto" />
              <p className="text-sm font-semibold text-stone-700">
                No open delivery routes currently match this listing
                {buyerCity ? ` to ${buyerCity}` : ` within ${effectiveRouteMeetMiles} miles of this seller`}.
              </p>
              <p className="text-xs text-stone-500">
                Message the seller to coordinate local pickup or ask about upcoming show runs.
              </p>
            </div>
          ) : (
            routes.map((rt) => {
              const reserveQuery = new URLSearchParams({
                tab: 'trains',
                routeId: rt.id,
                driverPickup: rt.nearestStopCity,
                reserveStop: rt.buyerPickupCity || '',
                rabbit: rabbitName,
              });
              const reserveUrl = `/deliveries?${reserveQuery}`;
              const msgUrl = `/community?tab=messages&message=${encodeURIComponent(sellerUserId)}${rabbitId ? `&rabbit=${encodeURIComponent(rabbitId)}` : ''}&draft=${encodeURIComponent(buildMessageDraft(rt))}`;

              return (
                <div
                  key={rt.id}
                  className="rounded-2xl border border-[#E5E2D8] bg-[#FAF9F5] overflow-hidden"
                >
                  {rt.mapImageUrl && !rt.mapImageUrl.endsWith('.svg') ? (
                    <a
                      href={apiUrl(rt.mapImageUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="block border-b border-[#E5E2D8] bg-stone-100"
                    >
                      <img
                        src={apiUrl(rt.mapImageUrl)}
                        alt={`${rt.title} route map`}
                        className="w-full max-h-56 object-cover"
                      />
                    </a>
                  ) : (
                    <div className="border-b border-[#E5E2D8]">
                      <RouteLoopMap
                        title={rt.title}
                        origin={rt.origin}
                        originLat={rt.originLat}
                        originLon={rt.originLon}
                        destination={rt.destination}
                        destinationLat={rt.destinationLat}
                        destinationLon={rt.destinationLon}
                        stops={rt.stops}
                        heightClass="h-52"
                      />
                    </div>
                  )}
                  <div className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                          {ROUTE_TYPE_LABELS[rt.routeType] || 'Delivery Run'}
                        </span>
                        {rt.isPinned && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                            <Pin className="w-2.5 h-2.5" /> Seller Pinned
                          </span>
                        )}
                        {rt.isSellerRoute ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            Seller&apos;s Own Route
                          </span>
                        ) : rt.distanceMiles !== null ? (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                            <Navigation className="w-2.5 h-2.5" /> {rt.distanceMiles} mi from seller
                          </span>
                        ) : null}
                        {rt.isRoundTrip && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            <Repeat className="w-2.5 h-2.5" /> Round-Trip
                            {rt.direction === 'return' ? ' (Return leg)' : ''}
                          </span>
                        )}
                        {rt.maxDetourMiles !== undefined && rt.maxDetourMiles !== null && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                            {rt.maxDetourMiles > 0
                              ? `±${rt.maxDetourMiles} mi off-route detour`
                              : 'On-route stops only'}
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-sm text-[#1C241E] mt-1">{rt.title}</h3>
                      <div className="text-xs text-stone-600 mt-0.5">
                        <strong>{rt.origin}</strong> → <strong>{rt.destination}</strong>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-extrabold text-[#1B4332]">
                        {rt.openSpots} of {rt.totalSpots} spot{rt.totalSpots === 1 ? '' : 's'} open
                      </div>
                      {rt.feePerHoleCents !== null && (
                        <div className="text-[11px] text-stone-700 font-semibold inline-flex items-center gap-0.5">
                          <DollarSign className="w-3 h-3" />
                          {rabbitPriceCents
                            ? `${formatCurrency(rabbitPriceCents, currency)} + ${formatCurrency(rt.feePerHoleCents, currency)}/hole`
                            : `${formatCurrency(rt.feePerHoleCents, currency)} / hole`}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-600">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-stone-400" />
                      Departs <strong>{rt.departureDate}</strong>
                      {rt.returnDate ? ` – Returns ${rt.returnDate}` : ''}
                    </span>
                    <span>
                      Driver:{' '}
                      <Link
                        to={`/r/${rt.driverSlug}`}
                        className="font-semibold text-[#1B4332] hover:underline"
                      >
                        {rt.driverRabbitryName}
                      </Link>
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-2">
                    {rt.nearestStopCity && (
                      <div className="text-[11px] bg-white rounded-xl border border-stone-200 px-3 py-2 text-stone-700">
                        <div className="font-bold text-[#1B4332] text-[10px] uppercase tracking-wide">
                          Driver pickup from seller
                        </div>
                        <div className="font-semibold text-[#1C241E]">
                          {rt.nearestStopCity}
                          {rt.nearestStopSpot ? ` (${rt.nearestStopSpot})` : ''}
                        </div>
                        {rt.distanceMiles !== null && !rt.isSellerRoute && (
                          <div className="text-[10px] text-stone-500">{rt.distanceMiles} mi from seller</div>
                        )}
                      </div>
                    )}

                    {rt.buyerPickupCity && (
                      <div className="text-[11px] bg-[#EDF6F0] rounded-xl border border-[#B7E4C7] px-3 py-2 text-stone-700">
                        <div className="font-bold text-[#1B4332] text-[10px] uppercase tracking-wide flex items-center gap-1">
                          <ArrowRight className="w-3 h-3" /> Your pickup from driver
                        </div>
                        <div className="font-semibold text-[#1C241E]">
                          {rt.buyerPickupCity}
                          {rt.buyerPickupSpot ? ` (${rt.buyerPickupSpot})` : ''}
                        </div>
                        {rt.buyerDistanceMiles !== null && rt.buyerDistanceMiles !== undefined && (
                          <div className="text-[10px] text-emerald-800 font-semibold">
                            {rt.buyerDistanceMiles} mi from you
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {rt.stops.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {rt.stops.map((st, idx) => (
                        <span
                          key={`${rt.id}-${idx}`}
                          className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-lg bg-white border border-stone-200 text-stone-700"
                        >
                          <MapPin className="w-3 h-3 text-[#1B4332] shrink-0" />
                          {st.city}
                        </span>
                      ))}
                    </div>
                  )}

                  {isSignedIn && !isOwner && !hasDiscussedWithSeller && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-950 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong>Step 1:</strong> Discuss this animal &amp; pickup with <strong>{sellerName}</strong> before sending a delivery request.
                      </span>
                    </div>
                  )}

                  <div className="pt-1 flex flex-wrap gap-2">
                    {isSignedIn ? (
                      <>
                        {!isOwner && !hasDiscussedWithSeller ? (
                          onMessageSeller ? (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onMessageSeller();
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" /> Message Breeder First
                            </button>
                          ) : (
                            <Link
                              to={msgUrl}
                              onClick={onClose}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                            >
                              <MessageSquare className="w-3.5 h-3.5" /> Message Breeder First
                            </Link>
                          )
                        ) : (
                          <Link
                            to={reserveUrl}
                            onClick={onClose}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Request a Hole
                          </Link>
                        )}
                        <Link
                          to={`/community?tab=messages&message=${encodeURIComponent(rt.driverUserId)}&draft=${encodeURIComponent(`Hi! I'm interested in scheduling a hole on "${rt.title}" (${rt.departureDate}) for ${rabbitName} from ${sellerName} (${sellerLocation}).`)}`}
                          onClick={onClose}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-bold"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Contact Route Director
                        </Link>
                      </>
                    ) : (
                      <Link
                        to={`/auth?mode=login&next=${encodeURIComponent(reserveUrl)}`}
                        onClick={onClose}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                      >
                        Sign in to request a hole
                      </Link>
                    )}

                    <Link
                      to={`/routes/${rt.id}`}
                      onClick={onClose}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EDF6F0] hover:bg-[#D8F3DC] text-[#1B4332] text-xs font-bold"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" /> Browse Route Rabbits
                    </Link>

                    {!isOwner &&
                      (isSignedIn ? (
                        <Link
                          to={msgUrl}
                          onClick={onClose}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Message Seller
                        </Link>
                      ) : onMessageSeller ? (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onMessageSeller();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Ask Seller About This Route
                        </button>
                      ) : (
                        <Link
                          to={`/r/${sellerSlug}`}
                          onClick={onClose}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold"
                        >
                          Contact Seller
                        </Link>
                      ))}
                  </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

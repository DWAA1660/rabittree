import React from 'react';
import { Link } from 'react-router-dom';
import { Calendar, DollarSign, ExternalLink, MapPin, MessageSquare, Navigation, Truck, X } from 'lucide-react';
import { formatCurrency, type AvailableRouteSummary } from '@rabbittree/shared';

const ROUTE_TYPE_LABELS: Record<AvailableRouteSummary['routeType'], string> = {
  delivery_run: 'Delivery Run',
  show_run: 'ARBA Show Run',
  rabbit_train: 'Rabbit Train',
};

interface AvailableRoutesModalProps {
  rabbitName: string;
  sellerName: string;
  sellerLocation: string;
  sellerUserId: string;
  sellerSlug: string;
  effectiveRouteMeetMiles: number;
  routes: AvailableRouteSummary[];
  currency?: string;
  isSignedIn: boolean;
  isOwner: boolean;
  onClose: () => void;
  onMessageSeller?: () => void;
}

export function AvailableRoutesModal({
  rabbitName,
  sellerName,
  sellerLocation,
  sellerUserId,
  sellerSlug,
  effectiveRouteMeetMiles,
  routes,
  currency = 'USD',
  isSignedIn,
  isOwner,
  onClose,
  onMessageSeller,
}: AvailableRoutesModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl border border-[#E5E2D8]">
        <div className="sticky top-0 z-10 bg-white px-4 sm:px-6 py-4 border-b border-stone-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-bold text-base sm:text-lg text-[#1C241E] flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#1B4332] shrink-0" />
              <span className="truncate">Available Routes for {rabbitName}</span>
            </h2>
            <p className="text-xs text-stone-600 mt-0.5">
              {sellerName}
              {sellerLocation ? ` (${sellerLocation})` : ''} will drive up to{' '}
              <strong>{effectiveRouteMeetMiles} miles</strong> to drop this rabbit off at a route.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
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
                No open delivery routes currently pass within {effectiveRouteMeetMiles} miles of this seller.
              </p>
              <p className="text-xs text-stone-500">
                Message the seller to coordinate local pickup or ask about upcoming show runs.
              </p>
            </div>
          ) : (
            routes.map((rt) => (
              <div
                key={rt.id}
                className="rounded-2xl border border-[#E5E2D8] bg-[#FAF9F5] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                        {ROUTE_TYPE_LABELS[rt.routeType] || 'Delivery Run'}
                      </span>
                      {rt.isSellerRoute ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          Seller&apos;s Own Route
                        </span>
                      ) : rt.distanceMiles !== null ? (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                          <Navigation className="w-2.5 h-2.5" /> {rt.distanceMiles} mi from seller
                        </span>
                      ) : null}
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
                      <div className="text-[11px] text-stone-600 inline-flex items-center gap-0.5">
                        <DollarSign className="w-3 h-3" />
                        {formatCurrency(rt.feePerHoleCents, currency)} / hole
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

                {rt.nearestStopCity && (
                  <div className="text-[11px] bg-white rounded-xl border border-stone-200 px-3 py-2 text-stone-700">
                    <span className="font-bold text-[#1B4332]">Closest drop-off point for seller:</span>{' '}
                    {rt.nearestStopCity}
                    {rt.nearestStopSpot ? ` (${rt.nearestStopSpot})` : ''}
                  </div>
                )}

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

                <div className="pt-1 flex flex-wrap gap-2">
                  {isSignedIn ? (
                    <Link
                      to={`/deliveries?tab=trains&q=${encodeURIComponent(rt.title)}`}
                      onClick={onClose}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> View &amp; Reserve Spot
                    </Link>
                  ) : (
                    <Link
                      to="/auth?mode=register"
                      onClick={onClose}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold"
                    >
                      Sign Up to Reserve Route Spot
                    </Link>
                  )}
                  {!isOwner &&
                    (onMessageSeller ? (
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
                    ) : isSignedIn ? (
                      <Link
                        to={`/community?tab=messages&message=${sellerUserId}`}
                        onClick={onClose}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Message Seller
                      </Link>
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
            ))
          )}
        </div>
      </div>
    </div>
  );
}

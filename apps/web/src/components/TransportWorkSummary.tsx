import React from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Truck } from 'lucide-react';
import { formatRouteEta, type DeliveryRoute } from '@rabbittree/shared';
import { upcomingRouteStops } from '../lib/transportWorkspace';

export function TransportWorkSummary({ routes, driverRequests, buyerDecisions, sellerDecisions }: {
  routes: DeliveryRoute[];
  driverRequests: number | null;
  buyerDecisions: number;
  sellerDecisions: number;
}) {
  const stops = upcomingRouteStops(routes);
  return (
    <section aria-labelledby="transport-work" className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <h2 id="transport-work" className="font-bold text-[#1C241E]">Transporter Dashboard</h2>
          <p className="text-sm text-stone-600">Review decisions and see upcoming stops. Create or edit routes in My Routes.</p>
        </div>
        <Link className="workspace-button" to="/deliveries?tab=routes"><Truck size={16} /> Manage My Routes</Link>
      </div>
      <div aria-label="Action reminders" className="flex flex-wrap gap-2 text-sm">
        <a className="workspace-button" href="#driver-transport-requests">
          {driverRequests === null ? 'Driver requests unavailable' :
            `${driverRequests} driver request${driverRequests === 1 ? '' : 's'} to review`}
        </a>
        {buyerDecisions > 0 && (
          <a className="workspace-button" href="#buyer-transport-requests">{buyerDecisions} buyer drop-off change{buyerDecisions === 1 ? '' : 's'}</a>
        )}
        {sellerDecisions > 0 && (
          <a className="workspace-button" href="#seller-transport-requests">{sellerDecisions} seller pickup decision{sellerDecisions === 1 ? '' : 's'}</a>
        )}
      </div>
      <div>
        <h3 className="font-semibold text-sm text-[#1C241E]">Upcoming route stops</h3>
        {stops.length === 0 ? (
          <p className="text-sm text-stone-600">No upcoming stops on open or in-transit routes.</p>
        ) : (
          <ol className="divide-y divide-stone-100 text-sm">
            {stops.slice(0, 6).map(({ route, stop, index, date }) => (
              <li key={`${route.id}:${index}`} className="flex items-start gap-2 py-2">
                <MapPin size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-[#1B4332]" />
                <div>
                  <strong>{stop.city}</strong>{stop.meetingSpot ? ` · ${stop.meetingSpot}` : ''}
                  <p className="text-xs text-stone-600">
                    {route.title} · {stop.eta ? formatRouteEta(stop.eta, stop.timeZone) : `${date}, ETA not set`}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

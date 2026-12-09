import { useId } from 'react';
import { formatRouteEta, type DeliveryRoute } from '@rabbittree/shared';

interface ItineraryStop {
  city: string;
  meetingSpot?: string;
  eta?: string;
  timeZone?: string | null;
  lat?: number | null;
  lon?: number | null;
}

function legMiles(previous: ItineraryStop, next: ItineraryStop): number | null {
  const { lat: a, lon: b } = previous;
  const { lat: c, lon: d } = next;
  if (a == null || b == null || c == null || d == null || ![a, b, c, d].every(Number.isFinite)) return null;
  const radians = Math.PI / 180;
  const halfChord = Math.sin((c - a) * radians / 2) ** 2
    + Math.cos(a * radians) * Math.cos(c * radians) * Math.sin((d - b) * radians / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(Math.min(1, halfChord)));
}

export function deliveryItinerary(route: DeliveryRoute): ItineraryStop[] {
  const origin = { city: route.origin, lat: route.originLat, lon: route.originLon };
  const destination = { city: route.destination, lat: route.destinationLat, lon: route.destinationLon };
  const outbound = route.stops.filter((stop) => stop.leg !== 'return');
  const inbound = route.stops.filter((stop) => stop.leg === 'return');
  const result: ItineraryStop[] = [];
  // A verified stop at an endpoint may contain its meeting point and ETA.
  if (outbound[0]?.city !== origin.city) result.push(origin);
  result.push(...outbound);
  if (outbound.at(-1)?.city !== destination.city) result.push(destination);
  result.push(...inbound);
  if (inbound.length && inbound.at(-1)?.city !== origin.city) result.push(origin);
  return result.filter((stop) => stop.city);
}

export function RouteItinerary({ stops, departure, notes }: {
  stops: ItineraryStop[];
  departure: string;
  notes?: string;
}) {
  const heading = useId();
  if (!stops.length) return null;
  return (
    <section aria-labelledby={heading} className="min-w-0 px-4 py-3 space-y-2 bg-white text-stone-800 [overflow-wrap:anywhere]">
      <h3 id={heading} className="text-sm font-bold">Text itinerary</h3>
      <p className="text-xs">Departs {departure}. Distances are straight-line estimates, not driving miles.</p>
      <ol className="list-decimal pl-5 space-y-1.5 text-xs">
        {stops.map((stop, index) => {
          const miles = index > 0 ? legMiles(stops[index - 1], stop) : null;
          return (
            <li key={index} className="pl-0.5">
              <strong>{stop.city}</strong>
              {stop.eta && <span> · {formatRouteEta(stop.eta, stop.timeZone)}</span>}
              {index > 0 && <div>{miles === null ? 'Distance not available' : `About ${Math.round(miles).toLocaleString()} mi from previous stop`}</div>}
              {stop.meetingSpot && <div>Handoff: {stop.meetingSpot}</div>}
            </li>
          );
        })}
      </ol>
      {notes && <p className="text-xs"><strong>Handoff instructions:</strong> {notes}</p>}
    </section>
  );
}

import type { DeliveryRoute } from './types.js';

// Route ETA values are wall times at the stop, not instants in the viewer's zone.
export function isRouteTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 100 || !/^(?:[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+|UTC)$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function stopEtaOutsideRoute(eta: string, start?: string | null, end?: string | null): boolean {
  const date = /^\d{4}-\d{2}-\d{2}(?=T)/.exec(eta)?.[0];
  return Boolean(date && ((start && date < start) || (end && date > end)));
}

export function formatRouteEta(eta: string, timeZone?: string | null): string {
  if (!eta) return '';
  const timestamp = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i.exec(eta);
  // Use UTC purely as a display coordinate to keep the original wall-time components.
  const wallDate = timestamp && new Date(`${timestamp[1]}Z`);
  const display = wallDate && Number.isFinite(wallDate.getTime())
    ? new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }).format(wallDate)
    : eta;
  const suffix = timestamp?.[2];
  return `${display} (${suffix ? `UTC${suffix.toUpperCase() === 'Z' ? '' : suffix}` : timeZone || 'time zone not specified'})`;
}

/** Public reservation options a buyer confirms, independent of private or viewer-specific route metadata. */
export function reservationRouteRevision(route: DeliveryRoute): string {
  return JSON.stringify([
    route.status, route.origin, route.destination, route.departureDate, route.departureTimeZone ?? null, route.returnDate ?? null,
    route.stops.map((stop) => [stop.city, stop.meetingSpot, stop.eta, stop.timeZone ?? null, stop.leg ?? null]),
    route.acceptedSpecies ?? 'both', route.totalSpots, route.bookedSpots,
    route.rabbitSpots ?? 0, route.cavySpots ?? 0, route.bookedRabbitSpots ?? 0, route.bookedCavySpots ?? 0,
    route.maxDetourMiles ?? 25, route.feePerHoleCents ?? null,
  ]);
}

export function reservationRouteCities(route: DeliveryRoute): string[] {
  return Array.from(new Set([route.origin, ...route.stops.map((stop) => stop.city), route.destination].filter(Boolean)));
}

export function reservationAvailability(route: DeliveryRoute, species: 'rabbit' | 'cavy'): number {
  if ((species === 'rabbit' && route.acceptedSpecies === 'cavies') ||
      (species === 'cavy' && route.acceptedSpecies === 'rabbits')) return 0;
  if (!(route.rabbitSpots || route.cavySpots)) return Math.max(0, route.totalSpots - route.bookedSpots);
  return species === 'rabbit' ? Math.max(0, (route.rabbitSpots ?? 0) - (route.bookedRabbitSpots ?? 0)) :
    Math.max(0, (route.cavySpots ?? 0) - (route.bookedCavySpots ?? 0));
}

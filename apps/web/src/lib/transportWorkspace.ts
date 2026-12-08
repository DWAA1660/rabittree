import { isRouteTimeZone, localDateKey, type DeliveryRoute, type RouteReservation, type RouteStop } from '@rabbittree/shared';

export const managedRouteGroups = [
  { key: 'drafts', label: 'Draft routes', empty: 'No draft routes.' },
  { key: 'active', label: 'Published and active routes', empty: 'No published or active routes.' },
  { key: 'past', label: 'Past routes', empty: 'No completed, cancelled, or departed routes.' },
] as const;

export function transportView(requested: string | null) {
  if (requested === 'handoffs') return 'pickups';
  return requested === 'routes' || requested === 'pickups' || requested === 'dash' ? requested : 'trains';
}

function zoneDay(now: Date, timeZone: string | null | undefined) {
  return localDateKey(now, isRouteTimeZone(timeZone) ? timeZone : undefined);
}

function isClosed(route: DeliveryRoute, now: Date) {
  const end = route.returnDate || route.departureDate;
  return route.status === 'completed' || route.status === 'cancelled' ||
    (route.status === 'open' && Boolean(end) && end < zoneDay(now, route.departureTimeZone));
}

export function groupManagedRoutes(routes: DeliveryRoute[], now = new Date()) {
  const groups: Record<(typeof managedRouteGroups)[number]['key'], DeliveryRoute[]> = {
    drafts: [], active: [], past: [],
  };
  for (const route of routes) {
    const group = route.status === 'planned' ? 'drafts' : isClosed(route, now) ? 'past' : 'active';
    groups[group].push(route);
  }
  for (const list of [groups.drafts, groups.active]) {
    list.sort((left, right) => left.departureDate.localeCompare(right.departureDate));
  }
  groups.past.sort((left, right) => right.departureDate.localeCompare(left.departureDate));
  return groups;
}

export function requiresDriverDecision(reservation: Pick<RouteReservation, 'status' | 'workflowStage'>) {
  return reservation.status === 'pending' &&
    (!reservation.workflowStage || reservation.workflowStage === 'transporter_review');
}

export function upcomingRouteStops(routes: DeliveryRoute[], now = new Date()) {
  const result: Array<{ route: DeliveryRoute; stop: RouteStop; index: number; date: string }> = [];
  for (const route of groupManagedRoutes(routes, now).active) {
    const day = zoneDay(now, route.departureTimeZone);
    route.stops.forEach((stop, index) => {
      const date = /^\d{4}-\d{2}-\d{2}(?=T)/.exec(stop.eta)?.[0];
      if (date ? date < zoneDay(now, stop.timeZone || route.departureTimeZone) : route.departureDate < day) return;
      result.push({ route, stop, index, date: date || route.departureDate });
    });
  }
  return result.sort((left, right) => left.date.localeCompare(right.date) ||
    left.route.departureDate.localeCompare(right.route.departureDate) || left.index - right.index);
}

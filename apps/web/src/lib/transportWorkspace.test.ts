import { expect, it } from 'vitest';
import type { DeliveryRoute } from '@rabbittree/shared';
import { groupManagedRoutes, requiresDriverDecision, transportView, upcomingRouteStops } from './transportWorkspace';

const now = new Date('2026-12-08T02:00:00Z');
function route(id: string, status: DeliveryRoute['status'], departureDate: string): DeliveryRoute {
  return {
    id, status, departureDate, title: id, userId: 'tester', routeType: 'rabbit_train',
    createdAt: '2026-11-25', departureTimeZone: 'America/Denver', returnDate: null,
    origin: 'Cody', destination: 'Billings', totalSpots: 4, bookedSpots: 1, feePerHoleCents: null,
    isPublic: status !== 'planned', notes: '', stops: [{ city: 'Billings', meetingSpot: '', eta: `${departureDate}T18:00`, timeZone: 'America/Denver' }],
  };
}

it('separates drafts, active routes and history using the route-local day', () => {
  const draft = route('Draft', 'planned', '2026-12-09');
  const today = route('Today in Denver', 'open', '2026-12-07');
  const past = route('Old open route', 'open', '2026-12-05');
  const returned = route('Finished', 'completed', '2026-12-06');
  const transit = route('In transit', 'in_transit', '2026-12-06');
  transit.stops = [
    { city: 'Previous stop', meetingSpot: '', eta: '2026-12-06T18:00' },
    { city: 'Next stop', meetingSpot: '', eta: '2026-12-09T11:00', timeZone: 'America/Denver' },
  ];
  const routes = [returned, today, past, transit, draft];
  expect(groupManagedRoutes(routes, now)).toEqual({ drafts:[draft], active:[transit, today], past:[returned, past] });
  expect(upcomingRouteStops(routes, now).map(({ stop }) => stop.city)).toEqual(['Billings', 'Next stop']);
});

it('keeps transports awaiting buyer or seller action out of driver decisions', () => {
  expect(requiresDriverDecision({ status: 'pending', workflowStage: 'transporter_review' })).toBe(true);
  expect(requiresDriverDecision({ status: 'pending' })).toBe(true);
  expect(requiresDriverDecision({ status: 'pending', workflowStage: 'buyer_confirm_dropoff' })).toBe(false);
  expect(requiresDriverDecision({ status: 'pending', workflowStage: 'seller_review' })).toBe(false);
  expect(requiresDriverDecision({ status: 'approved', workflowStage: 'confirmed' })).toBe(false);
  expect(transportView('dash')).toBe('dash');
  expect(transportView('routes')).toBe('routes');
  expect(transportView('handoffs')).toBe('pickups');
  expect(transportView('wrong')).toBe('trains');
});

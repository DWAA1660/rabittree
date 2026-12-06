import { describe, it, expect } from 'vitest';
import type { RabbitRoutePin } from '@rabbittree/shared';
import {
  buildRouteWaypoints,
  computeLocalPickupDistance,
  matchAvailableRoutesForListing,
  type ActivePublicRoute,
} from './routeMatching.js';

function makeRoute(overrides: Partial<ActivePublicRoute> = {}): ActivePublicRoute {
  const origin = overrides.origin ?? 'Billings, Montana';
  const originLat = overrides.originLat ?? 45.7833;
  const originLon = overrides.originLon ?? -108.5007;
  const destination = overrides.destination ?? 'Denver, Colorado';
  const destinationLat = overrides.destinationLat ?? 39.7392;
  const destinationLon = overrides.destinationLon ?? -104.9903;
  const stops = overrides.stops ?? [
    {
      city: 'Casper, Wyoming',
      meetingSpot: 'Central Wyoming Fairgrounds',
      eta: '2026-12-20T12:00',
      lat: 42.8501,
      lon: -106.3252,
    },
  ];
  const returnDate = overrides.returnDate ?? null;

  return {
    id: overrides.id ?? 'rte_1',
    userId: overrides.userId ?? 'driver_1',
    title: overrides.title ?? 'Billings to Denver Rabbit Train',
    routeType: overrides.routeType ?? 'rabbit_train',
    departureDate: overrides.departureDate ?? '2026-12-20',
    returnDate,
    isRoundTrip: Boolean(returnDate),
    origin,
    originLat,
    originLon,
    destination,
    destinationLat,
    destinationLon,
    stops,
    waypoints: buildRouteWaypoints({
      origin,
      originLat,
      originLon,
      destination,
      destinationLat,
      destinationLon,
      stops,
    }),
    totalSpots: overrides.totalSpots ?? 6,
    bookedSpots: overrides.bookedSpots ?? 1,
    openSpots: overrides.openSpots ?? 5,
    feePerHoleCents: overrides.feePerHoleCents ?? 3500,
    status: overrides.status ?? 'open',
    notes: overrides.notes ?? '',
    driverRabbitryName: overrides.driverRabbitryName ?? 'Mountain Express',
    driverSlug: overrides.driverSlug ?? 'mountain-express',
    driverOwnerName: overrides.driverOwnerName ?? 'Sam',
    driverLocation: overrides.driverLocation ?? 'Billings, Montana',
    currency: overrides.currency ?? 'USD',
  };
}

describe('Two-sided route matching, direction rules, and seller-pinned routes', () => {
  it('builds deduplicated ordered waypoints from origin, stops, and destination', () => {
    const wps = buildRouteWaypoints({
      origin: 'Billings, Montana',
      originLat: 45.7833,
      originLon: -108.5007,
      destination: 'Denver, Colorado',
      destinationLat: 39.7392,
      destinationLon: -104.9903,
      stops: [
        { city: 'Billings, Montana', meetingSpot: 'MetraPark Arena', eta: '2026-12-20T08:00', lat: 45.802, lon: -108.481 },
        { city: 'Casper, Wyoming', meetingSpot: 'Fairgrounds', eta: '2026-12-20T12:00', lat: 42.8501, lon: -106.3252 },
      ],
    });
    expect(wps.map((w) => w.city)).toEqual(['Billings, Montana', 'Casper, Wyoming', 'Denver, Colorado']);
    expect(wps[0].meetingSpot).toBe('MetraPark Arena');
    expect(wps[0].index).toBe(0);
    expect(wps[1].index).toBe(1);
    expect(wps[2].index).toBe(2);
  });

  it('enforces stop direction on one-way routes and allows both directions on round-trip routes', () => {
    const oneWay = makeRoute({ id: 'rte_oneway', returnDate: null });
    const roundTrip = makeRoute({ id: 'rte_roundtrip', returnDate: '2026-12-22' });

    const billingsSeller = {
      userId: 'seller_1',
      location: 'Billings, Montana',
      lat: 45.7833,
      lon: -108.5007,
      maxMeetMiles: 50,
    };
    const denverSeller = {
      userId: 'seller_2',
      location: 'Denver, Colorado',
      lat: 39.7392,
      lon: -104.9903,
      maxMeetMiles: 50,
    };

    const denverBuyer = { city: 'Denver, Colorado', lat: 39.7392, lon: -104.9903, maxMiles: 50 };
    const billingsBuyer = { city: 'Billings, Montana', lat: 45.7833, lon: -108.5007, maxMiles: 50 };

    // Billings seller -> Denver buyer works on one-way route (outbound)
    const outboundMatches = matchAvailableRoutesForListing(billingsSeller, undefined, [oneWay], denverBuyer);
    expect(outboundMatches).toHaveLength(1);
    expect(outboundMatches[0].direction).toBe('outbound');
    expect(outboundMatches[0].nearestStopCity).toBe('Billings, Montana');
    expect(outboundMatches[0].buyerPickupCity).toBe('Denver, Colorado');

    // Denver seller -> Billings buyer FAILS on one-way Billings->Denver route
    const reverseOneWay = matchAvailableRoutesForListing(denverSeller, undefined, [oneWay], billingsBuyer);
    expect(reverseOneWay).toHaveLength(0);

    // Denver seller -> Billings buyer SUCCEEDS on round-trip route (return leg)
    const reverseRoundTrip = matchAvailableRoutesForListing(denverSeller, undefined, [roundTrip], billingsBuyer);
    expect(reverseRoundTrip).toHaveLength(1);
    expect(reverseRoundTrip[0].direction).toBe('return');
    expect(reverseRoundTrip[0].isRoundTrip).toBe(true);
    expect(reverseRoundTrip[0].nearestStopCity).toBe('Denver, Colorado');
    expect(reverseRoundTrip[0].buyerPickupCity).toBe('Billings, Montana');
  });

  it('matches seller-pinned routes outside radius using the required boarding stop', () => {
    const oneWay = makeRoute({ id: 'rte_oneway', returnDate: null });
    // Seller in Bozeman MT (>120 mi from Billings, and routeMeetMiles=0 so auto-matching is off)
    const bozemanSeller = {
      userId: 'seller_3',
      location: 'Bozeman, Montana',
      lat: 45.677,
      lon: -111.0429,
      maxMeetMiles: 0,
    };
    const pin: RabbitRoutePin = {
      id: 'rpin_1',
      rabbitId: 'rab_1',
      routeId: 'rte_oneway',
      boardingStopIndex: 1,
      boardingStopCity: 'Casper, Wyoming',
      boardingStopSpot: 'Central Wyoming Fairgrounds',
      createdAt: '2026-12-06T00:00:00Z',
    };
    const pins = new Map<string, RabbitRoutePin>([[pin.routeId, pin]]);

    const denverBuyer = { city: 'Denver, Colorado', lat: 39.7392, lon: -104.9903, maxMiles: 50 };
    const billingsBuyer = { city: 'Billings, Montana', lat: 45.7833, lon: -108.5007, maxMiles: 50 };

    // Boards at Casper (index 1) -> reaches Denver (index 2)
    const toDenver = matchAvailableRoutesForListing(bozemanSeller, pins, [oneWay], denverBuyer);
    expect(toDenver).toHaveLength(1);
    expect(toDenver[0].isPinned).toBe(true);
    expect(toDenver[0].nearestStopCity).toBe('Casper, Wyoming');
    expect(toDenver[0].buyerPickupCity).toBe('Denver, Colorado');

    // Boards at Casper (index 1) -> cannot go backward to Billings (index 0) on one-way route
    const toBillings = matchAvailableRoutesForListing(bozemanSeller, pins, [oneWay], billingsBuyer);
    expect(toBillings).toHaveLength(0);
  });

  it('computes direct local pickup distance for nearby sellers', () => {
    const lovelandSeller = { location: 'Loveland, Colorado', lat: 40.3978, lon: -105.075 };
    const fortCollinsBuyer = { city: 'Fort Collins, Colorado', lat: 40.5853, lon: -105.0844, maxMiles: 50 };
    const dist = computeLocalPickupDistance(lovelandSeller, fortCollinsBuyer);
    expect(dist).not.toBeNull();
    expect(dist!).toBeLessThan(20);
  });
});

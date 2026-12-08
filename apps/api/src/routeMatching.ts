import type {
  AvailableRouteSummary,
  PublicRouteDetail,
  RabbitRoutePin,
  RouteAvailableRabbit,
  RouteStatus,
  RouteStop,
  RouteWaypoint,
} from '@rabbittree/shared';
import type { DB } from './db.js';
import { mapRabbit } from './mappers.js';

export function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3958.7613;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function normalizeCityToken(raw: string): string {
  return raw.toLowerCase().split(',')[0].replace(/[^a-z0-9\s]/g, '').trim();
}

export interface ActivePublicRoute {
  id: string;
  userId: string;
  title: string;
  routeType: 'delivery_run' | 'show_run' | 'rabbit_train';
  departureDate: string;
  departureTimeZone?: string | null;
  returnDate: string | null;
  isRoundTrip: boolean;
  origin: string;
  originLat: number | null;
  originLon: number | null;
  destination: string;
  destinationLat: number | null;
  destinationLon: number | null;
  stops: RouteStop[];
  waypoints: RouteWaypoint[];
  totalSpots: number;
  bookedSpots: number;
  openSpots: number;
  acceptedSpecies?: 'rabbits' | 'cavies' | 'both';
  rabbitSpots?: number;
  cavySpots?: number;
  bookedRabbitSpots?: number;
  bookedCavySpots?: number;
  maxDetourMiles?: number;
  feePerHoleCents: number | null;
  status: RouteStatus;
  notes: string;
  mapImageUrl?: string | null;
  driverRabbitryName: string;
  driverSlug: string;
  driverOwnerName: string;
  driverLocation: string;
  currency: string;
}

export interface BuyerLocationFilter {
  city: string;
  lat: number | null;
  lon: number | null;
  maxMiles: number;
}

export interface SellerLocationInfo {
  userId: string;
  location: string;
  lat: number | null;
  lon: number | null;
  maxMeetMiles: number;
  species?: 'rabbit' | 'cavy';
}

export interface SellerBoardingOption {
  stopIndex: number;
  city: string;
  spot: string;
  distanceMiles: number | null;
  matchType: 'seller_route' | 'pinned' | 'auto_radius';
}

export function buildRouteWaypoints(route: {
  origin: string;
  originLat?: number | null;
  originLon?: number | null;
  destination: string;
  destinationLat?: number | null;
  destinationLon?: number | null;
  stops: RouteStop[];
}): RouteWaypoint[] {
  const list: Array<Omit<RouteWaypoint, 'index'>> = [];
  const originCity = (route.origin || '').trim();
  const destCity = (route.destination || '').trim();
  const originToken = normalizeCityToken(originCity);
  const destToken = normalizeCityToken(destCity);

  if (originCity) {
    list.push({
      city: originCity,
      meetingSpot: '',
      eta: '',
      lat: route.originLat !== undefined && route.originLat !== null && Number.isFinite(Number(route.originLat)) ? Number(route.originLat) : null,
      lon: route.originLon !== undefined && route.originLon !== null && Number.isFinite(Number(route.originLon)) ? Number(route.originLon) : null,
      kind: 'origin',
    });
  }

  for (let i = 0; i < (route.stops || []).length; i++) {
    const st = route.stops[i];
    const stCity = (st.city || '').trim();
    if (!stCity) continue;
    const stToken = normalizeCityToken(stCity);
    const stLat = st.lat !== undefined && st.lat !== null && Number.isFinite(Number(st.lat)) ? Number(st.lat) : null;
    const stLon = st.lon !== undefined && st.lon !== null && Number.isFinite(Number(st.lon)) ? Number(st.lon) : null;

    if (i === 0 && list.length === 1 && originToken && stToken === originToken) {
      list[0] = {
        ...list[0],
        meetingSpot: st.meetingSpot || list[0].meetingSpot,
        eta: st.eta || list[0].eta,
        timeZone: st.timeZone ?? null,
        lat: stLat ?? list[0].lat,
        lon: stLon ?? list[0].lon,
      };
      continue;
    }

    list.push({
      city: stCity,
      meetingSpot: st.meetingSpot || '',
      eta: st.eta || '',
      timeZone: st.timeZone ?? null,
      lat: stLat,
      lon: stLon,
      kind: 'stop',
    });
  }

  if (destCity) {
    const last = list[list.length - 1];
    const dLat = route.destinationLat !== undefined && route.destinationLat !== null && Number.isFinite(Number(route.destinationLat)) ? Number(route.destinationLat) : null;
    const dLon = route.destinationLon !== undefined && route.destinationLon !== null && Number.isFinite(Number(route.destinationLon)) ? Number(route.destinationLon) : null;
    if (last && destToken && normalizeCityToken(last.city) === destToken && list.length > 1) {
      list[list.length - 1] = {
        ...last,
        lat: last.lat ?? dLat,
        lon: last.lon ?? dLon,
        kind: 'destination',
      };
    } else if (!last || !destToken || normalizeCityToken(last.city) !== destToken) {
      list.push({
        city: destCity,
        meetingSpot: '',
        eta: '',
        lat: dLat,
        lon: dLon,
        kind: 'destination',
      });
    }
  }

  return list.map((wp, index) => ({ ...wp, index }));
}

export function hydrateRouteRow(row: any): ActivePublicRoute {
  let stops: RouteStop[] = [];
  try {
    stops = JSON.parse(row.stops_json || '[]');
  } catch {
    stops = [];
  }
  const originLat = row.origin_lat !== null && row.origin_lat !== undefined ? Number(row.origin_lat) : null;
  const originLon = row.origin_lon !== null && row.origin_lon !== undefined ? Number(row.origin_lon) : null;
  const destinationLat = row.destination_lat !== null && row.destination_lat !== undefined ? Number(row.destination_lat) : null;
  const destinationLon = row.destination_lon !== null && row.destination_lon !== undefined ? Number(row.destination_lon) : null;
  const totalSpots = Number(row.total_spots || 0);
  const bookedSpots = Number(row.booked_spots || 0);
  const returnDate = row.return_date ? String(row.return_date) : null;

  const waypoints = buildRouteWaypoints({
    origin: row.origin || '',
    originLat,
    originLon,
    destination: row.destination || '',
    destinationLat,
    destinationLon,
    stops,
  });

  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    routeType: row.route_type || 'delivery_run',
    departureDate: row.departure_date,
    departureTimeZone: row.departure_time_zone || null,
    returnDate,
    isRoundTrip: Boolean(returnDate),
    origin: row.origin || '',
    originLat,
    originLon,
    destination: row.destination || '',
    destinationLat,
    destinationLon,
    stops,
    waypoints,
    totalSpots,
    bookedSpots,
    openSpots: Math.max(0, totalSpots - bookedSpots),
    acceptedSpecies: (row.accepted_species || 'both') as 'rabbits' | 'cavies' | 'both',
    rabbitSpots: Number(row.rabbit_spots || 0),
    cavySpots: Number(row.cavy_spots || 0),
    bookedRabbitSpots: Number(row.booked_rabbit_spots || 0),
    bookedCavySpots: Number(row.booked_cavy_spots || 0),
    maxDetourMiles:
      row.max_detour_miles !== null && row.max_detour_miles !== undefined
        ? Number(row.max_detour_miles)
        : 25,
    feePerHoleCents:
      row.fee_per_hole_cents !== null && row.fee_per_hole_cents !== undefined
        ? Number(row.fee_per_hole_cents)
        : null,
    status: (row.status || 'open') as RouteStatus,
    notes: row.notes || '',
    mapImageUrl: row.map_image_url || null,
    driverRabbitryName: row.driver_rabbitry_name || '',
    driverSlug: row.driver_slug || '',
    driverOwnerName: row.driver_owner_name || '',
    driverLocation: row.driver_location || '',
    currency: row.driver_currency || 'USD',
  };
}

export function loadActivePublicRoutes(
  db: DB,
  options?: { maxDaysAhead?: number }
): ActivePublicRoute[] {
  const today = new Date().toISOString().slice(0, 10);
  let maxDateClause = '';
  const params: any[] = [today];
  if (options?.maxDaysAhead && options.maxDaysAhead > 0) {
    const maxDate = new Date(Date.now() + options.maxDaysAhead * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    maxDateClause = 'AND r.departure_date <= ?';
    params.push(maxDate);
  }
  const rows = db.prepare(`
    SELECT r.*,
      s.name as driver_rabbitry_name,
      s.slug as driver_slug,
      s.owner_name as driver_owner_name,
      s.location as driver_location,
      s.currency as driver_currency
    FROM delivery_routes r
    JOIN rabbitry_settings s ON s.user_id = r.user_id
    WHERE r.is_public = 1
      AND r.status IN ('open', 'planned')
      AND r.booked_spots < r.total_spots
      AND COALESCE(NULLIF(r.return_date, ''), r.departure_date) >= ?
      ${maxDateClause}
    ORDER BY r.departure_date ASC
    LIMIT 250
  `).all(...params) as any[];

  return rows.map(hydrateRouteRow);
}

export function loadPublicRouteById(db: DB, routeId: string, viewerUserId?: string | null): ActivePublicRoute | null {
  const row = db.prepare(`
    SELECT r.*,
      s.name as driver_rabbitry_name,
      s.slug as driver_slug,
      s.owner_name as driver_owner_name,
      s.location as driver_location,
      s.currency as driver_currency
    FROM delivery_routes r
    JOIN rabbitry_settings s ON s.user_id = r.user_id
    WHERE r.id = ?
      AND (r.is_public = 1 OR r.user_id = ?)
  `).get(routeId, viewerUserId || '') as any;

  if (!row) return null;
  return hydrateRouteRow(row);
}

export function loadAllRabbitPinsMap(db: DB): Map<string, Map<string, RabbitRoutePin>> {
  const rows = db.prepare(`
    SELECT p.*,
      r.title as route_title,
      r.departure_date as route_departure_date,
      r.return_date as route_return_date,
      r.origin as route_origin,
      r.destination as route_destination,
      r.fee_per_hole_cents as route_fee_per_hole_cents,
      (r.total_spots - r.booked_spots) as route_open_spots,
      s.name as driver_rabbitry_name
    FROM rabbit_route_pins p
    JOIN delivery_routes r ON r.id = p.route_id
    JOIN rabbitry_settings s ON s.user_id = r.user_id
    WHERE r.is_public = 1
      AND r.status IN ('open', 'planned', 'in_transit')
    ORDER BY r.departure_date ASC
  `).all() as any[];

  const byRabbit = new Map<string, Map<string, RabbitRoutePin>>();
  for (const row of rows) {
    const pin: RabbitRoutePin = {
      id: row.id,
      rabbitId: row.rabbit_id,
      routeId: row.route_id,
      boardingStopIndex: Number(row.boarding_stop_index || 0),
      boardingStopCity: row.boarding_stop_city || '',
      boardingStopSpot: row.boarding_stop_spot || '',
      createdAt: row.created_at,
      routeTitle: row.route_title || '',
      routeDepartureDate: row.route_departure_date || '',
      routeReturnDate: row.route_return_date || null,
      routeOrigin: row.route_origin || '',
      routeDestination: row.route_destination || '',
      driverRabbitryName: row.driver_rabbitry_name || '',
      feePerHoleCents:
        row.route_fee_per_hole_cents !== null && row.route_fee_per_hole_cents !== undefined
          ? Number(row.route_fee_per_hole_cents)
          : null,
      openSpots: Math.max(0, Number(row.route_open_spots || 0)),
    };
    let routeMap = byRabbit.get(pin.rabbitId);
    if (!routeMap) {
      routeMap = new Map<string, RabbitRoutePin>();
      byRabbit.set(pin.rabbitId, routeMap);
    }
    routeMap.set(pin.routeId, pin);
  }
  return byRabbit;
}

export function computeWaypointDistance(
  lat: number | null,
  lon: number | null,
  cityToken: string,
  wp: RouteWaypoint
): number | null {
  const hasPointCoords = lat !== null && lon !== null && Number.isFinite(lat) && Number.isFinite(lon);
  if (hasPointCoords && wp.lat !== null && wp.lon !== null && Number.isFinite(wp.lat) && Number.isFinite(wp.lon)) {
    return Math.round(haversineMiles(lat!, lon!, wp.lat, wp.lon) * 10) / 10;
  }
  if (cityToken && wp.city && normalizeCityToken(wp.city) === cityToken) {
    return 0;
  }
  return null;
}

export function getSellerBoardingOptions(
  seller: SellerLocationInfo,
  route: ActivePublicRoute,
  pin?: RabbitRoutePin
): SellerBoardingOption[] {
  const sellerCityToken = normalizeCityToken(seller.location || '');
  const waypoints = route.waypoints;

  // 1. Explicit seller pin locks the boarding stop to what the seller chose
  if (pin) {
    const matchedWp =
      waypoints[pin.boardingStopIndex] ||
      waypoints.find((w) => normalizeCityToken(w.city) === normalizeCityToken(pin.boardingStopCity)) ||
      waypoints[0];
    const stopIndex = matchedWp ? matchedWp.index : 0;
    const city = pin.boardingStopCity || matchedWp?.city || route.origin;
    const spot = pin.boardingStopSpot || matchedWp?.meetingSpot || '';
    const dist = matchedWp ? computeWaypointDistance(seller.lat, seller.lon, sellerCityToken, matchedWp) : null;
    return [
      {
        stopIndex,
        city,
        spot,
        distanceMiles: dist,
        matchType: 'pinned',
      },
    ];
  }

  // 2. Seller's own route: boards at origin (index 0) with 0 miles
  if (route.userId === seller.userId) {
    const first = waypoints[0];
    return [
      {
        stopIndex: 0,
        city: first?.city || route.origin || '',
        spot: first?.meetingSpot || '',
        distanceMiles: 0,
        matchType: 'seller_route',
      },
    ];
  }

  // 3. Auto-radius matching: disabled when seller sets routeMeetMiles = 0 (Local Pickup Only)
  if (seller.maxMeetMiles <= 0) {
    return [];
  }

  const effectiveSellerRadius = seller.maxMeetMiles + Math.max(0, route.maxDetourMiles ?? 0);
  const options: SellerBoardingOption[] = [];
  for (const wp of waypoints) {
    const dist = computeWaypointDistance(seller.lat, seller.lon, sellerCityToken, wp);
    if (dist !== null && dist <= effectiveSellerRadius) {
      options.push({
        stopIndex: wp.index,
        city: wp.city,
        spot: wp.meetingSpot,
        distanceMiles: dist,
        matchType: 'auto_radius',
      });
    }
  }

  options.sort((a, b) => (a.distanceMiles ?? 99999) - (b.distanceMiles ?? 99999) || a.stopIndex - b.stopIndex);
  return options;
}

export function matchAvailableRoutesForListing(
  seller: SellerLocationInfo,
  rabbitPins: Map<string, RabbitRoutePin> | undefined,
  activeRoutes: ActivePublicRoute[],
  buyer?: BuyerLocationFilter | null
): AvailableRouteSummary[] {
  const matched: AvailableRouteSummary[] = [];
  const hasBuyerFilter = Boolean(
    buyer &&
      ((buyer.lat !== null && buyer.lon !== null && Number.isFinite(buyer.lat) && Number.isFinite(buyer.lon)) ||
        normalizeCityToken(buyer.city || '').length > 0)
  );
  const buyerCityToken = buyer ? normalizeCityToken(buyer.city || '') : '';
  const buyerMaxMiles = buyer ? Math.max(0, buyer.maxMiles) : 50;

  for (const rt of activeRoutes) {
    if (rt.openSpots <= 0) continue;

    // Rabbit cages and cavy cages are not interchangeable — only match routes with open holes for this animal's species
    const animalSpecies = seller.species || 'rabbit';
    const accepted = rt.acceptedSpecies || 'both';
    if (animalSpecies === 'rabbit' && accepted === 'cavies') continue;
    if (animalSpecies === 'cavy' && accepted === 'rabbits') continue;
    const hasSplit = (rt.rabbitSpots || 0) > 0 || (rt.cavySpots || 0) > 0;
    if (hasSplit) {
      const openForSpecies =
        animalSpecies === 'cavy'
          ? Math.max(0, (rt.cavySpots || 0) - (rt.bookedCavySpots || 0))
          : Math.max(0, (rt.rabbitSpots || 0) - (rt.bookedRabbitSpots || 0));
      if (openForSpecies <= 0) continue;
    }

    const pin = rabbitPins?.get(rt.id);
    const sellerOptions = getSellerBoardingOptions(seller, rt, pin);
    if (sellerOptions.length === 0) continue;

    if (!hasBuyerFilter) {
      const best = sellerOptions[0];
      matched.push({
        id: rt.id,
        title: rt.title,
        routeType: rt.routeType,
        departureDate: rt.departureDate,
        departureTimeZone: rt.departureTimeZone,
        returnDate: rt.returnDate,
        mapImageUrl: rt.mapImageUrl,
        isRoundTrip: rt.isRoundTrip,
        origin: rt.origin,
        originLat: rt.originLat,
        originLon: rt.originLon,
        destination: rt.destination,
        destinationLat: rt.destinationLat,
        destinationLon: rt.destinationLon,
        driverUserId: rt.userId,
        driverRabbitryName: rt.driverRabbitryName,
        driverSlug: rt.driverSlug,
        openSpots: rt.openSpots,
        totalSpots: rt.totalSpots,
        maxDetourMiles: rt.maxDetourMiles,
        feePerHoleCents: rt.feePerHoleCents,
        nearestStopCity: best.city,
        nearestStopSpot: best.spot,
        distanceMiles: best.distanceMiles,
        isSellerRoute: best.matchType === 'seller_route',
        isPinned: best.matchType === 'pinned',
        sellerStopIndex: best.stopIndex,
        buyerStopIndex: null,
        buyerPickupCity: null,
        buyerPickupSpot: null,
        buyerDistanceMiles: null,
        direction: null,
        stops: rt.stops.map((st) => ({
          city: st.city,
          meetingSpot: st.meetingSpot,
          eta: st.eta,
          timeZone: st.timeZone,
          lat: st.lat ?? null,
          lon: st.lon ?? null,
        })),
      });
      continue;
    }

    // Two-sided direction-aware matching: find buyer stops within buyerMaxMiles + transporter detour radius
    const effectiveBuyerRadius = buyerMaxMiles + Math.max(0, rt.maxDetourMiles ?? 0);
    const buyerOptions: Array<{ wp: RouteWaypoint; dist: number }> = [];
    for (const wp of rt.waypoints) {
      const dist = computeWaypointDistance(buyer!.lat, buyer!.lon, buyerCityToken, wp);
      if (dist !== null && dist <= effectiveBuyerRadius) {
        buyerOptions.push({ wp, dist });
      }
    }
    if (buyerOptions.length === 0) continue;

    let bestPair: {
      sellerOpt: SellerBoardingOption;
      buyerWp: RouteWaypoint;
      buyerDist: number;
      direction: 'outbound' | 'return' | 'same_stop';
      score: number;
    } | null = null;

    for (const sOpt of sellerOptions) {
      for (const bOpt of buyerOptions) {
        // One-way routes must reach seller drop-off at or before buyer pickup stop
        if (!rt.isRoundTrip && sOpt.stopIndex > bOpt.wp.index) {
          continue;
        }
        const direction: 'outbound' | 'return' | 'same_stop' =
          sOpt.stopIndex === bOpt.wp.index
            ? 'same_stop'
            : sOpt.stopIndex < bOpt.wp.index
              ? 'outbound'
              : 'return';
        // Prefer closest pickup for buyer, then closest drop-off for seller
        const score = bOpt.dist * 1.5 + (sOpt.distanceMiles ?? 0);
        if (!bestPair || score < bestPair.score) {
          bestPair = {
            sellerOpt: sOpt,
            buyerWp: bOpt.wp,
            buyerDist: bOpt.dist,
            direction,
            score,
          };
        }
      }
    }

    if (!bestPair) continue;

    matched.push({
      id: rt.id,
      title: rt.title,
      routeType: rt.routeType,
      departureDate: rt.departureDate,
      departureTimeZone: rt.departureTimeZone,
      returnDate: rt.returnDate,
      mapImageUrl: rt.mapImageUrl,
      isRoundTrip: rt.isRoundTrip,
      origin: rt.origin,
      originLat: rt.originLat,
      originLon: rt.originLon,
      destination: rt.destination,
      destinationLat: rt.destinationLat,
      destinationLon: rt.destinationLon,
      driverUserId: rt.userId,
      driverRabbitryName: rt.driverRabbitryName,
      driverSlug: rt.driverSlug,
      openSpots: rt.openSpots,
      totalSpots: rt.totalSpots,
      maxDetourMiles: rt.maxDetourMiles,
      feePerHoleCents: rt.feePerHoleCents,
      nearestStopCity: bestPair.sellerOpt.city,
      nearestStopSpot: bestPair.sellerOpt.spot,
      distanceMiles: bestPair.sellerOpt.distanceMiles,
      isSellerRoute: bestPair.sellerOpt.matchType === 'seller_route',
      isPinned: bestPair.sellerOpt.matchType === 'pinned',
      sellerStopIndex: bestPair.sellerOpt.stopIndex,
      buyerStopIndex: bestPair.buyerWp.index,
      buyerPickupCity: bestPair.buyerWp.city,
      buyerPickupSpot: bestPair.buyerWp.meetingSpot,
      buyerDistanceMiles: bestPair.buyerDist,
      direction: bestPair.direction,
      stops: rt.stops.map((st) => ({
        city: st.city,
        meetingSpot: st.meetingSpot,
        eta: st.eta,
        timeZone: st.timeZone,
        lat: st.lat ?? null,
        lon: st.lon ?? null,
      })),
    });
  }

  matched.sort((a, b) => {
    if (hasBuyerFilter) {
      return (
        (a.buyerDistanceMiles ?? 99999) - (b.buyerDistanceMiles ?? 99999) ||
        Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) ||
        Number(b.isSellerRoute) - Number(a.isSellerRoute) ||
        a.departureDate.localeCompare(b.departureDate)
      );
    }
    return (
      Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) ||
      Number(b.isSellerRoute) - Number(a.isSellerRoute) ||
      (a.distanceMiles ?? 99999) - (b.distanceMiles ?? 99999) ||
      a.departureDate.localeCompare(b.departureDate)
    );
  });

  return matched;
}

export function computeLocalPickupDistance(
  seller: { location: string; lat: number | null; lon: number | null },
  buyer?: BuyerLocationFilter | null
): number | null {
  if (!buyer) return null;
  const hasBuyerCoords = buyer.lat !== null && buyer.lon !== null && Number.isFinite(buyer.lat) && Number.isFinite(buyer.lon);
  const hasSellerCoords = seller.lat !== null && seller.lon !== null && Number.isFinite(seller.lat) && Number.isFinite(seller.lon);
  if (hasBuyerCoords && hasSellerCoords) {
    return Math.round(haversineMiles(seller.lat!, seller.lon!, buyer.lat!, buyer.lon!) * 10) / 10;
  }
  const sTok = normalizeCityToken(seller.location || '');
  const bTok = normalizeCityToken(buyer.city || '');
  if (sTok && bTok && sTok === bTok) {
    return 0;
  }
  return null;
}

export function loadForSaleRabbitRows(db: DB): any[] {
  return db.prepare(`
    SELECT r.*,
      s.name as sire_name, d.name as dam_name,
      rs.name as rabbitry_name, rs.slug as rabbitry_slug, rs.rabbitree_number as rabbitree_number,
      rs.owner_name as rabbitry_owner,
      rs.location as rabbitry_location, rs.location_lat as rabbitry_lat, rs.location_lon as rabbitry_lon,
      rs.max_route_meet_miles as rabbitry_max_route_miles,
      rs.email as rabbitry_email, rs.phone as rabbitry_phone,
      rs.weight_unit, rs.currency,
      (SELECT COUNT(*) FROM show_records sr WHERE sr.rabbit_id = r.id AND sr.won_leg = 1) as legs_count
    FROM rabbits r
    JOIN rabbitry_settings rs ON rs.user_id = r.user_id
    LEFT JOIN rabbits s ON s.id = r.sire_id
    LEFT JOIN rabbits d ON d.id = r.dam_id
    WHERE rs.public_profile_enabled = 1
      AND r.origin != 'external'
      AND (r.is_public_for_sale = 1 OR r.status = 'for_sale')
      AND r.status NOT IN ('sold', 'butchered', 'deceased', 'archived')
    ORDER BY r.updated_at DESC
    LIMIT 250
  `).all() as any[];
}

export function buildPublicRouteDetail(
  db: DB,
  route: ActivePublicRoute,
  filters?: {
    pickupStopIndex?: number | null;
    breed?: string;
    species?: string;
    sex?: string;
    maxPriceCents?: number | null;
    q?: string;
  }
): PublicRouteDetail {
  const rows = loadForSaleRabbitRows(db);
  const pinsByRabbit = loadAllRabbitPinsMap(db);
  const pickupStopIndex =
    filters?.pickupStopIndex !== undefined &&
    filters?.pickupStopIndex !== null &&
    Number.isFinite(filters.pickupStopIndex)
      ? Math.max(0, Math.min(route.waypoints.length - 1, Math.floor(filters.pickupStopIndex)))
      : null;

  const allMatched: RouteAvailableRabbit[] = [];

  for (const row of rows) {
    const rabbit = mapRabbit(row);
    const sellerLat = row.rabbitry_lat !== null && row.rabbitry_lat !== undefined ? Number(row.rabbitry_lat) : null;
    const sellerLon = row.rabbitry_lon !== null && row.rabbitry_lon !== undefined ? Number(row.rabbitry_lon) : null;
    const defaultMeetMiles =
      row.rabbitry_max_route_miles !== null && row.rabbitry_max_route_miles !== undefined
        ? Number(row.rabbitry_max_route_miles)
        : 50;
    const effectiveRouteMeetMiles =
      rabbit.routeMeetMiles !== null && rabbit.routeMeetMiles !== undefined
        ? rabbit.routeMeetMiles
        : defaultMeetMiles;

    const pin = pinsByRabbit.get(rabbit.id)?.get(route.id);
    const options = getSellerBoardingOptions(
      {
        userId: row.user_id,
        location: row.rabbitry_location || '',
        lat: sellerLat,
        lon: sellerLon,
        maxMeetMiles: effectiveRouteMeetMiles,
      },
      route,
      pin
    );
    if (options.length === 0) continue;

    // Pick valid boarding stop (respecting buyer's selected pickup stop on one-way routes)
    let chosen: SellerBoardingOption | undefined;
    if (pickupStopIndex !== null && !route.isRoundTrip) {
      chosen = options.find((o) => o.stopIndex <= pickupStopIndex);
    } else {
      chosen = options[0];
    }
    if (!chosen) continue;

    allMatched.push({
      ...rabbit,
      rabbitryName: row.rabbitry_name,
      rabbitrySlug: row.rabbitry_slug,
      rabbitreeNumber: row.rabbitree_number || '',
      rabbitryOwner: row.rabbitry_owner,
      rabbitryLocation: row.rabbitry_location || '',
      rabbitryEmail: row.rabbitry_email || '',
      rabbitryPhone: row.rabbitry_phone || '',
      weightUnit: row.weight_unit || 'lbs_oz',
      currency: row.currency || 'USD',
      effectiveRouteMeetMiles,
      matchType: chosen.matchType,
      boardingStopIndex: chosen.stopIndex,
      boardingStopCity: chosen.city,
      boardingStopSpot: chosen.spot,
      sellerDistanceMiles: chosen.distanceMiles,
    });
  }

  const breedCountsMap = new Map<string, number>();
  for (const item of allMatched) {
    if (item.breed) {
      breedCountsMap.set(item.breed, (breedCountsMap.get(item.breed) || 0) + 1);
    }
  }

  let listings = allMatched;
  if (filters?.breed && filters.breed !== 'all') {
    const b = filters.breed.toLowerCase();
    listings = listings.filter((l) => l.breed.toLowerCase() === b);
  }
  if (filters?.species === 'rabbit' || filters?.species === 'cavy') {
    listings = listings.filter((l) => l.species === filters.species);
  }
  if (filters?.sex && filters.sex !== 'all') {
    listings = listings.filter((l) => l.sex === filters.sex);
  }
  if (filters?.maxPriceCents && filters.maxPriceCents > 0) {
    listings = listings.filter((l) => l.priceCents !== null && l.priceCents <= filters.maxPriceCents!);
  }
  if (filters?.q) {
    const q = filters.q.toLowerCase();
    listings = listings.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.prefix.toLowerCase().includes(q) ||
        l.breed.toLowerCase().includes(q) ||
        l.variety.toLowerCase().includes(q) ||
        l.rabbitryName.toLowerCase().includes(q) ||
        l.boardingStopCity.toLowerCase().includes(q) ||
        l.notes.toLowerCase().includes(q)
    );
  }

  const rankMatch = (m: RouteAvailableRabbit['matchType']) => (m === 'seller_route' ? 0 : m === 'pinned' ? 1 : 2);
  listings.sort(
    (a, b) =>
      rankMatch(a.matchType) - rankMatch(b.matchType) ||
      a.boardingStopIndex - b.boardingStopIndex ||
      (a.sellerDistanceMiles ?? 99999) - (b.sellerDistanceMiles ?? 99999)
  );

  const breeds = Array.from(breedCountsMap.entries())
    .map(([breed, count]) => ({ breed, count }))
    .sort((a, b) => b.count - a.count || a.breed.localeCompare(b.breed));

  return {
    route: {
      id: route.id,
      userId: route.userId,
      title: route.title,
      routeType: route.routeType,
      departureDate: route.departureDate,
      departureTimeZone: route.departureTimeZone,
      returnDate: route.returnDate,
      isRoundTrip: route.isRoundTrip,
      origin: route.origin,
      destination: route.destination,
      waypoints: route.waypoints,
      totalSpots: route.totalSpots,
      bookedSpots: route.bookedSpots,
      openSpots: route.openSpots,
      feePerHoleCents: route.feePerHoleCents,
      status: route.status,
      notes: route.notes,
      driverRabbitryName: route.driverRabbitryName,
      driverSlug: route.driverSlug,
      driverOwnerName: route.driverOwnerName,
      driverLocation: route.driverLocation,
      currency: route.currency,
    },
    listings,
    breeds,
  };
}

export function countAvailableRabbitsForRoutes(db: DB, routes: ActivePublicRoute[]): Map<string, number> {
  const counts = new Map<string, number>();
  if (routes.length === 0) return counts;

  const rows = loadForSaleRabbitRows(db);
  const pinsByRabbit = loadAllRabbitPinsMap(db);

  for (const rt of routes) {
    let count = 0;
    for (const row of rows) {
      const sellerLat = row.rabbitry_lat !== null && row.rabbitry_lat !== undefined ? Number(row.rabbitry_lat) : null;
      const sellerLon = row.rabbitry_lon !== null && row.rabbitry_lon !== undefined ? Number(row.rabbitry_lon) : null;
      const defaultMeetMiles =
        row.rabbitry_max_route_miles !== null && row.rabbitry_max_route_miles !== undefined
          ? Number(row.rabbitry_max_route_miles)
          : 50;
      const effectiveRouteMeetMiles =
        row.route_meet_miles !== null && row.route_meet_miles !== undefined
          ? Number(row.route_meet_miles)
          : defaultMeetMiles;

      const pin = pinsByRabbit.get(row.id)?.get(rt.id);
      const opts = getSellerBoardingOptions(
        {
          userId: row.user_id,
          location: row.rabbitry_location || '',
          lat: sellerLat,
          lon: sellerLon,
          maxMeetMiles: effectiveRouteMeetMiles,
        },
        rt,
        pin
      );
      if (opts.length > 0) count++;
    }
    counts.set(rt.id, count);
  }
  return counts;
}

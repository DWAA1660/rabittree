import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { HANDOFF_LABELS, handoffPayment, stopEtaOutsideRoute, formatRouteEta, isRouteTimeZone, reservationRouteRevision } from '@rabbittree/shared';
import type {
  DeliveryRoute,
  PickupHandoff,
  PickupType,
  RouteAnnouncement,
  RouteReservation,
  RouteStop,
} from '@rabbittree/shared';
import type { DB } from '../db.js';
import { config } from '../config.js';
import { newId, requireAuth, type AuthRequest } from '../auth.js';

const routeMapUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(config.uploadsDir, { recursive: true });
      cb(null, config.uploadsDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '.png') || '.png';
      cb(null, `route-map-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
});
import { createPedigreeTransferRecord } from './transfers.js';
import {
  buildPublicRouteDetail,
  countAvailableRabbitsForRoutes,
  hydrateRouteRow,
  loadPublicRouteById,
} from '../routeMatching.js';

interface GeoSuggestion {
  label: string;
  secondary: string;
  lat: number;
  lon: number;
}

export interface GeoCandidateMeta {
  towns: string[];
  state: string;
  label: string;
  lat: number;
  lon: number;
}

const US_STATE_ABBREVS: Record<string, string> = {
  al: 'alabama', ak: 'alaska', az: 'arizona', ar: 'arkansas', ca: 'california',
  co: 'colorado', ct: 'connecticut', de: 'delaware', dc: 'district of columbia',
  fl: 'florida', ga: 'georgia', hi: 'hawaii', id: 'idaho', il: 'illinois',
  in: 'indiana', ia: 'iowa', ks: 'kansas', ky: 'kentucky', la: 'louisiana',
  me: 'maine', md: 'maryland', ma: 'massachusetts', mi: 'michigan', mn: 'minnesota',
  ms: 'mississippi', mo: 'missouri', mt: 'montana', ne: 'nebraska', nv: 'nevada',
  nh: 'new hampshire', nj: 'new jersey', nm: 'new mexico', ny: 'new york',
  nc: 'north carolina', nd: 'north dakota', oh: 'ohio', ok: 'oklahoma', or: 'oregon',
  pa: 'pennsylvania', ri: 'rhode island', sc: 'south carolina', sd: 'south dakota',
  tn: 'tennessee', tx: 'texas', ut: 'utah', vt: 'vermont', va: 'virginia',
  wa: 'washington', wv: 'west virginia', wi: 'wisconsin', wy: 'wyoming',
};

export function normalizePlaceName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(city|town|village|borough|municipality|township)\s+of\b/g, ' ')
    .replace(/\bst\.?\s+/g, 'saint ')
    .replace(/\bmt\.?\s+/g, 'mount ')
    .replace(/\bft\.?\s+/g, 'fort ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeStateName(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return US_STATE_ABBREVS[cleaned] || cleaned;
}

export function parseNearTown(near: string): { rawTown: string; town: string; state: string } {
  const parts = near.split(',').map((s) => s.trim()).filter(Boolean);
  const rawTown = parts[0] || '';
  const town = normalizePlaceName(rawTown);
  const state = parts[1] ? normalizeStateName(parts[1]) : '';
  return { rawTown, town, state };
}

export function buildTownBoundingBox(
  lat: number,
  lon: number,
  radiusKm = 30
): { minLon: number; minLat: number; maxLon: number; maxLat: number } {
  const latPad = radiusKm / 111;
  const lonPad = radiusKm / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return {
    minLon: lon - lonPad,
    minLat: lat - latPad,
    maxLon: lon + lonPad,
    maxLat: lat + latPad,
  };
}

export function matchesTargetTown(
  candidate: GeoCandidateMeta,
  target: { town: string; state: string; nearLat?: number; nearLon?: number }
): boolean {
  if (!target.town) return true;

  const candState = normalizeStateName(candidate.state);
  if (target.state && candState && candState !== target.state) {
    return false;
  }

  const hasCoords =
    Number.isFinite(target.nearLat) &&
    Number.isFinite(target.nearLon) &&
    Number.isFinite(candidate.lat) &&
    Number.isFinite(candidate.lon);

  if (hasCoords) {
    const distKm = approxDistanceKm(target.nearLat!, target.nearLon!, candidate.lat, candidate.lon);
    // Guard against matching a same-named town far away
    if (distKm > 45) return false;
  }

  const normalizedTowns = candidate.towns.map(normalizePlaceName).filter(Boolean);
  if (normalizedTowns.length > 0) {
    return normalizedTowns.some((t) => t === target.town);
  }

  // Fallback for venues/fairgrounds in OSM that omit an explicit city/town tag
  const normalizedLabel = normalizePlaceName(candidate.label);
  const escapedTown = target.town.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(^|\\s)${escapedTown}($|\\s)`).test(normalizedLabel)) {
    return true;
  }

  if (hasCoords) {
    const distKm = approxDistanceKm(target.nearLat!, target.nearLon!, candidate.lat, candidate.lon);
    return distKm <= 12;
  }

  return false;
}

const geoCache = new Map<string, { ts: number; results: GeoSuggestion[] }>();
const cityCoordCache = new Map<string, { lat: number; lon: number }>();
const GEO_CACHE_TTL_MS = 1000 * 60 * 30;

function formatCityLabel(item: any): { label: string; secondary: string } {
  const addr = item.address || {};
  const town = addr.city || addr.town || addr.village || addr.hamlet || addr.municipality || addr.county || item.name || '';
  const state = addr.state || addr.region || '';
  const country = addr.country_code ? String(addr.country_code).toUpperCase() : '';
  const label = [town, state].filter(Boolean).join(', ') || String(item.display_name || '').split(',').slice(0, 2).join(',').trim();
  const secondary = [addr.county, country].filter(Boolean).join(' • ');
  return { label, secondary };
}

function formatAddressLabel(item: any): { label: string; secondary: string } {
  const addr = item.address || {};
  const street = [addr.house_number, addr.road].filter(Boolean).join(' ');
  const place = item.name && item.name !== street && item.name !== addr.road ? item.name : '';
  const town = addr.city || addr.town || addr.village || addr.hamlet || addr.county || '';
  const stateZip = [addr.state, addr.postcode].filter(Boolean).join(' ');
  const addrLine = [street, town, stateZip].filter(Boolean).join(', ');
  const label = place && addrLine ? `${place} — ${addrLine}` : addrLine || place || String(item.display_name || '');
  const rawType = item.type ? String(item.type).replace(/_/g, ' ') : '';
  const rawClass = item.class ? String(item.class).replace(/_/g, ' ') : '';
  const secondary =
    place && rawType && rawType !== 'yes'
      ? `${rawType}${rawClass && rawClass !== rawType ? ` • ${rawClass}` : ''}`
      : rawType && rawType !== 'yes'
        ? rawType
        : 'Street / Location';
  return { label, secondary };
}

function formatPhotonFeature(f: any, kind: 'city' | 'address'): GeoSuggestion | null {
  const props = f?.properties || {};
  const coords = f?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const lon = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  if (kind === 'city') {
    const town = props.city || props.name || props.town || props.village || '';
    const state = props.state || '';
    const label = [town, state].filter(Boolean).join(', ');
    if (!label) return null;
    const secondary = [props.county, props.countrycode].filter(Boolean).join(' • ');
    return { label, secondary, lat, lon };
  }

  const street = [props.housenumber, props.street].filter(Boolean).join(' ');
  const place = props.name && props.name !== street && props.name !== props.street ? props.name : '';
  const town = props.city || props.locality || props.county || '';
  const stateZip = [props.state, props.postcode].filter(Boolean).join(' ');
  const addrLine = [street, town, stateZip].filter(Boolean).join(', ');
  const label = place && addrLine ? `${place} — ${addrLine}` : addrLine || place;
  if (!label) return null;
  const rawVal = props.osm_value && props.osm_value !== 'yes' ? String(props.osm_value).replace(/_/g, ' ') : '';
  const rawKey = props.osm_key ? String(props.osm_key).replace(/_/g, ' ') : '';
  const secondary = rawVal
    ? `${rawVal}${rawKey && rawKey !== rawVal ? ` • ${rawKey}` : ''}`
    : rawKey || 'Location';
  return { label, secondary, lat, lon };
}

function approxDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * 111;
  const dLon = (lon2 - lon1) * 111 * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
}

function validateRouteSchedule(stops: RouteStop[], departure: string, end: string | null, departureZone: unknown): string | null {
  if (departureZone !== undefined && departureZone !== null && departureZone !== '' && !isRouteTimeZone(departureZone)) {
    return 'Select a valid departure time zone';
  }
  for (const [index, stop] of stops.entries()) {
    if (!stop || typeof stop.eta !== 'string') continue;
    if (stop.timeZone != null && stop.timeZone !== '' && !isRouteTimeZone(stop.timeZone)) {
      return `Stop #${index + 1}: select a valid time zone`;
    }
    if (stopEtaOutsideRoute(stop.eta, departure, end)) {
      return `Stop #${index + 1}: ETA must be within the route dates`;
    }
  }
  return null;
}

function describeRouteStop(route: DeliveryRoute, city: string): string {
  const matches = route.stops.filter((stop) => stop.city === city);
  return matches.length === 1 && matches[0].eta
    ? `${city} (${formatRouteEta(matches[0].eta, matches[0].timeZone)})`
    : city;
}

function describeDeparture(route: DeliveryRoute): string {
  return `${route.departureDate} (${route.departureTimeZone || 'time zone not specified'})`;
}

function mapRoute(row: any): DeliveryRoute {
  let stops: RouteStop[] = [];
  try {
    stops = JSON.parse(row.stops_json || '[]');
  } catch {
    stops = [];
  }
  return {
    id: row.id,
    userId: row.user_id,
    driverRabbitryName: row.driver_rabbitry_name ?? undefined,
    driverSlug: row.driver_slug ?? undefined,
    driverOwnerName: row.driver_owner_name ?? undefined,
    title: row.title,
    routeType: row.route_type,
    departureDate: row.departure_date,
    departureTimeZone: row.departure_time_zone || null,
    returnDate: row.return_date || null,
    origin: row.origin,
    originLat: row.origin_lat !== null && row.origin_lat !== undefined ? Number(row.origin_lat) : null,
    originLon: row.origin_lon !== null && row.origin_lon !== undefined ? Number(row.origin_lon) : null,
    destination: row.destination,
    destinationLat: row.destination_lat !== null && row.destination_lat !== undefined ? Number(row.destination_lat) : null,
    destinationLon: row.destination_lon !== null && row.destination_lon !== undefined ? Number(row.destination_lon) : null,
    stops,
    totalSpots: Number(row.total_spots || 0),
    bookedSpots: Number(row.booked_spots || 0),
    acceptedSpecies: (row.accepted_species || 'both') as 'rabbits' | 'cavies' | 'both',
    rabbitSpots: Number(row.rabbit_spots || 0),
    cavySpots: Number(row.cavy_spots || 0),
    bookedRabbitSpots: Number(row.booked_rabbit_spots || 0),
    bookedCavySpots: Number(row.booked_cavy_spots || 0),
    maxDetourMiles: row.max_detour_miles !== undefined && row.max_detour_miles !== null ? Number(row.max_detour_miles) : 25,
    feePerHoleCents: row.fee_per_hole_cents !== null && row.fee_per_hole_cents !== undefined ? Number(row.fee_per_hole_cents) : null,
    isPublic: Boolean(row.is_public),
    status: row.status,
    notes: row.notes || '',
    mapImageUrl: row.map_image_url || null,
    createdAt: row.created_at,
    pickupsCount: row.pickups_count !== undefined ? Number(row.pickups_count) : undefined,
    reservationsCount: row.reservations_count !== undefined ? Number(row.reservations_count) : undefined,
    myReservationStatus: row.my_reservation_status || null,
  };
}

function mapReservation(row: any): RouteReservation {
  return {
    id: row.id,
    routeId: row.route_id,
    requesterUserId: row.requester_user_id,
    requesterRabbitryName: row.requester_rabbitry_name || '',
    requesterSlug: row.requester_slug || '',
    requesterOwnerName: row.requester_owner_name || '',
    requesterPhone: row.requester_phone || '',
    pickupCity: row.pickup_city || '',
    stopCity: row.stop_city || '',
    spotsRequested: Number(row.spots_requested || 1),
    species: (row.species === 'cavy' ? 'cavy' : 'rabbit') as 'rabbit' | 'cavy',
    rabbitSummary: row.rabbit_summary || '',
    sellerUserId: row.seller_user_id || null,
    sellerRabbitryName: row.seller_rabbitry_name || '',
    rabbitId: row.rabbit_id || null,
    driverApproval: (row.driver_approval || (row.status === 'approved' ? 'approved' : row.status === 'declined' ? 'declined' : 'pending')) as 'pending' | 'approved' | 'declined',
    sellerApproval: (row.seller_approval || 'not_required') as 'not_required' | 'pending' | 'approved' | 'declined',
    workflowStage: (row.workflow_stage || (row.status === 'approved' ? 'confirmed' : row.status === 'declined' ? 'declined' : row.status === 'cancelled' ? 'cancelled' : row.seller_approval === 'pending' ? 'seller_review' : 'transporter_review')) as RouteReservation['workflowStage'],
    proposedDropoffCity: row.proposed_dropoff_city || '',
    declineReason: row.decline_reason || '',
    declinedBy: (row.declined_by || null) as 'driver' | 'seller' | 'buyer' | null,
    status: row.status,
    notes: row.notes || '',
    createdAt: row.created_at,
  };
}

function mapAnnouncement(row: any): RouteAnnouncement {
  return {
    id: row.id,
    routeId: row.route_id,
    senderUserId: row.sender_user_id,
    senderRabbitryName: row.sender_rabbitry_name || '',
    body: row.body,
    createdAt: row.created_at,
  };
}

function mapPickup(row: any): PickupHandoff {
  const priceCents = Number(row.price_cents || 0);
  const depositCents = Number(row.deposit_cents || 0);
  const paidInFull = Boolean(row.paid_in_full);
  return {
    id: row.id,
    userId: row.user_id,
    routeId: row.route_id || null,
    routeTitle: row.route_title ?? null,
    rabbitId: row.rabbit_id || null,
    rabbitName: row.rabbit_name ?? null,
    rabbitTattoo: row.rabbit_tattoo ?? null,
    contactId: row.contact_id || null,
    contactName: row.contact_name || '',
    contactPhone: row.contact_phone || '',
    pickupType: row.pickup_type,
    scheduledDate: row.scheduled_date,
    timeWindow: row.time_window || '',
    location: row.location || '',
    priceCents,
    depositCents,
    balanceDueCents: paidInFull ? 0 : Math.max(0, priceCents - depositCents),
    paidInFull,
    pedigreeReady: Boolean(row.pedigree_ready),
    tattooChecked: Boolean(row.tattoo_checked),
    carrierReady: Boolean(row.carrier_ready),
    status: row.status,
    notes: row.notes || '',
    createdAt: row.created_at,
  };
}

export function createDeliveriesRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  // Geocoding autocomplete & verification proxy (Photon POI/venue + OpenStreetMap Nominatim — free, cached)
  router.get('/geo/search', async (req: AuthRequest, res) => {
    const q = String(req.query.q || '').trim();
    const kind = String(req.query.kind || 'city') === 'address' ? 'address' : 'city';
    const near = String(req.query.near || '').trim();
    let nearLat = req.query.nearLat !== undefined ? Number(req.query.nearLat) : NaN;
    let nearLon = req.query.nearLon !== undefined ? Number(req.query.nearLon) : NaN;

    if (q.length < 2) {
      res.json([]);
      return;
    }

    const cacheKey = `${kind}:${q.toLowerCase()}|${near.toLowerCase()}|${Number.isFinite(nearLat) ? nearLat.toFixed(2) : ''}|${Number.isFinite(nearLon) ? nearLon.toFixed(2) : ''}`;
    const cached = geoCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < GEO_CACHE_TTL_MS) {
      res.json(cached.results);
      return;
    }

    const headers = {
      'User-Agent': 'RabbitTree/0.12 (Rabbitry Transport Route Planner)',
      'Accept-Language': 'en-US,en;q=0.9',
    };

    try {
      const targetTown = kind === 'address' && near ? parseNearTown(near) : null;

      // Resolve town coordinates once if "near" was passed without explicit lat/lon (great for fairgrounds & venues!)
      if (kind === 'address' && near && (!Number.isFinite(nearLat) || !Number.isFinite(nearLon))) {
        const nearKey = near.toLowerCase();
        const cachedCoord = cityCoordCache.get(nearKey);
        if (cachedCoord) {
          nearLat = cachedCoord.lat;
          nearLon = cachedCoord.lon;
        } else {
          try {
            const cUrl = new URL('https://nominatim.openstreetmap.org/search');
            cUrl.searchParams.set('format', 'jsonv2');
            cUrl.searchParams.set('limit', '1');
            cUrl.searchParams.set('q', near);
            const cResp = await fetch(cUrl.toString(), { headers, signal: AbortSignal.timeout(2500) });
            if (cResp.ok) {
              const cRows = (await cResp.json()) as any[];
              if (cRows[0]) {
                nearLat = Number(cRows[0].lat);
                nearLon = Number(cRows[0].lon);
                if (Number.isFinite(nearLat) && Number.isFinite(nearLon)) {
                  cityCoordCache.set(nearKey, { lat: nearLat, lon: nearLon });
                }
              }
            }
          } catch {
            // Continue without bias
          }
        }
      }

      const hasBias = Number.isFinite(nearLat) && Number.isFinite(nearLon);
      const bbox = kind === 'address' && hasBias ? buildTownBoundingBox(nearLat, nearLon, 30) : null;

      // Query 1: Nominatim (great for exact street addresses & towns, bounded to the selected town when provided)
      const nomQuery =
        kind === 'address' && near && targetTown?.rawTown && !q.toLowerCase().includes(targetTown.rawTown.toLowerCase())
          ? `${q}, ${near}`
          : q;

      const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
      nomUrl.searchParams.set('format', 'jsonv2');
      nomUrl.searchParams.set('addressdetails', '1');
      nomUrl.searchParams.set('limit', kind === 'address' && near ? '12' : '7');
      nomUrl.searchParams.set('q', nomQuery);
      if (kind === 'city') {
        nomUrl.searchParams.set('featuretype', 'settlement');
      } else if (bbox) {
        nomUrl.searchParams.set('viewbox', `${bbox.minLon},${bbox.maxLat},${bbox.maxLon},${bbox.minLat}`);
        nomUrl.searchParams.set('bounded', '1');
      }

      // Query 2: Photon (Komoot OSM POI/Venue/Street autocomplete — strictly bounded to the selected town bbox when available)
      const photonUrl = new URL('https://photon.komoot.io/api/');
      photonUrl.searchParams.set('q', kind === 'address' && near && !bbox ? `${q} ${near}` : q);
      photonUrl.searchParams.set('limit', kind === 'address' && near ? '15' : '8');
      photonUrl.searchParams.set('lang', 'en');
      if (kind === 'address' && hasBias && bbox) {
        photonUrl.searchParams.set('lat', String(nearLat));
        photonUrl.searchParams.set('lon', String(nearLon));
        photonUrl.searchParams.set('bbox', `${bbox.minLon},${bbox.minLat},${bbox.maxLon},${bbox.maxLat}`);
      } else if (kind === 'city') {
        photonUrl.searchParams.append('osm_tag', 'place:city');
        photonUrl.searchParams.append('osm_tag', 'place:town');
        photonUrl.searchParams.append('osm_tag', 'place:village');
      }

      const [nomResult, photonResult] = await Promise.allSettled([
        fetch(nomUrl.toString(), { headers, signal: AbortSignal.timeout(4500) }).then((r) => (r.ok ? r.json() : [])),
        fetch(photonUrl.toString(), { headers, signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? r.json() : null)),
      ]);

      const combined: GeoSuggestion[] = [];
      const fallbackNearby: GeoSuggestion[] = [];
      const seen = new Set<string>();
      const seenFallback = new Set<string>();

      const pushUnique = (item: GeoSuggestion | null, meta?: { towns: string[]; state: string }) => {
        if (!item || !item.label) return;
        const key = item.label.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!key) return;
        if (targetTown && targetTown.town) {
          const matches = matchesTargetTown(
            {
              towns: meta?.towns || [],
              state: meta?.state || '',
              label: item.label,
              lat: item.lat,
              lon: item.lon,
            },
            {
              town: targetTown.town,
              state: targetTown.state,
              nearLat: hasBias ? nearLat : undefined,
              nearLon: hasBias ? nearLon : undefined,
            }
          );
          if (!matches) {
            // Keep same-state venues/fairgrounds within ~35km as a fallback if strict town-limit match finds nothing
            if (hasBias && Number.isFinite(item.lat) && Number.isFinite(item.lon)) {
              const distKm = approxDistanceKm(nearLat, nearLon, item.lat, item.lon);
              const targetState = targetTown.state;
              const candState = (meta?.state || '').toLowerCase().trim();
              const stateOk = !targetState || !candState || candState === targetState || item.label.toLowerCase().includes(targetState);
              if (distKm <= 35 && stateOk && !seenFallback.has(key)) {
                seenFallback.add(key);
                fallbackNearby.push(item);
              }
            }
            return;
          }
        }
        if (seen.has(key)) return;
        seen.add(key);
        combined.push(item);
      };

      // For addresses/venues (e.g. fairgrounds, parks, streets), Photon's proximity-biased POI results are super crisp!
      const photonData = photonResult.status === 'fulfilled' ? (photonResult.value as any) : null;
      if (Array.isArray(photonData?.features)) {
        for (const f of photonData.features) {
          const props = f?.properties || {};
          const towns = [props.city, props.town, props.village, props.locality, props.district]
            .filter(Boolean)
            .map(String);
          pushUnique(formatPhotonFeature(f, kind), {
            towns,
            state: String(props.state || ''),
          });
        }
      }

      if (nomResult.status === 'fulfilled' && Array.isArray(nomResult.value)) {
        for (const item of nomResult.value) {
          const formatted = kind === 'city' ? formatCityLabel(item) : formatAddressLabel(item);
          const addr = item.address || {};
          const towns = [
            addr.city,
            addr.town,
            addr.village,
            addr.hamlet,
            addr.municipality,
            addr.suburb,
            addr.borough,
            addr.city_district,
          ]
            .filter(Boolean)
            .map(String);
          pushUnique(
            {
              label: formatted.label,
              secondary: formatted.secondary,
              lat: Number(item.lat),
              lon: Number(item.lon),
            },
            {
              towns,
              state: String(addr.state || addr.region || ''),
            }
          );
        }
      }

      // If strict town-limit filtering found nothing, use same-state venues/fairgrounds within 35km
      const activeList = combined.length > 0 ? combined : fallbackNearby;

      // If we have a town coordinate bias, sort closer venues/streets first!
      if (kind === 'address' && hasBias && activeList.length > 1) {
        activeList.sort(
          (a, b) => approxDistanceKm(nearLat, nearLon, a.lat, a.lon) - approxDistanceKm(nearLat, nearLon, b.lat, b.lon)
        );
      }

      const finalResults = activeList.slice(0, 8);
      geoCache.set(cacheKey, { ts: Date.now(), results: finalResults });
      res.json(finalResults);
    } catch {
      res.json([]);
    }
  });

  // List routes (mine or public community Rabbit Trains)
  router.get('/deliveries/routes', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const scope = String(req.query.scope || 'mine');
    const q = String(req.query.q || '').trim().toLowerCase();

    let rows: any[];
    if (scope === 'community') {
      rows = db.prepare(`
        SELECT r.*,
          s.name as driver_rabbitry_name,
          s.slug as driver_slug,
          s.owner_name as driver_owner_name,
          (SELECT COUNT(*) FROM pickup_handoffs p WHERE p.route_id = r.id) as pickups_count,
          (SELECT COUNT(*) FROM route_reservations rr WHERE rr.route_id = r.id AND rr.status IN ('pending', 'approved')) as reservations_count,
          (SELECT rr.status FROM route_reservations rr WHERE rr.route_id = r.id AND rr.requester_user_id = ? ORDER BY rr.created_at DESC LIMIT 1) as my_reservation_status
        FROM delivery_routes r
        JOIN rabbitry_settings s ON s.user_id = r.user_id
        WHERE r.is_public = 1 AND r.status IN ('planned', 'open', 'in_transit')
        ORDER BY r.departure_date ASC
        LIMIT 80
      `).all(uid);
    } else {
      rows = db.prepare(`
        SELECT r.*,
          s.name as driver_rabbitry_name,
          s.slug as driver_slug,
          s.owner_name as driver_owner_name,
          (SELECT COUNT(*) FROM pickup_handoffs p WHERE p.route_id = r.id) as pickups_count,
          (SELECT COUNT(*) FROM route_reservations rr WHERE rr.route_id = r.id AND rr.status IN ('pending', 'approved')) as reservations_count
        FROM delivery_routes r
        JOIN rabbitry_settings s ON s.user_id = r.user_id
        WHERE r.user_id = ?
        ORDER BY CASE r.status WHEN 'completed' THEN 1 WHEN 'cancelled' THEN 2 ELSE 0 END, r.departure_date ASC
      `).all(uid);
    }

    let routes = rows.map(mapRoute);
    if (q) {
      routes = routes.filter(
        (rt) =>
          rt.title.toLowerCase().includes(q) ||
          rt.origin.toLowerCase().includes(q) ||
          rt.destination.toLowerCase().includes(q) ||
          (rt.driverRabbitryName || '').toLowerCase().includes(q) ||
          rt.stops.some((st) => st.city.toLowerCase().includes(q) || st.meetingSpot.toLowerCase().includes(q))
      );
    }

    // Attach live count of for-sale rabbits that can ride each route
    const rowById = new Map<string, any>(rows.map((r: any) => [r.id, r]));
    const hydrated = routes.map((rt) => hydrateRouteRow(rowById.get(rt.id)));
    const rabbitCounts = countAvailableRabbitsForRoutes(db, hydrated);
    const enriched = routes.map((rt) => ({
      ...rt,
      availableRabbitsCount: rabbitCounts.get(rt.id) || 0,
    }));
    res.json(enriched);
  });

  // Route-First Shopping for authenticated users (also works for driver's own private routes)
  router.get('/deliveries/routes/:id/rabbits', (req: AuthRequest, res) => {
    const route = loadPublicRouteById(db, String(req.params.id), req.userId);
    if (!route) {
      res.status(404).json({ error: 'Delivery route not found' });
      return;
    }
    const pickupStopIndexRaw =
      req.query.pickupStopIndex !== undefined && req.query.pickupStopIndex !== ''
        ? Number(req.query.pickupStopIndex)
        : null;
    const maxPriceCents = req.query.maxPriceCents ? Number(req.query.maxPriceCents) : null;

    res.json(
      buildPublicRouteDetail(db, route, {
        pickupStopIndex: pickupStopIndexRaw !== null && Number.isFinite(pickupStopIndexRaw) ? pickupStopIndexRaw : null,
        breed: String(req.query.breed || '').trim(),
        species: String(req.query.species || 'all'),
        sex: String(req.query.sex || 'all'),
        maxPriceCents,
        q: String(req.query.q || '').trim(),
      })
    );
  });

  // Create route
  router.post('/deliveries/routes', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const b = req.body || {};
    if (!b.title || !b.departureDate || !b.origin || !b.destination) {
      res.status(400).json({ error: 'Title, departure date, origin, and destination are required' });
      return;
    }
    if (b.returnDate && String(b.returnDate) < String(b.departureDate)) {
      res.status(400).json({ error: 'Return date must be on or after the departure date' });
      return;
    }

    const id = newId('rte');
    const now = new Date().toISOString();
    const stops: RouteStop[] = Array.isArray(b.stops)
      ? b.stops
          .filter((s: any) => s && String(s.city || '').trim())
          .map((s: any) => ({
            city: String(s.city).trim(),
            cityVerified: Boolean(s.cityVerified),
            meetingSpot: String(s.meetingSpot || '').trim(),
            addressVerified: Boolean(s.addressVerified),
            lat: s.lat !== undefined && s.lat !== null ? Number(s.lat) : null,
            lon: s.lon !== undefined && s.lon !== null ? Number(s.lon) : null,
            eta: String(s.eta || '').trim(),
            timeZone: s.timeZone || null,
            leg: s.leg === 'return' ? 'return' : 'outbound',
          }))
      : [];

    const scheduleError = validateRouteSchedule(stops, b.departureDate, b.returnDate, b.departureTimeZone);
    if (scheduleError) {
      res.status(400).json({ error: scheduleError });
      return;
    }

    const originLat = b.originLat !== undefined && b.originLat !== null && b.originLat !== '' ? Number(b.originLat) : null;
    const originLon = b.originLon !== undefined && b.originLon !== null && b.originLon !== '' ? Number(b.originLon) : null;
    const destinationLat = b.destinationLat !== undefined && b.destinationLat !== null && b.destinationLat !== '' ? Number(b.destinationLat) : null;
    const destinationLon = b.destinationLon !== undefined && b.destinationLon !== null && b.destinationLon !== '' ? Number(b.destinationLon) : null;

    const acceptedSpecies = ['rabbits', 'cavies', 'both'].includes(b.acceptedSpecies)
      ? b.acceptedSpecies
      : 'both';
    const rawRabbitSpots = b.rabbitSpots !== undefined && b.rabbitSpots !== '' ? Math.max(0, Number(b.rabbitSpots)) : null;
    const rawCavySpots = b.cavySpots !== undefined && b.cavySpots !== '' ? Math.max(0, Number(b.cavySpots)) : null;
    const rabbitSpots = acceptedSpecies === 'cavies' ? 0 : (rawRabbitSpots ?? Number(b.totalSpots ?? 6));
    const cavySpots = acceptedSpecies === 'rabbits' ? 0 : (rawCavySpots ?? (acceptedSpecies === 'cavies' ? Number(b.totalSpots ?? 6) : 0));
    const computedTotalSpots =
      rawRabbitSpots !== null || rawCavySpots !== null
        ? Math.max(1, rabbitSpots + cavySpots)
        : Number(b.totalSpots ?? 6);

    const maxDetourMiles =
      b.maxDetourMiles !== undefined && b.maxDetourMiles !== ''
        ? Math.max(0, Math.min(300, Math.round(Number(b.maxDetourMiles))))
        : 25;

    db.prepare(`
      INSERT INTO delivery_routes (
        id, user_id, title, route_type, departure_date, return_date, departure_time_zone,
        origin, origin_lat, origin_lon, destination, destination_lat, destination_lon,
        stops_json, total_spots, booked_spots, accepted_species, rabbit_spots, cavy_spots, max_detour_miles,
        fee_per_hole_cents, is_public, status, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      uid,
      String(b.title).trim(),
      b.routeType || 'delivery_run',
      String(b.departureDate),
      b.returnDate || null,
      b.departureTimeZone || null,
      String(b.origin).trim(),
      Number.isFinite(originLat as number) ? originLat : null,
      Number.isFinite(originLon as number) ? originLon : null,
      String(b.destination).trim(),
      Number.isFinite(destinationLat as number) ? destinationLat : null,
      Number.isFinite(destinationLon as number) ? destinationLon : null,
      JSON.stringify(stops),
      computedTotalSpots,
      Number(b.bookedSpots ?? 0),
      acceptedSpecies,
      rabbitSpots,
      cavySpots,
      maxDetourMiles,
      b.feePerHoleCents !== undefined && b.feePerHoleCents !== null ? Number(b.feePerHoleCents) : null,
      b.isPublic === undefined ? 1 : b.isPublic ? 1 : 0,
      b.status || 'open',
      String(b.notes || ''),
      now
    );

    // Auto-create departure reminder task for calendar sync
    db.prepare(`
      INSERT INTO tasks (id, user_id, title, category, due_date, status, priority, recurrence, notes, created_at)
      VALUES (?, ?, ?, 'delivery', ?, 'pending', 'high', 'none', ?, ?)
    `).run(
      newId('tsk'),
      uid,
      `Delivery Route: ${String(b.title).trim()} (${String(b.origin).trim()} → ${String(b.destination).trim()})`,
      String(b.departureDate),
      stops.length ? `Stops: ${stops.map((s) => s.city).join(' → ')}` : String(b.notes || ''),
      now
    );

    const row = db.prepare(`
      SELECT r.*, s.name as driver_rabbitry_name, s.slug as driver_slug, s.owner_name as driver_owner_name
      FROM delivery_routes r JOIN rabbitry_settings s ON s.user_id = r.user_id
      WHERE r.id = ?
    `).get(id);
    res.status(201).json(mapRoute(row));
  });

  // Update route
  router.put('/deliveries/routes/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM delivery_routes WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Route not found' });
      return;
    }

    const b = req.body || {};
    if (b.status === 'cancelled' && existing.status !== 'cancelled') {
      const state = routeRemovalState(existing.id, uid);
      if (state && (state.preview.activeReservations || state.preview.activeHandoffs)) {
        res.status(409).json({ error: 'Use Remove route to review and resolve bookings before cancelling.' });
        return;
      }
    }
    const nextDep = b.departureDate ?? existing.departure_date;
    const nextRet = b.returnDate !== undefined ? b.returnDate : existing.return_date;
    if (nextRet && String(nextRet) < String(nextDep)) {
      res.status(400).json({ error: 'Return date must be on or after the departure date' });
      return;
    }
    const nextDepartureTimeZone = b.departureTimeZone === undefined ? existing.departure_time_zone : b.departureTimeZone;
    if (b.stops !== undefined || b.departureDate !== undefined || b.returnDate !== undefined || b.departureTimeZone !== undefined) {
      const nextStops = Array.isArray(b.stops) ? b.stops : mapRoute(existing).stops;
      const scheduleError = validateRouteSchedule(nextStops, nextDep, nextRet, nextDepartureTimeZone);
      if (scheduleError) {
        res.status(400).json({ error: scheduleError });
        return;
      }
    }
    const nextOriginLat = b.originLat !== undefined ? (b.originLat === null || b.originLat === '' ? null : Number(b.originLat)) : existing.origin_lat;
    const nextOriginLon = b.originLon !== undefined ? (b.originLon === null || b.originLon === '' ? null : Number(b.originLon)) : existing.origin_lon;
    const nextDestLat = b.destinationLat !== undefined ? (b.destinationLat === null || b.destinationLat === '' ? null : Number(b.destinationLat)) : existing.destination_lat;
    const nextDestLon = b.destinationLon !== undefined ? (b.destinationLon === null || b.destinationLon === '' ? null : Number(b.destinationLon)) : existing.destination_lon;

    const nextAcceptedSpecies = ['rabbits', 'cavies', 'both'].includes(b.acceptedSpecies)
      ? b.acceptedSpecies
      : (existing.accepted_species || 'both');
    const nextRabbitSpots =
      nextAcceptedSpecies === 'cavies'
        ? 0
        : b.rabbitSpots !== undefined
          ? Math.max(0, Number(b.rabbitSpots))
          : Number(existing.rabbit_spots || 0);
    const nextCavySpots =
      nextAcceptedSpecies === 'rabbits'
        ? 0
        : b.cavySpots !== undefined
          ? Math.max(0, Number(b.cavySpots))
          : Number(existing.cavy_spots || 0);
    const nextTotalSpots =
      b.rabbitSpots !== undefined || b.cavySpots !== undefined
        ? Math.max(1, nextRabbitSpots + nextCavySpots)
        : b.totalSpots !== undefined
          ? Number(b.totalSpots)
          : existing.total_spots;

    const nextMaxDetourMiles =
      b.maxDetourMiles !== undefined && b.maxDetourMiles !== ''
        ? Math.max(0, Math.min(300, Math.round(Number(b.maxDetourMiles))))
        : Number(existing.max_detour_miles ?? 25);

    db.prepare(`
      UPDATE delivery_routes SET
        title = ?, route_type = ?, departure_date = ?, return_date = ?, departure_time_zone = ?,
        origin = ?, origin_lat = ?, origin_lon = ?, destination = ?, destination_lat = ?, destination_lon = ?,
        stops_json = ?, total_spots = ?, booked_spots = ?, accepted_species = ?, rabbit_spots = ?, cavy_spots = ?, max_detour_miles = ?,
        fee_per_hole_cents = ?, is_public = ?, status = ?, notes = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.title ?? existing.title,
      b.routeType ?? existing.route_type,
      b.departureDate ?? existing.departure_date,
      nextRet,
      nextDepartureTimeZone || null,
      b.origin ?? existing.origin,
      nextOriginLat !== null && Number.isFinite(nextOriginLat) ? nextOriginLat : null,
      nextOriginLon !== null && Number.isFinite(nextOriginLon) ? nextOriginLon : null,
      b.destination ?? existing.destination,
      nextDestLat !== null && Number.isFinite(nextDestLat) ? nextDestLat : null,
      nextDestLon !== null && Number.isFinite(nextDestLon) ? nextDestLon : null,
      Array.isArray(b.stops) ? JSON.stringify(b.stops) : existing.stops_json,
      nextTotalSpots,
      b.bookedSpots !== undefined ? Number(b.bookedSpots) : existing.booked_spots,
      nextAcceptedSpecies,
      nextRabbitSpots,
      nextCavySpots,
      nextMaxDetourMiles,
      b.feePerHoleCents !== undefined ? b.feePerHoleCents : existing.fee_per_hole_cents,
      b.isPublic === undefined ? existing.is_public : b.isPublic ? 1 : 0,
      b.status ?? existing.status,
      b.notes ?? existing.notes,
      existing.id,
      uid
    );

    const updated = db.prepare('SELECT * FROM delivery_routes WHERE id = ?').get(existing.id);
    res.json(mapRoute(updated));
  });

  // The route row and its dependents are checked in the same transaction
  // as a removal. A preview is informational, never authority to bypass the check.
  function routeRemovalState(id: string, userId: string) {
    const route = db.prepare('SELECT id, title, status, departure_date, return_date, stops_json, is_public FROM delivery_routes WHERE id = ? AND user_id = ?')
      .get(id, userId) as { id: string; title: string; status: string } | undefined;
    if (!route) return null;
    const reservations = db.prepare(`
      SELECT id, status, updated_at, requester_user_id, seller_user_id, spots_requested, species
      FROM route_reservations WHERE route_id = ? ORDER BY id
    `).all(id) as Array<{ id: string; status: string; requester_user_id: string; seller_user_id: string | null;
      spots_requested: number; species: string | null }>;
    const handoffs = db.prepare('SELECT id, status FROM pickup_handoffs WHERE route_id = ? ORDER BY id')
      .all(id) as Array<{ id: string; status: string }>;
    const active = reservations.filter(({ status }) => status === 'pending' || status === 'approved');
    const activeHandoffs = handoffs.filter(({ status }) => !['completed', 'cancelled'].includes(status)).length;
    const preview = {
      activeReservations: active.length,
      reservationHistory: reservations.length - active.length,
      activeHandoffs,
      handoffHistory: handoffs.length - activeHandoffs,
      canDelete: !reservations.length && !handoffs.length,
      revision: createHash('sha256').update(JSON.stringify({ route, reservations, handoffs })).digest('hex'),
    };
    return { route, active, preview };
  }

  router.get('/deliveries/routes/:id/removal-preview', (req: AuthRequest, res) => {
    const state = routeRemovalState(String(req.params.id), req.userId!);
    if (!state) { res.status(404).json({ error: 'Route not found' }); return; }
    res.json(state.preview);
  });

  router.delete('/deliveries/routes/:id', (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const uid = req.userId!;
    const outcome = db.transaction(() => {
      const state = routeRemovalState(id, uid);
      if (!state) return 404;
      if (!state.preview.canDelete) return 409;
      db.prepare('DELETE FROM delivery_routes WHERE id = ? AND user_id = ?').run(id, uid);
      return 200;
    })();
    if (outcome === 404) { res.status(404).json({ error: 'Route not found' }); return; }
    if (outcome === 409) {
      res.status(409).json({ error: 'This route has reservations or handoffs. Review them before removing the route.' });
      return;
    }
    res.json({ ok: true });
  });

  // Close a route and cancel the reviewed reservations, retaining both the route
  // and its history. No new reservation can enter once the update commits.
  router.post('/deliveries/routes/:id/retire', (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const uid = req.userId!;
    const outcome = db.transaction(() => {
      const state = routeRemovalState(id, uid);
      if (!state) return 404;
      if (state.preview.revision !== req.body?.revision || state.preview.activeHandoffs) return 409;

      const now = new Date().toISOString();
      const cancel = db.prepare(`
        UPDATE route_reservations SET status = 'cancelled', workflow_stage = 'cancelled', updated_at = ?
        WHERE id = ?
      `);
      const notice = db.prepare(`
        INSERT INTO direct_messages (id, sender_user_id, recipient_user_id, body, created_at) VALUES (?, ?, ?, ?, ?)
      `);
      let rabbitSpots = 0;
      let cavySpots = 0;
      for (const reservation of state.active) {
        cancel.run(now, reservation.id);
        if (reservation.status === 'approved') {
          if (reservation.species === 'cavy') cavySpots += reservation.spots_requested;
          else rabbitSpots += reservation.spots_requested;
        }
        const recipients = new Set([reservation.requester_user_id, reservation.seller_user_id]);
        for (const recipient of recipients) {
          if (recipient && recipient !== uid) {
            notice.run(newId('msg'), uid, recipient,
              `[Route Update — ${state.route.title}] The transporter cancelled the route and your reservation.`, now);
          }
        }
      }
      db.prepare(`
        UPDATE delivery_routes SET status = CASE WHEN status = 'completed' THEN status ELSE 'cancelled' END, is_public = 0,
          booked_spots = MAX(0, booked_spots - ?),
          booked_rabbit_spots = MAX(0, booked_rabbit_spots - ?),
          booked_cavy_spots = MAX(0, booked_cavy_spots - ?)
        WHERE id = ? AND user_id = ?
      `).run(rabbitSpots + cavySpots, rabbitSpots, cavySpots, id, uid);
      return 200;
    })();
    if (outcome === 404) { res.status(404).json({ error: 'Route not found' }); return; }
    if (outcome === 409) {
      res.status(409).json({ error: 'Reservations or handoffs may have changed. Review the latest counts and resolve active handoffs before closing the route.' });
      return;
    }
    res.json({ ok: true });
  });

  // Transporter Dashboard: unified view of all incoming hole requests & accepted pickup/drop-off manifest across the driver's routes
  router.get('/deliveries/transporter-dashboard', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const rows = db.prepare(`
      SELECT rr.*,
        r.title as route_title,
        r.departure_date as route_departure_date,
        r.return_date as route_return_date,
        r.origin as route_origin,
        r.destination as route_destination,
        s.name as requester_rabbitry_name,
        s.slug as requester_slug,
        s.owner_name as requester_owner_name,
        s.phone as requester_phone,
        ss.name as seller_rabbitry_name
      FROM route_reservations rr
      JOIN delivery_routes r ON r.id = rr.route_id
      LEFT JOIN rabbitry_settings s ON s.user_id = rr.requester_user_id
      LEFT JOIN rabbitry_settings ss ON ss.user_id = rr.seller_user_id
      WHERE r.user_id = ?
        AND (rr.workflow_stage IS NULL OR rr.workflow_stage != 'seller_review')
      ORDER BY CASE rr.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, r.departure_date ASC, rr.created_at DESC
    `).all(uid) as any[];

    res.json(
      rows.map((row) => ({
        ...mapReservation(row),
        routeTitle: row.route_title || '',
        routeDepartureDate: row.route_departure_date || '',
        routeReturnDate: row.route_return_date || null,
        routeOrigin: row.route_origin || '',
        routeDestination: row.route_destination || '',
      }))
    );
  });

  // Breeder Transport Approvals: all transport requests for the logged-in breeder's animals
  router.get('/deliveries/breeder-requests', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const rows = db.prepare(`
      SELECT rr.*,
        r.title as route_title,
        r.departure_date as route_departure_date,
        r.return_date as route_return_date,
        r.origin as route_origin,
        r.destination as route_destination,
        r.status as route_status,
        r.max_detour_miles as route_max_detour_miles,
        ds.name as driver_rabbitry_name,
        s.name as requester_rabbitry_name,
        s.slug as requester_slug,
        s.owner_name as requester_owner_name,
        s.phone as requester_phone,
        ss.name as seller_rabbitry_name
      FROM route_reservations rr
      JOIN delivery_routes r ON r.id = rr.route_id
      JOIN rabbitry_settings ds ON ds.user_id = r.user_id
      JOIN rabbitry_settings s ON s.user_id = rr.requester_user_id
      LEFT JOIN rabbitry_settings ss ON ss.user_id = rr.seller_user_id
      WHERE rr.seller_user_id = ?
      ORDER BY CASE rr.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, r.departure_date ASC, rr.created_at DESC
    `).all(uid) as any[];

    res.json(
      rows.map((row) => ({
        ...mapReservation(row),
        routeTitle: row.route_title || '',
        routeDepartureDate: row.route_departure_date || '',
        routeReturnDate: row.route_return_date || null,
        routeOrigin: row.route_origin || '',
        routeDestination: row.route_destination || '',
        routeStatus: row.route_status || 'open',
        routeMaxDetourMiles: Number(row.route_max_detour_miles ?? 25),
        driverRabbitryName: row.driver_rabbitry_name || '',
      }))
    );
  });

  // Buyer's Own Transport Requests (for tracking stage & approving transporter drop-off tweaks)
  router.get('/deliveries/my-requests', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const rows = db.prepare(`
      SELECT rr.*,
        r.title as route_title,
        r.departure_date as route_departure_date,
        r.return_date as route_return_date,
        r.origin as route_origin,
        r.destination as route_destination,
        r.status as route_status,
        r.max_detour_miles as route_max_detour_miles,
        ds.name as driver_rabbitry_name,
        s.name as requester_rabbitry_name,
        s.slug as requester_slug,
        s.owner_name as requester_owner_name,
        s.phone as requester_phone,
        ss.name as seller_rabbitry_name
      FROM route_reservations rr
      JOIN delivery_routes r ON r.id = rr.route_id
      JOIN rabbitry_settings ds ON ds.user_id = r.user_id
      JOIN rabbitry_settings s ON s.user_id = rr.requester_user_id
      LEFT JOIN rabbitry_settings ss ON ss.user_id = rr.seller_user_id
      WHERE rr.requester_user_id = ?
      ORDER BY CASE WHEN rr.workflow_stage = 'buyer_confirm_dropoff' THEN 0 WHEN rr.status = 'pending' THEN 1 WHEN rr.status = 'approved' THEN 2 ELSE 3 END, rr.created_at DESC
    `).all(uid) as any[];

    res.json(
      rows.map((row) => ({
        ...mapReservation(row),
        routeTitle: row.route_title || '',
        routeDepartureDate: row.route_departure_date || '',
        routeReturnDate: row.route_return_date || null,
        routeOrigin: row.route_origin || '',
        routeDestination: row.route_destination || '',
        routeStatus: row.route_status || 'open',
        routeMaxDetourMiles: Number(row.route_max_detour_miles ?? 25),
        driverRabbitryName: row.driver_rabbitry_name || '',
      }))
    );
  });

  // --- ROUTE RESERVATIONS, ANNOUNCEMENTS & RIDER HUB ---

  // Get Route Hub (reservations + broadcast announcements) — accessible to driver and reserved riders
  router.get('/deliveries/routes/:id/hub', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const routeRow = db.prepare(`
      SELECT r.*, s.name as driver_rabbitry_name, s.slug as driver_slug, s.owner_name as driver_owner_name
      FROM delivery_routes r JOIN rabbitry_settings s ON s.user_id = r.user_id
      WHERE r.id = ?
    `).get(req.params.id) as any;

    if (!routeRow) {
      res.status(404).json({ error: 'Route not found' });
      return;
    }

    const isDriver = routeRow.user_id === uid;
    const myResRow = db.prepare(`
      SELECT rr.*, s.name as requester_rabbitry_name, s.slug as requester_slug, s.owner_name as requester_owner_name, s.phone as requester_phone, ss.name as seller_rabbitry_name
      FROM route_reservations rr
      JOIN rabbitry_settings s ON s.user_id = rr.requester_user_id
      LEFT JOIN rabbitry_settings ss ON ss.user_id = rr.seller_user_id
      WHERE rr.route_id = ? AND (rr.requester_user_id = ? OR rr.seller_user_id = ?)
      ORDER BY rr.created_at DESC
      LIMIT 1
    `).get(routeRow.id, uid, uid);

    if (!isDriver && !myResRow) {
      res.status(403).json({ error: 'Reserve a spot on this route first to access route announcements and messaging' });
      return;
    }

    const reservations = isDriver
      ? db.prepare(`
          SELECT rr.*, s.name as requester_rabbitry_name, s.slug as requester_slug, s.owner_name as requester_owner_name, s.phone as requester_phone, ss.name as seller_rabbitry_name
          FROM route_reservations rr
          JOIN rabbitry_settings s ON s.user_id = rr.requester_user_id
          LEFT JOIN rabbitry_settings ss ON ss.user_id = rr.seller_user_id
          WHERE rr.route_id = ?
          ORDER BY CASE rr.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, rr.created_at DESC
        `).all(routeRow.id).map(mapReservation)
      : myResRow
        ? [mapReservation(myResRow)]
        : [];

    const announcements = db.prepare(`
      SELECT a.*, s.name as sender_rabbitry_name
      FROM route_announcements a
      JOIN rabbitry_settings s ON s.user_id = a.sender_user_id
      WHERE a.route_id = ?
      ORDER BY a.created_at DESC
      LIMIT 50
    `).all(routeRow.id).map(mapAnnouncement);

    res.json({
      route: mapRoute(routeRow),
      isDriver,
      myReservation: myResRow ? mapReservation(myResRow) : null,
      reservations,
      announcements,
    });
  });

  // Upload a route map image (loop map / screenshot)
  router.post(
    '/deliveries/routes/:id/map-image',
    routeMapUpload.single('mapImage'),
    (req: AuthRequest, res) => {
      const uid = req.userId!;
      const existing = db
        .prepare('SELECT * FROM delivery_routes WHERE id = ? AND user_id = ?')
        .get(req.params.id, uid) as any;
      if (!existing) {
        res.status(404).json({ error: 'Route not found' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No map image uploaded' });
        return;
      }
      const mapImageUrl = `/uploads/${req.file.filename}`;
      db.prepare('UPDATE delivery_routes SET map_image_url = ? WHERE id = ? AND user_id = ?').run(
        mapImageUrl,
        existing.id,
        uid
      );
      const updated = db.prepare('SELECT * FROM delivery_routes WHERE id = ?').get(existing.id);
      res.json(mapRoute(updated));
    }
  );

  // Rider requests / reserves spot(s) on a public route
  router.post('/deliveries/routes/:id/reservations', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const route = db.prepare('SELECT * FROM delivery_routes WHERE id = ? AND is_public = 1').get(req.params.id) as any;
    if (!route) {
      res.status(404).json({ error: 'Public route not found' });
      return;
    }
    if (!['planned', 'open', 'in_transit'].includes(route.status)) {
      res.status(409).json({ error: 'This route is no longer accepting reservations.' });
      return;
    }
    if (route.user_id === uid) {
      res.status(400).json({ error: 'You are the driver of this route' });
      return;
    }

    const b = req.body || {};
    const routeSchedule = mapRoute(route);
    if (b.expectedRouteRevision !== undefined && b.expectedRouteRevision !== reservationRouteRevision(routeSchedule)) {
      res.status(409).json({
        code: 'reservation_route_changed',
        error: 'This route changed while your request was open. Review the latest stops and availability before sending.',
        route: routeSchedule,
      });
      return;
    }
    const species: 'rabbit' | 'cavy' = b.species === 'cavy' ? 'cavy' : 'rabbit';
    const acceptedSpecies = (route.accepted_species || 'both') as 'rabbits' | 'cavies' | 'both';
    if (species === 'rabbit' && acceptedSpecies === 'cavies') {
      res.status(400).json({ error: 'This route only accepts cavies (no rabbit carriers available).' });
      return;
    }
    if (species === 'cavy' && acceptedSpecies === 'rabbits') {
      res.status(400).json({ error: 'This route only accepts rabbits (no cavy carriers available).' });
      return;
    }

    const hasSplit = Number(route.rabbit_spots || 0) > 0 || Number(route.cavy_spots || 0) > 0;
    const speciesCapacity = hasSplit
      ? species === 'cavy'
        ? Math.max(0, Number(route.cavy_spots || 0) - Number(route.booked_cavy_spots || 0))
        : Math.max(0, Number(route.rabbit_spots || 0) - Number(route.booked_rabbit_spots || 0))
      : Math.max(0, Number(route.total_spots || 0) - Number(route.booked_spots || 0));

    const spotsRequested = Number(b.spotsRequested ?? 1);
    if (!Number.isInteger(spotsRequested) || spotsRequested < 1 || spotsRequested > Math.min(20, speciesCapacity)) {
      res.status(400).json({
        error: `Choose a number of ${species === 'cavy' ? 'cavy' : 'rabbit'} holes within the available capacity (${speciesCapacity} open).`,
      });
      return;
    }
    const isCustomStop = Boolean(b.isCustomStop);
    const pickupCity = String(b.pickupCity || '').trim();
    const stopCity = String(b.stopCity || route.destination).trim();
    if (!stopCity) {
      res.status(400).json({ error: 'Please choose or enter a requested stop.' });
      return;
    }
    if (b.pickupCity !== undefined && !isCustomStop) {
      const { waypoints, isRoundTrip } = hydrateRouteRow(route);
      const pickupIndex = waypoints.findIndex((stop) => stop.city === pickupCity);
      const dropoffIndex = waypoints.map((stop) => stop.city).lastIndexOf(stopCity);
      if (pickupIndex < 0 || dropoffIndex < 0 || (!isRoundTrip && pickupIndex > dropoffIndex)) {
        res.status(400).json({ error: 'Choose two stops on this route. On a one-way trip, the driver must pick up before or at the drop-off stop.' });
        return;
      }
    }
    const rabbitSummary = String(b.rabbitSummary || '').trim();
    const notes = String(b.notes || '').trim();
    const rabbitId = b.rabbitId ? String(b.rabbitId).trim() : null;
    let sellerUserId = b.sellerUserId ? String(b.sellerUserId).trim() : null;
    if (!sellerUserId && rabbitId) {
      const rabRow = db.prepare('SELECT user_id FROM rabbits WHERE id = ?').get(rabbitId) as any;
      if (rabRow?.user_id) sellerUserId = String(rabRow.user_id);
    }
    const needsSellerApproval = Boolean(sellerUserId && sellerUserId !== route.user_id && sellerUserId !== uid);
    const initialSellerApproval = needsSellerApproval ? 'pending' : 'not_required';
    const initialWorkflowStage = needsSellerApproval ? 'seller_review' : 'transporter_review';

    const id = newId('res');
    const now = new Date().toISOString();
    const stopDetails = [
      `Departs ${describeDeparture(routeSchedule)}.`,
      pickupCity ? `Pickup: ${describeRouteStop(routeSchedule, pickupCity)}.` : '',
      `Desired drop-off: ${describeRouteStop(routeSchedule, stopCity)}.`,
    ].filter(Boolean).join(' ');
    const holeLabel = species === 'cavy' ? 'cavy hole(s)' : 'rabbit hole(s)';

    db.transaction(() => {
      db.prepare(`
        INSERT INTO route_reservations (
          id, route_id, requester_user_id, seller_user_id, rabbit_id, stop_city, pickup_city,
          spots_requested, species, rabbit_summary, driver_approval, seller_approval, workflow_stage,
          status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, 'pending', ?, ?, ?)
      `).run(
        id,
        route.id,
        uid,
        sellerUserId,
        rabbitId,
        stopCity,
        pickupCity,
        spotsRequested,
        species,
        rabbitSummary,
        initialSellerApproval,
        initialWorkflowStage,
        notes,
        now,
        now
      );
      if (needsSellerApproval && sellerUserId) {
        // Stage 1: Goes FIRST to the rabbit seller to set pickup near them and accept/deny
        const breederDm = `[Step 1 — Seller Transport Request — ${route.title}] A buyer requested transport for ${rabbitSummary || 'your animal'} (${spotsRequested} ${holeLabel}). ${stopDetails}${notes ? ` Note: ${notes}` : ''} Open Transport → Transporter Dash to set your desired pickup location near you and accept or deny. Once accepted, it will be sent to the transporter.`;
        db.prepare(`
          INSERT INTO direct_messages (id, sender_user_id, recipient_user_id, body, created_at)
          VALUES (?, ?, ?, ?, ?)
        `).run(newId('msg'), uid, sellerUserId, breederDm, now);
      } else {
        // No separate seller — goes directly to the transporter
        const dmBody = `[Transport request — ${route.title}] ${spotsRequested} ${holeLabel}${rabbitSummary ? ` for ${rabbitSummary}` : ''}. ${stopDetails}${notes ? ` Note: ${notes}` : ''}`;
        db.prepare(`
          INSERT INTO direct_messages (id, sender_user_id, recipient_user_id, body, created_at)
          VALUES (?, ?, ?, ?, ?)
        `).run(newId('msg'), uid, route.user_id, dmBody, now);
      }
    })();

    const row = db.prepare(`
      SELECT rr.*, s.name as requester_rabbitry_name, s.slug as requester_slug, s.owner_name as requester_owner_name, s.phone as requester_phone, ss.name as seller_rabbitry_name
      FROM route_reservations rr
      JOIN rabbitry_settings s ON s.user_id = rr.requester_user_id
      LEFT JOIN rabbitry_settings ss ON ss.user_id = rr.seller_user_id
      WHERE rr.id = ?
    `).get(id);
    res.status(201).json(mapReservation(row));
  });

  // Participant-only audit timeline. Older reservations get an explicitly labeled snapshot,
  // never inferred events for decisions that were not recorded.
  router.get('/deliveries/reservations/:resId/timeline', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const record = db.prepare(`
      SELECT rr.id, rr.status, rr.workflow_stage AS stage, rr.pickup_city AS pickupCity, rr.stop_city AS dropoffCity,
        rr.proposed_dropoff_city AS proposedDropoffCity, rr.decline_reason AS reason, rr.declined_by AS deniedBy,
        COALESCE(rr.updated_at, rr.created_at) AS occurredAt
      FROM route_reservations rr JOIN delivery_routes r ON r.id = rr.route_id
      WHERE rr.id = ? AND (rr.requester_user_id = ? OR rr.seller_user_id = ? OR
        (r.user_id = ? AND rr.workflow_stage IS NOT 'seller_review'))
    `).get(req.params.resId, uid, uid, uid) as { status: string } | undefined;
    if (!record) { res.status(404).json({ error: 'Reservation not found' }); return; }
    const events = db.prepare(`
      SELECT id, kind, status, stage, pickup_city AS pickupCity, dropoff_city AS dropoffCity,
        proposed_dropoff_city AS proposedDropoffCity, reason, denied_by AS deniedBy, occurred_at AS occurredAt
      FROM route_reservation_decisions WHERE reservation_id = ? ORDER BY id ASC
    `).all(req.params.resId);
    res.set('Cache-Control', 'private, no-store');
    res.json({ status: record.status, events: events.length ? events : [{ ...record, id: 'legacy', kind: 'legacy_snapshot' }] });
  });

  // Update reservation: staged workflow (Seller -> Transporter -> optional Buyer drop-off approval)
  router.put('/deliveries/reservations/:resId', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM route_reservations WHERE id = ?').get(req.params.resId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Reservation not found' });
      return;
    }
    const route = db.prepare('SELECT * FROM delivery_routes WHERE id = ?').get(existing.route_id) as any;
    if (!route) {
      res.status(404).json({ error: 'Route not found' });
      return;
    }

    const isDriver = route.user_id === uid;
    const isSeller = Boolean(existing.seller_user_id && existing.seller_user_id === uid);
    const isRequester = existing.requester_user_id === uid;
    if (!isDriver && !isSeller && !isRequester) {
      res.status(403).json({ error: 'Not authorized to update this reservation' });
      return;
    }

    const action = String(req.body?.action || '').trim();
    const requestedStatus = String(req.body?.status || existing.status);
    if (['cancelled', 'completed'].includes(route.status) && (action || requestedStatus !== 'cancelled')) {
      res.status(409).json({ error: 'This route is closed to reservation changes.' });
      return;
    }
    if (!action && !['pending', 'approved', 'declined', 'cancelled'].includes(requestedStatus)) {
      res.status(400).json({ error: 'Invalid reservation status' });
      return;
    }

    const declineReason = String(req.body?.declineReason || '').trim();
    const proposedDropoffInput = String(req.body?.proposedDropoffCity || '').trim();
    const updatedPickupInput = req.body?.pickupCity !== undefined ? String(req.body.pickupCity || '').trim() : null;

    let nextPickupCity: string = existing.pickup_city || '';
    let nextStopCity: string = existing.stop_city || '';
    let nextProposedDropoff: string = existing.proposed_dropoff_city || '';
    let nextDriverApproval: string = existing.driver_approval || (existing.status === 'approved' ? 'approved' : existing.status === 'declined' ? 'declined' : 'pending');
    let nextSellerApproval: string = existing.seller_approval || 'not_required';
    let nextWorkflowStage: string = existing.workflow_stage || (nextSellerApproval === 'pending' ? 'seller_review' : 'transporter_review');
    let nextDeclineReason: string = existing.decline_reason || '';
    let nextDeclinedBy: string | null = existing.declined_by || null;
    let nextStatus = existing.status as string;

    if (action === 'tweak_dropoff') {
      if (!isDriver) {
        res.status(403).json({ error: 'Only the transporter can suggest a drop-off tweak' });
        return;
      }
      if (!proposedDropoffInput) {
        res.status(400).json({ error: 'Please enter the suggested drop-off location near the buyer.' });
        return;
      }
      nextProposedDropoff = proposedDropoffInput;
      nextWorkflowStage = 'buyer_confirm_dropoff';
      nextStatus = 'pending';
    } else if (action === 'approve_dropoff') {
      if (!isRequester) {
        res.status(403).json({ error: 'Only the buyer can approve the tweaked drop-off location' });
        return;
      }
      if (existing.workflow_stage !== 'buyer_confirm_dropoff' || !existing.proposed_dropoff_city) {
        res.status(400).json({ error: 'There is no pending drop-off tweak to approve.' });
        return;
      }
      nextStopCity = existing.proposed_dropoff_city;
      nextProposedDropoff = '';
      nextDriverApproval = 'approved';
      nextWorkflowStage = 'confirmed';
      nextStatus = 'approved';
    } else if (requestedStatus === 'cancelled') {
      if (!isRequester && !isDriver && !isSeller) {
        res.status(403).json({ error: 'Not authorized to cancel' });
        return;
      }
      nextStatus = 'cancelled';
      nextWorkflowStage = 'cancelled';
    } else if (requestedStatus === 'declined') {
      if (!isDriver && !isSeller && !(isRequester && existing.workflow_stage === 'buyer_confirm_dropoff')) {
        res.status(403).json({ error: 'Not authorized to decline this transport request' });
        return;
      }
      if (!declineReason) {
        res.status(400).json({ error: 'Please state a reason when denying a transport request.' });
        return;
      }
      if (isDriver) {
        nextDriverApproval = 'declined';
        nextDeclinedBy = 'driver';
      } else if (isSeller) {
        nextSellerApproval = 'declined';
        nextDeclinedBy = 'seller';
      } else {
        nextDeclinedBy = 'buyer';
      }
      nextDeclineReason = declineReason;
      nextStatus = 'declined';
      nextWorkflowStage = 'declined';
    } else if (requestedStatus === 'approved') {
      if (!isDriver && !isSeller) {
        res.status(403).json({ error: 'Only the seller or transporter can accept this request' });
        return;
      }
      if (isSeller) {
        if (updatedPickupInput) nextPickupCity = updatedPickupInput;
        nextSellerApproval = 'approved';
        nextDeclineReason = '';
        nextDeclinedBy = null;
        if (nextDriverApproval === 'approved') {
          nextWorkflowStage = 'confirmed';
          nextStatus = 'approved';
        } else {
          // Stage 2 -> Stage 3: Seller accepted! Now forward to the transporter for final review
          nextWorkflowStage = 'transporter_review';
          nextStatus = 'pending';
        }
      }
      if (isDriver) {
        if (nextSellerApproval === 'pending') {
          res.status(400).json({ error: 'Waiting for the rabbit seller to accept and set pickup location first.' });
          return;
        }
        nextDriverApproval = 'approved';
        nextProposedDropoff = '';
        nextDeclineReason = '';
        nextDeclinedBy = null;
        nextWorkflowStage = 'confirmed';
        nextStatus = 'approved';
      }
    }

    const resSpecies: 'rabbit' | 'cavy' = existing.species === 'cavy' ? 'cavy' : 'rabbit';
    const hasSplitCap = Number(route.rabbit_spots || 0) > 0 || Number(route.cavy_spots || 0) > 0;
    if (existing.status !== 'approved' && nextStatus === 'approved') {
      const openForSpecies = hasSplitCap
        ? resSpecies === 'cavy'
          ? Math.max(0, Number(route.cavy_spots || 0) - Number(route.booked_cavy_spots || 0))
          : Math.max(0, Number(route.rabbit_spots || 0) - Number(route.booked_rabbit_spots || 0))
        : Math.max(0, Number(route.total_spots || 0) - Number(route.booked_spots || 0));
      if (existing.spots_requested > openForSpecies) {
        res.status(409).json({
          error: `There are not enough open ${resSpecies === 'cavy' ? 'cavy' : 'rabbit'} holes to approve this request (${openForSpecies} open).`,
        });
        return;
      }
    }

    const now = new Date().toISOString();
    const bookedSpeciesCol = resSpecies === 'cavy' ? 'booked_cavy_spots' : 'booked_rabbit_spots';
    db.transaction(() => {
      db.prepare(`
        UPDATE route_reservations
        SET pickup_city = ?, stop_city = ?, proposed_dropoff_city = ?, status = ?,
            driver_approval = ?, seller_approval = ?, workflow_stage = ?,
            decline_reason = ?, declined_by = ?, updated_at = ?
        WHERE id = ?
      `).run(
        nextPickupCity,
        nextStopCity,
        nextProposedDropoff,
        nextStatus,
        nextDriverApproval,
        nextSellerApproval,
        nextWorkflowStage,
        nextDeclineReason,
        nextDeclinedBy,
        now,
        existing.id
      );

      if (existing.status !== 'approved' && nextStatus === 'approved') {
        db.prepare(`UPDATE delivery_routes SET booked_spots = booked_spots + ?, ${bookedSpeciesCol} = ${bookedSpeciesCol} + ? WHERE id = ?`)
          .run(existing.spots_requested, existing.spots_requested, route.id);
      } else if (existing.status === 'approved' && nextStatus !== 'approved') {
        db.prepare(`UPDATE delivery_routes SET booked_spots = MAX(0, booked_spots - ?), ${bookedSpeciesCol} = MAX(0, ${bookedSpeciesCol} - ?) WHERE id = ?`)
          .run(existing.spots_requested, existing.spots_requested, route.id);
      }

      const schedule = mapRoute(route);
      const pickupLabel = describeRouteStop(schedule, nextPickupCity);
      const dropOffLabel = describeRouteStop(schedule, nextStopCity);
      const stops = nextPickupCity ? `from ${pickupLabel} to ${dropOffLabel}` : `at ${dropOffLabel}`;
      const departing = `Departs ${describeDeparture(schedule)}.`;
      const actorLabel = isDriver ? 'Transporter' : isSeller ? 'Seller' : 'Buyer';
      const insertDm = db.prepare(
        'INSERT INTO direct_messages (id, sender_user_id, recipient_user_id, body, created_at) VALUES (?, ?, ?, ?, ?)'
      );

      if (action === 'tweak_dropoff') {
        const msg = `[Drop-Off Tweak — ${route.title}] Transporter suggested a tweaked drop-off location near you: "${nextProposedDropoff}" (instead of "${existing.stop_city}"). Open Transport → Transporter Dash to approve or decline this new drop-off spot.`;
        insertDm.run(newId('msg'), uid, existing.requester_user_id, msg, now);
      } else if (action === 'approve_dropoff') {
        const msg = `[Transport Confirmed — ${route.title}] Buyer approved the tweaked drop-off "${nextStopCity}"! Pickup: ${pickupLabel} → Drop-off: ${dropOffLabel}. ${departing}`;
        insertDm.run(newId('msg'), uid, route.user_id, msg, now);
        if (existing.seller_user_id && existing.seller_user_id !== route.user_id) {
          insertDm.run(newId('msg'), uid, existing.seller_user_id, msg, now);
        }
      } else if (requestedStatus === 'declined') {
        const msg = `[Route Update — ${route.title}] Transport request ${stops} was DENIED by ${actorLabel}. Reason: "${nextDeclineReason}"`;
        if (!isRequester) insertDm.run(newId('msg'), uid, existing.requester_user_id, msg, now);
        if (!isDriver) insertDm.run(newId('msg'), uid, route.user_id, msg, now);
        if (!isSeller && existing.seller_user_id && existing.seller_user_id !== route.user_id) {
          insertDm.run(newId('msg'), uid, existing.seller_user_id, msg, now);
        }
      } else if (requestedStatus === 'approved') {
        if (nextStatus === 'approved') {
          const msg = `[Transport Confirmed — ${route.title}] APPROVED! Transport for ${existing.spots_requested} ${resSpecies} hole(s) ${stops} is confirmed and ready. ${departing}`;
          insertDm.run(newId('msg'), uid, existing.requester_user_id, msg, now);
          if (isDriver && existing.seller_user_id && existing.seller_user_id !== uid) {
            insertDm.run(newId('msg'), uid, existing.seller_user_id, msg, now);
          }
        } else if (isSeller && nextWorkflowStage === 'transporter_review') {
          // Now send the final request to the Transporter!
          const toDriver = `[Final Transport Request — ${route.title}] Seller accepted and set pickup at "${pickupLabel}" for ${existing.spots_requested} ${resSpecies} hole(s) (${existing.rabbit_summary || 'Animal'}) → Desired drop-off: "${dropOffLabel}". ${departing} Accept, tweak drop-off near buyer, or deny in Transporter Dash.`;
          insertDm.run(newId('msg'), existing.requester_user_id, route.user_id, toDriver, now);
          const toBuyer = `[Step 2 — Sent to Transporter — ${route.title}] Seller accepted your request and set pickup at "${pickupLabel}". ${departing} Your request has now been sent to the transporter for final approval!`;
          insertDm.run(newId('msg'), uid, existing.requester_user_id, toBuyer, now);
        }
      } else if (requestedStatus === 'cancelled' && existing.status !== 'cancelled') {
        const msg = `[Route Update — ${route.title}] Reservation for ${existing.spots_requested} carrier space(s) ${stops} was cancelled.`;
        insertDm.run(newId('msg'), uid, route.user_id, msg, now);
        if (existing.seller_user_id && existing.seller_user_id !== route.user_id) {
          insertDm.run(newId('msg'), uid, existing.seller_user_id, msg, now);
        }
      }
    })();

    const updated = db.prepare(`
      SELECT rr.*, s.name as requester_rabbitry_name, s.slug as requester_slug, s.owner_name as requester_owner_name, s.phone as requester_phone, ss.name as seller_rabbitry_name
      FROM route_reservations rr
      JOIN rabbitry_settings s ON s.user_id = rr.requester_user_id
      LEFT JOIN rabbitry_settings ss ON ss.user_id = rr.seller_user_id
      WHERE rr.id = ?
    `).get(existing.id);
    res.json(mapReservation(updated));
  });

  // Driver posts a Route Broadcast Announcement to ALL reserved riders (also pushes a DM to each rider!)
  router.post('/deliveries/routes/:id/announcements', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const route = db.prepare('SELECT * FROM delivery_routes WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!route) {
      res.status(404).json({ error: 'Only the route driver can post announcements' });
      return;
    }

    const bodyText = String(req.body?.body || '').trim();
    if (!bodyText) {
      res.status(400).json({ error: 'Announcement text is required' });
      return;
    }

    const id = newId('ann');
    const now = new Date().toISOString();
    db.prepare('INSERT INTO route_announcements (id, route_id, sender_user_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, route.id, uid, bodyText.slice(0, 2000), now);

    // Broadcast to every pending or approved rider on this route via Direct Message
    const riders = db.prepare(`
      SELECT DISTINCT requester_user_id FROM route_reservations
      WHERE route_id = ? AND status IN ('pending', 'approved')
    `).all(route.id) as Array<{ requester_user_id: string }>;

    const insertDm = db.prepare(
      'INSERT INTO direct_messages (id, sender_user_id, recipient_user_id, body, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    for (const rider of riders) {
      insertDm.run(newId('msg'), uid, rider.requester_user_id, `[Route Announcement — ${route.title}] ${bodyText}`, now);
    }

    const row = db.prepare(`
      SELECT a.*, s.name as sender_rabbitry_name
      FROM route_announcements a JOIN rabbitry_settings s ON s.user_id = a.sender_user_id
      WHERE a.id = ?
    `).get(id);
    res.status(201).json({ announcement: mapAnnouncement(row), notifiedRidersCount: riders.length });
  });

  // List scheduled pickups & handoffs
  router.get('/deliveries/pickups', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const status = String(req.query.status || 'all');

    let where = 'WHERE p.user_id = ?';
    if (status === 'upcoming') {
      where += " AND p.status IN ('scheduled', 'confirmed', 'in_transit')";
    } else if (status === 'completed') {
      where += " AND p.status = 'completed'";
    }

    const rows = db.prepare(`
      SELECT p.*,
        r.name as rabbit_name, r.tattoo as rabbit_tattoo,
        rt.title as route_title
      FROM pickup_handoffs p
      LEFT JOIN rabbits r ON r.id = p.rabbit_id
      LEFT JOIN delivery_routes rt ON rt.id = p.route_id
      ${where}
      ORDER BY CASE p.status WHEN 'completed' THEN 1 WHEN 'cancelled' THEN 2 ELSE 0 END, p.scheduled_date ASC
    `).all(uid);

    res.json(rows.map(mapPickup));
  });

  // Create pickup / handoff
  router.post('/deliveries/pickups', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const b = req.body || {};
    if (!b.scheduledDate) {
      res.status(400).json({ error: 'scheduledDate is required' });
      return;
    }

    const reservationId = typeof b.reservationId === 'string' && b.reservationId ? b.reservationId : null;
    if (reservationId && (b.pickupType !== 'incoming_pickup' || b.routeId)) {
      res.status(400).json({ error: 'A rider reservation can only link to an incoming pickup, not to a separate route.' });
      return;
    }
    if (reservationId && !db.prepare(`
      SELECT id FROM route_reservations WHERE id = ? AND (requester_user_id = ? OR seller_user_id = ?)
        AND status = 'approved'
    `).get(reservationId, uid, uid)) {
      res.status(400).json({ error: 'Choose an approved reservation that belongs to this workspace.' });
      return;
    }

    let contactName = String(b.contactName || '').trim();
    let contactPhone = String(b.contactPhone || '').trim();
    if (b.contactId) {
      const c = db.prepare('SELECT name, phone FROM contacts WHERE id = ? AND user_id = ?').get(b.contactId, uid) as any;
      if (c) {
        if (!contactName) contactName = c.name;
        if (!contactPhone) contactPhone = c.phone;
      }
    }

    let priceCents = b.priceCents === undefined ? 0 : typeof b.priceCents === 'number' ? b.priceCents : NaN;
    let rabbitName = '';
    if (b.rabbitId) {
      const rab = db.prepare('SELECT name, price_cents FROM rabbits WHERE id = ? AND user_id = ?').get(b.rabbitId, uid) as any;
      if (rab) {
        rabbitName = rab.name;
        if (b.priceCents === undefined && b.pickupType !== 'incoming_pickup' && rab.price_cents) priceCents = Number(rab.price_cents);
      }
    }

    const id = newId('pku');
    const now = new Date().toISOString();
    const taskId = newId('tsk');
    const pickupType: PickupType = b.pickupType || 'barn_pickup';
    if (!Object.hasOwn(HANDOFF_LABELS, pickupType)) {
      res.status(400).json({ error: 'Choose a valid handoff type.' });
      return;
    }
    if (b.routeId) {
      const route = db.prepare('SELECT booked_spots, total_spots, status FROM delivery_routes WHERE id = ? AND user_id = ?').get(b.routeId, uid);
      if (!route || route.booked_spots >= route.total_spots || ['completed', 'cancelled'].includes(route.status)) {
        res.status(400).json({ error: 'Choose one of your routes with available carrier space.' });
        return;
      }
    }
    const contactRole = pickupType === 'incoming_pickup' ? 'Seller' : 'Buyer';
    const depositCents = b.depositCents === undefined ? 0 : typeof b.depositCents === 'number' ? b.depositCents : NaN;
    const payment = handoffPayment(priceCents, depositCents, b.allowCredit === true);
    const paymentError = payment.priceError || payment.depositError || payment.creditError;
    if (paymentError) {
      res.status(400).json({ error: paymentError });
      return;
    }
    const paidInFull = b.paidInFull ? 1 : priceCents > 0 && depositCents >= priceCents ? 1 : 0;

    db.transaction(() => {
      // Add reminder task for Calendar Sync
      const taskTitle = `${HANDOFF_LABELS[pickupType]} · ${rabbitName || contactName || contactRole}`;

      db.prepare(`
        INSERT INTO tasks (id, user_id, title, category, due_date, status, priority, recurrence, rabbit_id, notes, created_at)
        VALUES (?, ?, ?, 'delivery', ?, 'pending', 'high', 'none', ?, ?, ?)
      `).run(
        taskId,
        uid,
        taskTitle,
        String(b.scheduledDate),
        b.rabbitId || null,
        `${b.timeWindow ? `${b.timeWindow} • ` : ''}${b.location || ''}`,
        now
      );

      db.prepare(`
        INSERT INTO pickup_handoffs (
          id, user_id, route_id, rabbit_id, contact_id, contact_name, contact_phone,
          pickup_type, scheduled_date, time_window, location, price_cents, deposit_cents,
          paid_in_full, pedigree_ready, tattoo_checked, carrier_ready, status, notes, created_at, task_id, route_reservation_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        uid,
        b.routeId || null,
        b.rabbitId || null,
        b.contactId || null,
        contactName || contactRole,
        contactPhone,
        pickupType,
        String(b.scheduledDate),
        String(b.timeWindow || ''),
        String(b.location || ''),
        priceCents,
        depositCents,
        paidInFull,
        b.pedigreeReady ? 1 : 0,
        b.tattooChecked ? 1 : 0,
        b.carrierReady ? 1 : 0,
        b.status || 'scheduled',
        String(b.notes || ''),
        now,
        taskId,
        reservationId
      );

      // Increment booked_spots on linked route if applicable
      if (b.routeId) {
        db.prepare('UPDATE delivery_routes SET booked_spots = booked_spots + 1 WHERE id = ? AND user_id = ?')
          .run(b.routeId, uid);
      }
    })();

    const row = db.prepare(`
      SELECT p.*, r.name as rabbit_name, r.tattoo as rabbit_tattoo, rt.title as route_title
      FROM pickup_handoffs p
      LEFT JOIN rabbits r ON r.id = p.rabbit_id
      LEFT JOIN delivery_routes rt ON rt.id = p.route_id
      WHERE p.id = ?
    `).get(id);
    res.status(201).json(mapPickup(row));
  });

  // Update pickup (checklist toggles, status, or Complete & Record Sale!)
  router.put('/deliveries/pickups/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM pickup_handoffs WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Pickup not found' });
      return;
    }

    const b = req.body || {};
    const completeAndRecordSale = Boolean(b.completeAndRecordSale);
    const nextStatus = completeAndRecordSale ? 'completed' : b.status ?? existing.status;
    const nextType: PickupType = b.pickupType ?? existing.pickup_type;
    const nextRouteId = b.routeId === undefined ? existing.route_id : b.routeId;
    if (existing.route_reservation_id && (nextType !== 'incoming_pickup' || nextRouteId)) {
      res.status(409).json({ error: 'This reservation-linked handoff must stay an incoming pickup. Create a separate handoff for another type.' });
      return;
    }
    const previousBookedRoute = existing.status !== 'cancelled' ? existing.route_id : null;
    const nextBookedRoute = nextStatus !== 'cancelled' ? nextRouteId : null;
    if (nextBookedRoute && nextBookedRoute !== previousBookedRoute) {
      const route = db.prepare('SELECT booked_spots, total_spots, status FROM delivery_routes WHERE id = ? AND user_id = ?').get(nextBookedRoute, uid);
      if (!route || route.booked_spots >= route.total_spots || ['completed', 'cancelled'].includes(route.status)) {
        res.status(400).json({ error: 'Choose one of your routes with available carrier space.' });
        return;
      }
    }
    if (b.pickupType !== undefined && !Object.hasOwn(HANDOFF_LABELS, nextType)) {
      res.status(400).json({ error: 'Choose a valid handoff type.' });
      return;
    }
    const nextRabbitId = b.rabbitId === undefined ? existing.rabbit_id : b.rabbitId;
    const nextContactId = b.contactId === undefined ? existing.contact_id : b.contactId;
    const nextDate = b.scheduledDate ?? existing.scheduled_date;
    const nextContact = b.contactName ?? existing.contact_name;
    const nextLocation = b.location ?? existing.location;
    const nextTime = b.timeWindow ?? existing.time_window;
    const nextPrice = b.priceCents === undefined ? Number(existing.price_cents) : typeof b.priceCents === 'number' ? b.priceCents : NaN;
    const nextDeposit = b.depositCents === undefined ? Number(existing.deposit_cents) : typeof b.depositCents === 'number' ? b.depositCents : NaN;
    const paymentChanged = b.priceCents !== undefined || b.depositCents !== undefined;
    if (paymentChanged) {
      const unchangedCredit = nextPrice === Number(existing.price_cents) && nextDeposit === Number(existing.deposit_cents);
      const payment = handoffPayment(nextPrice, nextDeposit, b.allowCredit === true || unchangedCredit);
      const paymentError = payment.priceError || payment.depositError || payment.creditError;
      if (paymentError) {
        res.status(400).json({ error: paymentError });
        return;
      }
    }
    let nextPaidInFull = existing.paid_in_full;
    if (paymentChanged && existing.status !== 'completed') nextPaidInFull = nextPrice > 0 && nextDeposit >= nextPrice ? 1 : 0;
    if (b.paidInFull !== undefined) nextPaidInFull = b.paidInFull ? 1 : 0;
    if (completeAndRecordSale) nextPaidInFull = 1;

    let createdTransfer = null;
    db.transaction(() => {
      db.prepare(`
        UPDATE pickup_handoffs SET
          route_id = ?, rabbit_id = ?, contact_id = ?, contact_name = ?, contact_phone = ?,
          pickup_type = ?, scheduled_date = ?, time_window = ?, location = ?,
          price_cents = ?, deposit_cents = ?, paid_in_full = ?,
          pedigree_ready = ?, tattoo_checked = ?, carrier_ready = ?,
          status = ?, notes = ?
        WHERE id = ? AND user_id = ?
      `).run(
        nextRouteId,
        nextRabbitId,
        nextContactId,
        nextContact,
        b.contactPhone ?? existing.contact_phone,
        nextType,
        nextDate,
        nextTime,
        nextLocation,
        nextPrice,
        nextDeposit,
        nextPaidInFull,
        b.pedigreeReady === undefined ? existing.pedigree_ready : b.pedigreeReady ? 1 : 0,
        b.tattooChecked === undefined ? existing.tattoo_checked : b.tattooChecked ? 1 : 0,
        b.carrierReady === undefined ? existing.carrier_ready : b.carrierReady ? 1 : 0,
        nextStatus,
        b.notes ?? existing.notes,
        existing.id,
        uid
      );

      if (previousBookedRoute !== nextBookedRoute) {
        if (previousBookedRoute) {
          db.prepare('UPDATE delivery_routes SET booked_spots = MAX(0, booked_spots - 1) WHERE id = ? AND user_id = ?').run(previousBookedRoute, uid);
        }
        if (nextBookedRoute) {
          db.prepare('UPDATE delivery_routes SET booked_spots = booked_spots + 1 WHERE id = ? AND user_id = ?').run(nextBookedRoute, uid);
        }
      }
      if (existing.task_id) {
        const rabbit = nextRabbitId
          ? db.prepare('SELECT name FROM rabbits WHERE id = ? AND user_id = ?').get(nextRabbitId, uid)
          : null;
        const title = `${HANDOFF_LABELS[nextType] || 'Handoff'} · ${rabbit?.name || nextContact}`;
        const taskStatus = nextStatus === 'completed' ? 'completed' : nextStatus === 'cancelled' ? 'skipped' : null;
        db.prepare(`
          UPDATE tasks SET title = ?, rabbit_id = ?, due_date = ?, notes = ?,
            status = COALESCE(?, status),
            completed_at = CASE WHEN ? = 'completed' THEN COALESCE(completed_at, ?) ELSE completed_at END
          WHERE id = ? AND user_id = ?
        `).run(title, nextRabbitId, nextDate, `${nextTime ? `${nextTime} • ` : ''}${nextLocation}`,
          taskStatus, taskStatus, new Date().toISOString(), existing.task_id, uid);
      }

      if (completeAndRecordSale && existing.status !== 'completed') {
        const now = new Date().toISOString();
        const totalCents = nextPrice;
        if (nextRabbitId && nextType !== 'incoming_pickup') {
          db.prepare("UPDATE rabbits SET status = 'sold', is_public_for_sale = 0, updated_at = ? WHERE id = ? AND user_id = ?")
            .run(now, nextRabbitId, uid);
          if (b.transferPedigree) {
            try {
              createdTransfer = createPedigreeTransferRecord(db, uid, {
                rabbitId: nextRabbitId,
                buyerName: b.contactName ?? nextContact,
                buyerEmail: b.buyerEmail || '',
                recipientUserId: b.recipientUserId || null,
                salePriceCents: totalCents > 0 ? totalCents : null,
                markSold: true,
                recordSaleTransaction: false, // already recorded below
                notes: `Transferred via ${HANDOFF_LABELS[nextType]} on ${nextDate}`,
              });
            } catch {
              createdTransfer = null;
            }
          }
        }
        if (totalCents > 0) {
          const txType = nextType === 'incoming_pickup' ? 'expense' : 'income';
          const txCat = nextType === 'incoming_pickup' ? 'Breeding Stock Purchase' : 'Rabbit Sales';
          db.prepare(`
            INSERT INTO transactions (id, user_id, type, category, amount_cents, date, description, rabbit_id, contact_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            newId('txn'),
            uid,
            txType,
            txCat,
            totalCents,
            nextDate,
            `${nextType === 'incoming_pickup' ? 'Purchased' : 'Delivered'} (${nextContact})`,
            nextRabbitId || null,
            nextContactId || null,
            now
          );
        }
      }

    })();

    const updated = db.prepare(`
      SELECT p.*, r.name as rabbit_name, r.tattoo as rabbit_tattoo, rt.title as route_title
      FROM pickup_handoffs p
      LEFT JOIN rabbits r ON r.id = p.rabbit_id
      LEFT JOIN delivery_routes rt ON rt.id = p.route_id
      WHERE p.id = ?
    `).get(existing.id);
    res.json({ ...mapPickup(updated), transfer: createdTransfer });
  });

  function handoffRemovalState(id: string, uid: string) {
    const handoff = db.prepare(`
      SELECT p.*, r.name AS rabbit_name, r.tattoo AS rabbit_tattoo, rt.title AS route_title
      FROM pickup_handoffs p
      LEFT JOIN rabbits r ON r.id = p.rabbit_id AND r.user_id = p.user_id
      LEFT JOIN delivery_routes rt ON rt.id = p.route_id AND rt.user_id = p.user_id
      WHERE p.id = ? AND p.user_id = ?
    `).get(id, uid) as any;
    if (!handoff) return null;
    const reservation = handoff.route_reservation_id ? db.prepare(`
      SELECT rr.id, rr.status, rr.stop_city AS stopCity, rt.title AS routeTitle
      FROM route_reservations rr JOIN delivery_routes rt ON rt.id = rr.route_id
      WHERE rr.id = ? AND (rr.requester_user_id = ? OR rr.seller_user_id = ?)
    `).get(handoff.route_reservation_id, uid, uid) : null;
    const finished = handoff.status === 'completed' || handoff.status === 'cancelled';
    const hasRelatedRecords = Boolean(handoff.route_id || handoff.route_reservation_id || handoff.contact_id ||
      handoff.contact_phone || !['', 'Buyer', 'Seller'].includes(handoff.contact_name) ||
      handoff.deposit_cents || handoff.paid_in_full);
    const task = handoff.task_id ? db.prepare('SELECT status FROM tasks WHERE id = ? AND user_id = ?').get(handoff.task_id, uid) : null;
    const version = createHash('sha256').update(JSON.stringify([handoff, reservation, task])).digest('hex');
    return { handoff, preview: {
      handoff: mapPickup(handoff),
      reservation: reservation ?? null,
      canCancel: !finished,
      canDelete: !finished && !hasRelatedRecords,
      version,
    } };
  }

  router.get('/deliveries/pickups/:id/removal-preview', (req: AuthRequest, res) => {
    const state = handoffRemovalState(String(req.params.id), req.userId!);
    if (!state) { res.status(404).json({ error: 'Pickup not found' }); return; }
    res.set('Cache-Control', 'no-store').json(state.preview);
  });

  router.post('/deliveries/pickups/:id/cancel', (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const uid = req.userId!;
    const outcome = db.transaction(() => {
      const state = handoffRemovalState(id, uid);
      if (!state) return 404;
      if (!state.preview.canCancel || req.body?.version !== state.preview.version) return 409;
      db.prepare("UPDATE pickup_handoffs SET status = 'cancelled' WHERE id = ? AND user_id = ?").run(id, uid);
      if (state.handoff.route_id) {
        db.prepare('UPDATE delivery_routes SET booked_spots = MAX(0, booked_spots - 1) WHERE id = ? AND user_id = ?')
          .run(state.handoff.route_id, uid);
      }
      if (state.handoff.task_id) {
        db.prepare("UPDATE tasks SET status = 'skipped' WHERE id = ? AND user_id = ? AND status = 'pending'")
          .run(state.handoff.task_id, uid);
      }
      return 200;
    })();
    if (outcome === 404) { res.status(404).json({ error: 'Pickup not found' }); return; }
    if (outcome === 409) { res.status(409).json({ error: 'The handoff changed or is already finished. Review it again.' }); return; }
    res.json({ ok: true });
  });

  // Older clients may omit a preview, but may never destroy related history.
  router.delete('/deliveries/pickups/:id', (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const uid = req.userId!;
    const outcome = db.transaction(() => {
      const state = handoffRemovalState(id, uid);
      if (!state) return 404;
      if (!state.preview.canDelete || (req.query.preview !== undefined && req.query.preview !== state.preview.version)) return 409;
      db.prepare('DELETE FROM pickup_handoffs WHERE id = ? AND user_id = ?').run(id, uid);
      if (state.handoff.task_id) {
        db.prepare("DELETE FROM tasks WHERE id = ? AND user_id = ? AND status = 'pending'").run(state.handoff.task_id, uid);
      }
      return 200;
    })();
    if (outcome === 404) { res.status(404).json({ error: 'Pickup not found' }); return; }
    if (outcome === 409) { res.status(409).json({ error: 'Review the handoff. Related or finished handoffs must remain in history.' }); return; }
    res.json({ ok: true });
  });

  return router;
}

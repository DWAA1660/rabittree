import { Router } from 'express';
import {
  ALL_BREEDS,
  analyzePedigree,
  buildPedigreeTree,
  type Rabbit,
} from '@rabbittree/shared';
import type { DB } from '../db.js';
import { newId, verifySessionToken } from '../auth.js';
import { mapRabbit, mapSettings } from '../mappers.js';
import {
  buildPublicRouteDetail,
  computeLocalPickupDistance,
  loadActivePublicRoutes,
  loadAllRabbitPinsMap,
  loadPublicRouteById,
  matchAvailableRoutesForListing,
  type BuyerLocationFilter,
} from '../routeMatching.js';

const publicGeoCache = new Map<string, { ts: number; results: Array<{ label: string; secondary: string; lat: number; lon: number }> }>();
const PUBLIC_GEO_TTL_MS = 1000 * 60 * 30;

function marketplaceBreedKey(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

const marketplaceBreedLabels = new Map(ALL_BREEDS.map((label) => [marketplaceBreedKey(label), label]));

function icsEscape(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function createPublicRouter(db: DB): Router {
  const router = Router();

  // Shareable 8-generation digital web pedigree (respects Private / Public setting!)
  router.get('/public/pedigree/:shareToken', (req, res) => {
    const rootRow = db.prepare('SELECT * FROM rabbits WHERE share_token = ?').get(req.params.shareToken) as any;
    if (!rootRow) {
      res.status(404).json({ error: 'Shared pedigree not found' });
      return;
    }

    const settingsRow = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(rootRow.user_id);
    const settings = settingsRow ? mapSettings(settingsRow) : null;

    // Enforce Private pedigree unless the authenticated owner is viewing it
    if (rootRow.is_pedigree_public === 0) {
      let viewerId: string | null = null;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
          const payload = verifySessionToken(authHeader.slice(7), db);
          viewerId = payload.sub;
        } catch {
          viewerId = null;
        }
      }
      if (viewerId !== rootRow.user_id) {
        res.status(403).json({
          error: 'This pedigree is set to Private by the breeder.',
          isPrivate: true,
          rabbitName: `${rootRow.prefix ? `${rootRow.prefix} ` : ''}${rootRow.name}`,
          rabbitry: settings
            ? { name: settings.name, slug: settings.slug, ownerName: settings.ownerName, location: settings.location }
            : null,
        });
        return;
      }
    }

    const generations = Math.min(8, Math.max(2, Number(req.query.generations || 8)));
    const allRows = db.prepare(`
      SELECT r.*,
        (SELECT COUNT(*) FROM show_records sr WHERE sr.rabbit_id = r.id AND sr.won_leg = 1) as legs_count
      FROM rabbits r
      WHERE r.user_id = ?
    `).all(rootRow.user_id);

    const map = new Map<string, Rabbit>(allRows.map((r: any) => [r.id, mapRabbit(r)]));
    const root = map.get(rootRow.id)!;
    const tree = buildPedigreeTree(root.id, map, generations);
    const analysis = analyzePedigree(root.sireId, root.damId, map, 6);

    res.json({
      rabbit: root,
      tree,
      analysis,
      rabbitry: settings
        ? {
            name: settings.name,
            prefix: settings.prefix,
            rabbitreeNumber: settings.rabbitreeNumber,
            speciesMode: settings.speciesMode,
            arbaNumber: settings.arbaNumber,
            ownerName: settings.ownerName,
            location: settings.location,
            website: settings.website,
            email: settings.email,
            phone: settings.phone,
            avatarUrl: settings.avatarUrl,
            weightUnit: settings.weightUnit,
            slug: settings.slug,
          }
        : null,
    });
  });

  // Public RabbitTree Marketplace — all rabbits & cavies marked for sale across public rabbitries/caviaries
  router.get('/public/marketplace', (req, res) => {
    const breed = marketplaceBreedKey(String(req.query.breed || ''));
    const species = String(req.query.species || 'all');
    const sex = String(req.query.sex || 'all');
    const q = String(req.query.q || '').trim().toLowerCase();
    const maxPriceCents = req.query.maxPriceCents ? Number(req.query.maxPriceCents) : null;
    const hasRoutes = req.query.hasRoutes === 'true';
    const sort = String(req.query.sort || 'newest');

    const buyerCity = String(req.query.buyerCity || '').trim();
    const buyerLatRaw = req.query.buyerLat !== undefined && req.query.buyerLat !== '' ? Number(req.query.buyerLat) : NaN;
    const buyerLonRaw = req.query.buyerLon !== undefined && req.query.buyerLon !== '' ? Number(req.query.buyerLon) : NaN;
    const buyerMaxMilesRaw = req.query.buyerMaxMiles !== undefined && req.query.buyerMaxMiles !== '' ? Number(req.query.buyerMaxMiles) : 50;
    const buyerMaxMiles = Number.isFinite(buyerMaxMilesRaw) ? Math.max(0, Math.min(2000, buyerMaxMilesRaw)) : 50;
    const hasBuyerFilter = Boolean(buyerCity || (Number.isFinite(buyerLatRaw) && Number.isFinite(buyerLonRaw)));
    const buyerFilter: BuyerLocationFilter | null = hasBuyerFilter
      ? {
          city: buyerCity,
          lat: Number.isFinite(buyerLatRaw) ? buyerLatRaw : null,
          lon: Number.isFinite(buyerLonRaw) ? buyerLonRaw : null,
          maxMiles: buyerMaxMiles,
        }
      : null;

    const rows = db.prepare(`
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
      LEFT JOIN rabbitry_settings rs ON rs.user_id = r.user_id
      LEFT JOIN rabbits s ON s.id = r.sire_id
      LEFT JOIN rabbits d ON d.id = r.dam_id
      WHERE r.origin != 'external'
        AND (r.is_public_for_sale = 1 OR r.status = 'for_sale')
        AND r.status NOT IN ('sold', 'butchered', 'deceased', 'archived')
      ORDER BY r.updated_at DESC
      LIMIT 200
    `).all() as any[];

    // Only match routes departing within the next 3 weeks (21 days) so routes aren't too far out for a for-sale bunny
    const activeRoutes = loadActivePublicRoutes(db, { maxDaysAhead: 21 });
    const pinsByRabbit = loadAllRabbitPinsMap(db);
    const getPhotosStmt = db.prepare(
      'SELECT photo_url FROM rabbit_photos WHERE rabbit_id = ? ORDER BY taken_date DESC, created_at DESC LIMIT 10'
    );

    let listings = rows.map((row) => {
      const rabbit = mapRabbit(row);
      const extraPhotos = (getPhotosStmt.all(rabbit.id) as Array<{ photo_url: string }>).map((p) => p.photo_url);
      const photos = Array.from(
        new Set([rabbit.photoUrl, ...extraPhotos].filter((u): u is string => Boolean(u)))
      ).slice(0, 10);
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

      const rabbitPins = pinsByRabbit.get(rabbit.id);
      const availableRoutes = matchAvailableRoutesForListing(
        {
          userId: row.user_id,
          location: row.rabbitry_location || '',
          lat: sellerLat,
          lon: sellerLon,
          maxMeetMiles: effectiveRouteMeetMiles,
          species: rabbit.species,
        },
        rabbitPins,
        activeRoutes,
        buyerFilter
      );

      const localPickupDistanceMiles = computeLocalPickupDistance(
        { location: row.rabbitry_location || '', lat: sellerLat, lon: sellerLon },
        buyerFilter
      );
      const isLocalPickupEligible = Boolean(
        buyerFilter && localPickupDistanceMiles !== null && localPickupDistanceMiles <= buyerFilter.maxMiles
      );

      const comparisons = availableRoutes.map((route) => route.buyerDistanceMiles)
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0);
      if (isLocalPickupEligible && localPickupDistanceMiles !== null) comparisons.push(localPickupDistanceMiles);
      const closestComparisonMiles = buyerFilter && comparisons.length ? Math.min(...comparisons) : null;

      return {
        ...rabbit,
        closestComparisonMiles,
        breed: marketplaceBreedLabels.get(marketplaceBreedKey(rabbit.breed)) ?? rabbit.breed,
        rabbitryName: row.rabbitry_name || 'RabbitTree Member',
        rabbitrySlug: row.rabbitry_slug || '',
        rabbitreeNumber: row.rabbitree_number || '',
        rabbitryOwner: row.rabbitry_owner || '',
        rabbitryLocation: row.rabbitry_location || '',
        sellerLocationLat: sellerLat,
        sellerLocationLon: sellerLon,
        effectiveRouteMeetMiles,
        availableRoutesCount: availableRoutes.length,
        availableRoutes,
        pinnedRoutes: rabbitPins ? Array.from(rabbitPins.values()) : [],
        localPickupDistanceMiles,
        isLocalPickupEligible,
        rabbitryEmail: row.rabbitry_email || '',
        rabbitryPhone: row.rabbitry_phone || '',
        weightUnit: row.weight_unit || 'lbs_oz',
        currency: row.currency || 'USD',
        photos,
      };
    });

    if (buyerFilter) {
      listings = listings.filter((l) => l.availableRoutesCount > 0 || l.isLocalPickupEligible);
    }

    const breedCountsMap = new Map<string, { label: string; count: number }>();
    for (const l of listings) {
      const key = marketplaceBreedKey(l.breed || '');
      if (key) {
        const existing = breedCountsMap.get(key);
        if (existing) existing.count += 1;
        else breedCountsMap.set(key, {
          label: marketplaceBreedLabels.get(key) ?? l.breed.trim().replace(/\s+/gu, ' '),
          count: 1,
        });
      }
    }

    if (breed && breed !== 'all') {
      listings = listings.filter((l) => marketplaceBreedKey(l.breed || '') === breed);
    }
    if (species === 'rabbit' || species === 'cavy') {
      listings = listings.filter((l) => l.species === species);
    }
    if (sex !== 'all') {
      listings = listings.filter((l) => l.sex === sex);
    }
    if (maxPriceCents && maxPriceCents > 0) {
      listings = listings.filter((l) => l.priceCents !== null && l.priceCents <= maxPriceCents);
    }
    if (hasRoutes) {
      listings = listings.filter((l) => l.availableRoutesCount > 0);
    }
    if (q) {
      const qTokens = q.split(/\s+/).filter(Boolean);
      listings = listings.filter((l) => {
        const speciesTerms =
          l.species === 'cavy'
            ? 'cavy cavies guinea pig guinea pigs piggy piggies'
            : 'rabbit rabbits bunny bunnies';
        const haystack = [
          l.name,
          l.prefix,
          l.breed,
          l.variety,
          speciesTerms,
          l.sex,
          l.rabbitryName,
          l.rabbitreeNumber || '',
          l.rabbitryLocation,
          l.notes,
        ]
          .join(' ')
          .toLowerCase();
        return qTokens.every((token) => haystack.includes(token));
      });
    }

    if (sort === 'price_asc') {
      listings.sort((a, b) => (a.priceCents ?? Number.MAX_SAFE_INTEGER) - (b.priceCents ?? Number.MAX_SAFE_INTEGER));
    } else if (sort === 'price_desc') {
      listings.sort((a, b) => (b.priceCents ?? 0) - (a.priceCents ?? 0));
    } else if (sort === 'routes_desc') {
      listings.sort((a, b) => b.availableRoutesCount - a.availableRoutesCount);
    } else if (sort === 'closest' && buyerFilter) {
      listings.sort((a, b) => {
        if (a.closestComparisonMiles === null) return b.closestComparisonMiles === null ? 0 : 1;
        if (b.closestComparisonMiles === null) return -1;
        return a.closestComparisonMiles - b.closestComparisonMiles;
      });
    }

    const breeds = Array.from(breedCountsMap.values())
      .map(({ label, count }) => ({ breed: label, count }))
      .sort((a, b) => b.count - a.count || a.breed.localeCompare(b.breed));

    res.json({ listings, breeds });
  });

  // Public shareable Route-First Shopping page (/routes/:id) — lists all for-sale rabbits that can ride this route
  router.get('/public/routes/:id', (req, res) => {
    let viewerId: string | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const payload = verifySessionToken(authHeader.slice(7), db);
        viewerId = payload.sub;
      } catch {
        viewerId = null;
      }
    }

    const route = loadPublicRouteById(db, String(req.params.id), viewerId);
    if (!route) {
      res.status(404).json({ error: 'Delivery route not found' });
      return;
    }

    const pickupStopIndexRaw =
      req.query.pickupStopIndex !== undefined && req.query.pickupStopIndex !== ''
        ? Number(req.query.pickupStopIndex)
        : null;
    const maxPriceCents = req.query.maxPriceCents ? Number(req.query.maxPriceCents) : null;

    const detail = buildPublicRouteDetail(db, route, {
      pickupStopIndex: pickupStopIndexRaw !== null && Number.isFinite(pickupStopIndexRaw) ? pickupStopIndexRaw : null,
      breed: String(req.query.breed || '').trim(),
      species: String(req.query.species || 'all'),
      sex: String(req.query.sex || 'all'),
      maxPriceCents,
      q: String(req.query.q || '').trim(),
    });

    res.json(detail);
  });

  // Cached real-road driving geometry proxy (OSRM) for rendering Google-Maps-style loop route maps
  const routeGeoCache = new Map<string, { ts: number; coordinates: Array<[number, number]>; distanceMiles: number | null }>();
  router.get('/public/route-geometry', async (req, res) => {
    const rawPoints = String(req.query.points || '').trim();
    const pairs = rawPoints
      .split(';')
      .map((part) => part.split(',').map(Number))
      .filter((pair) => pair.length === 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]));

    if (pairs.length < 2 || pairs.length > 25) {
      res.status(400).json({ error: 'Provide between 2 and 25 valid lon,lat coordinate pairs' });
      return;
    }

    const cacheKey = pairs.map(([lon, lat]) => `${lon.toFixed(4)},${lat.toFixed(4)}`).join(';');
    const cached = routeGeoCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 1000 * 60 * 60) {
      res.json({ coordinates: cached.coordinates, distanceMiles: cached.distanceMiles });
      return;
    }

    const fallbackCoords: Array<[number, number]> = pairs.map(([lon, lat]) => [lat, lon]);
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${cacheKey}?overview=full&geometries=geojson`;
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'RabbitTree/1.0 (route-map)' },
        signal: AbortSignal.timeout(6000),
      });
      if (resp.ok) {
        const json: any = await resp.json();
        const route = json?.routes?.[0];
        const geoCoords = route?.geometry?.coordinates;
        if (Array.isArray(geoCoords) && geoCoords.length >= 2) {
          const coordinates: Array<[number, number]> = geoCoords.map((pt: [number, number]) => [pt[1], pt[0]]);
          const distanceMiles =
            typeof route.distance === 'number' && Number.isFinite(route.distance)
              ? Math.round(route.distance / 1609.344)
              : null;
          routeGeoCache.set(cacheKey, { ts: Date.now(), coordinates, distanceMiles });
          res.json({ coordinates, distanceMiles });
          return;
        }
      }
    } catch {
      // Fall back to direct segments between waypoints if OSRM is unreachable
    }

    res.json({ coordinates: fallbackCoords, distanceMiles: null });
  });

  // Public city autocomplete for logged-out Marketplace buyers selecting their town
  router.get('/public/geo/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      res.json([]);
      return;
    }
    const cacheKey = q.toLowerCase();
    const cached = publicGeoCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < PUBLIC_GEO_TTL_MS) {
      res.json(cached.results);
      return;
    }

    const headers = {
      'User-Agent': 'RabbitTree/0.12 (Rabbitry Marketplace City Filter)',
      'Accept-Language': 'en-US,en;q=0.9',
    };

    try {
      const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
      nomUrl.searchParams.set('format', 'jsonv2');
      nomUrl.searchParams.set('addressdetails', '1');
      nomUrl.searchParams.set('featuretype', 'settlement');
      nomUrl.searchParams.set('limit', '7');
      nomUrl.searchParams.set('q', q);

      const photonUrl = new URL('https://photon.komoot.io/api/');
      photonUrl.searchParams.set('q', q);
      photonUrl.searchParams.set('limit', '8');
      photonUrl.searchParams.set('lang', 'en');
      photonUrl.searchParams.append('osm_tag', 'place:city');
      photonUrl.searchParams.append('osm_tag', 'place:town');
      photonUrl.searchParams.append('osm_tag', 'place:village');

      const [nomResult, photonResult] = await Promise.allSettled([
        fetch(nomUrl.toString(), { headers, signal: AbortSignal.timeout(4500) }).then((r) => (r.ok ? r.json() : [])),
        fetch(photonUrl.toString(), { headers, signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? r.json() : null)),
      ]);

      const combined: Array<{ label: string; secondary: string; lat: number; lon: number }> = [];
      const seen = new Set<string>();
      const pushUnique = (item: { label: string; secondary: string; lat: number; lon: number } | null) => {
        if (!item || !item.label || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return;
        const key = item.label.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!key || seen.has(key)) return;
        seen.add(key);
        combined.push(item);
      };

      const photonData = photonResult.status === 'fulfilled' ? (photonResult.value as any) : null;
      if (Array.isArray(photonData?.features)) {
        for (const f of photonData.features) {
          const props = f?.properties || {};
          const coords = f?.geometry?.coordinates;
          if (!Array.isArray(coords) || coords.length < 2) continue;
          const town = props.city || props.name || props.town || props.village || '';
          const state = props.state || '';
          const label = [town, state].filter(Boolean).join(', ');
          if (!label) continue;
          const secondary = [props.county, props.countrycode].filter(Boolean).join(' • ');
          pushUnique({ label, secondary, lat: Number(coords[1]), lon: Number(coords[0]) });
        }
      }

      if (nomResult.status === 'fulfilled' && Array.isArray(nomResult.value)) {
        for (const item of nomResult.value) {
          const addr = item.address || {};
          const town = addr.city || addr.town || addr.village || addr.hamlet || addr.municipality || addr.county || item.name || '';
          const state = addr.state || addr.region || '';
          const country = addr.country_code ? String(addr.country_code).toUpperCase() : '';
          const label = [town, state].filter(Boolean).join(', ') || String(item.display_name || '').split(',').slice(0, 2).join(',').trim();
          const secondary = [addr.county, country].filter(Boolean).join(' • ');
          pushUnique({ label, secondary, lat: Number(item.lat), lon: Number(item.lon) });
        }
      }

      const finalResults = combined.slice(0, 8);
      publicGeoCache.set(cacheKey, { ts: Date.now(), results: finalResults });
      res.json(finalResults);
    } catch {
      res.json([]);
    }
  });

  function buildPublicProfileResponse(settingsRow: any, authHeader: string | undefined) {
    const settings = mapSettings(settingsRow);
    // Only match routes departing within the next 3 weeks (21 days) so routes aren't too far out for a for-sale bunny
    const activeRoutes = loadActivePublicRoutes(db, { maxDaysAhead: 21 });
    const pinsByRabbit = loadAllRabbitPinsMap(db);
    const availableRabbits = db.prepare(`
      SELECT r.*, s.name as sire_name, d.name as dam_name,
        (SELECT COUNT(*) FROM show_records sr WHERE sr.rabbit_id = r.id AND sr.won_leg = 1) as legs_count
      FROM rabbits r
      LEFT JOIN rabbits s ON s.id = r.sire_id
      LEFT JOIN rabbits d ON d.id = r.dam_id
      WHERE r.user_id = ? AND (r.is_public_for_sale = 1 OR r.status = 'for_sale')
        AND r.status NOT IN ('sold', 'butchered', 'deceased', 'archived')
      ORDER BY r.updated_at DESC
    `).all(settings.userId).map((row: any) => {
      const rabbit = mapRabbit(row);
      const effectiveRouteMeetMiles =
        rabbit.routeMeetMiles !== null && rabbit.routeMeetMiles !== undefined
          ? rabbit.routeMeetMiles
          : (settings.maxRouteMeetMiles ?? 50);
      const rabbitPins = pinsByRabbit.get(rabbit.id);
      const availableRoutes = matchAvailableRoutesForListing(
        {
          userId: settings.userId,
          location: settings.location || '',
          lat: settings.locationLat ?? null,
          lon: settings.locationLon ?? null,
          maxMeetMiles: effectiveRouteMeetMiles,
        },
        rabbitPins,
        activeRoutes
      );
      return {
        ...rabbit,
        effectiveRouteMeetMiles,
        availableRoutesCount: availableRoutes.length,
        availableRoutes,
        pinnedRoutes: rabbitPins ? Array.from(rabbitPins.values()) : [],
      };
    });

    const posts = db.prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM post_likes pl WHERE pl.post_id = p.id) as likes_count,
        (SELECT COUNT(*) FROM post_comments pc WHERE pc.post_id = p.id) as comments_count
      FROM community_posts p
      WHERE p.user_id = ?
      ORDER BY p.created_at DESC
      LIMIT 12
    `).all(settings.userId).map((p: any) => ({
      id: p.id,
      postType: p.post_type,
      title: p.title,
      body: p.body,
      photoUrl: p.photo_url,
      breedTag: p.breed_tag,
      likesCount: Number(p.likes_count || 0),
      commentsCount: Number(p.comments_count || 0),
      createdAt: p.created_at,
    }));

    const followersCount = Number(
      (db.prepare('SELECT COUNT(*) as c FROM rabbitry_connections WHERE following_user_id = ?').get(settings.userId) as any)?.c || 0
    );
    const followingCount = Number(
      (db.prepare('SELECT COUNT(*) as c FROM rabbitry_connections WHERE follower_user_id = ?').get(settings.userId) as any)?.c || 0
    );
    const breeds = db
      .prepare("SELECT DISTINCT breed FROM rabbits WHERE user_id = ? AND origin != 'external' AND breed != '' LIMIT 8")
      .all(settings.userId)
      .map((b: any) => b.breed);

    let isFollowing = false;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const payload = verifySessionToken(authHeader.slice(7), db);
        const rel = db
          .prepare('SELECT 1 FROM rabbitry_connections WHERE follower_user_id = ? AND following_user_id = ?')
          .get(payload.sub, settings.userId);
        isFollowing = Boolean(rel);
      } catch {
        isFollowing = false;
      }
    }

    return {
      rabbitry: {
        userId: settings.userId,
        name: settings.name,
        slug: settings.slug,
        rabbitreeNumber: settings.rabbitreeNumber,
        speciesMode: settings.speciesMode,
        prefix: settings.prefix,
        arbaNumber: settings.arbaNumber,
        ownerName: settings.ownerName,
        location: settings.location,
        maxRouteMeetMiles: settings.maxRouteMeetMiles ?? 50,
        website: settings.website,
        email: settings.email,
        phone: settings.phone,
        bio: settings.bio,
        avatarUrl: settings.avatarUrl,
        coverUrl: settings.coverUrl,
        weightUnit: settings.weightUnit,
        currency: settings.currency,
        followersCount,
        followingCount,
        isFollowing,
        breeds,
      },
      availableRabbits,
      posts,
    };
  }

  // Public Rabbitry / Caviary Profile & For-Sale Showcase by slug
  router.get('/public/rabbitry/:slug', (req, res) => {
    const settingsRow = db
      .prepare('SELECT * FROM rabbitry_settings WHERE slug = ? AND public_profile_enabled = 1')
      .get(req.params.slug) as any;
    if (!settingsRow) {
      res.status(404).json({ error: 'Rabbitry / Caviary profile not found or private' });
      return;
    }
    res.json(buildPublicProfileResponse(settingsRow, req.headers.authorization));
  });

  // Public Rabbitry / Caviary Profile lookup by RabbitTree Number (e.g. RT-482913 or 482913)
  router.get('/public/rabbitree-number/:rtNumber', (req, res) => {
    const raw = String(req.params.rtNumber || '').trim().toUpperCase();
    const normalized = raw.startsWith('RT-') ? raw : `RT-${raw}`;
    const settingsRow = db
      .prepare('SELECT * FROM rabbitry_settings WHERE (UPPER(rabbitree_number) = ? OR UPPER(rabbitree_number) = ?) AND public_profile_enabled = 1')
      .get(raw, normalized) as any;
    if (!settingsRow) {
      res.status(404).json({ error: 'No public Rabbitry or Caviary found with that RabbitTree Number' });
      return;
    }
    res.json(buildPublicProfileResponse(settingsRow, req.headers.authorization));
  });

  // Public guest inquiry / message to any public rabbitry profile
  router.post('/public/rabbitry/:slug/inquire', (req, res) => {
    const settingsRow = db
      .prepare('SELECT user_id, name FROM rabbitry_settings WHERE slug = ? AND public_profile_enabled = 1')
      .get(req.params.slug) as any;
    if (!settingsRow) {
      res.status(404).json({ error: 'Rabbitry profile not found or private' });
      return;
    }

    const senderName = String(req.body?.senderName || '').trim();
    const senderEmail = String(req.body?.senderEmail || '').trim();
    const senderPhone = String(req.body?.senderPhone || '').trim();
    const bodyText = String(req.body?.body || '').trim();
    const rabbitId = req.body?.rabbitId ? String(req.body.rabbitId).trim() : null;

    if (!senderName || !bodyText) {
      res.status(400).json({ error: 'Your name and message are required' });
      return;
    }

    const id = newId('inq');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO public_inquiries (id, recipient_user_id, sender_name, sender_email, sender_phone, rabbit_id, body, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, settingsRow.user_id, senderName.slice(0, 120), senderEmail.slice(0, 160), senderPhone.slice(0, 40), rabbitId, bodyText.slice(0, 2000), now);

    res.status(201).json({ ok: true, id });
  });

  // RFC 5545 iCalendar (.ics) subscription feed for Apple / Google / Outlook Calendar sync
  router.get('/calendar/:token.ics', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const settings = db
      .prepare('SELECT * FROM rabbitry_settings WHERE calendar_token = ?')
      .get(req.params.token) as any;

    if (!settings) {
      res.status(404).send('Calendar feed not found');
      return;
    }

    const tasks = db.prepare(`
      SELECT * FROM tasks
      WHERE user_id = ? AND status = 'pending'
      ORDER BY due_date ASC
      LIMIT 250
    `).all(settings.user_id) as any[];

    const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//RabbitTree//Rabbitry Schedule//EN',
      `X-WR-CALNAME:${icsEscape(settings.name)} — RabbitTree`,
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
    ];

    for (const t of tasks) {
      const dateCompact = String(t.due_date).replace(/-/g, '').slice(0, 8);
      lines.push(
        'BEGIN:VEVENT',
        `UID:${t.id}@rabbittree`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${dateCompact}`,
        `SUMMARY:${icsEscape(t.title)}`,
        `DESCRIPTION:${icsEscape(t.notes || `Category: ${t.category}`)}`,
        'END:VEVENT'
      );
    }

    lines.push('END:VCALENDAR');
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="${settings.slug}-schedule.ics"`);
    res.send(lines.join('\r\n'));
  });

  return router;
}

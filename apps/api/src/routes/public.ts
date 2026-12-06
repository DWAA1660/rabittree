import { Router } from 'express';
import jwt from 'jsonwebtoken';
import {
  analyzePedigree,
  buildPedigreeTree,
  type AvailableRouteSummary,
  type Rabbit,
  type RouteStop,
} from '@rabbittree/shared';
import type { DB } from '../db.js';
import { config } from '../config.js';
import { newId } from '../auth.js';
import { mapRabbit, mapSettings } from '../mappers.js';

function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3958.7613;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)));
}

function normalizeCityToken(raw: string): string {
  return raw.toLowerCase().split(',')[0].replace(/[^a-z0-9\s]/g, '').trim();
}

interface ActivePublicRoute {
  id: string;
  userId: string;
  title: string;
  routeType: 'delivery_run' | 'show_run' | 'rabbit_train';
  departureDate: string;
  returnDate: string | null;
  origin: string;
  originLat: number | null;
  originLon: number | null;
  destination: string;
  destinationLat: number | null;
  destinationLon: number | null;
  stops: RouteStop[];
  totalSpots: number;
  bookedSpots: number;
  feePerHoleCents: number | null;
  driverRabbitryName: string;
  driverSlug: string;
}

function loadActivePublicRoutes(db: DB): ActivePublicRoute[] {
  const today = new Date().toISOString().slice(0, 10);
  const rows = db.prepare(`
    SELECT r.*,
      s.name as driver_rabbitry_name,
      s.slug as driver_slug
    FROM delivery_routes r
    JOIN rabbitry_settings s ON s.user_id = r.user_id
    WHERE r.is_public = 1
      AND r.status IN ('open', 'planned')
      AND r.booked_spots < r.total_spots
      AND COALESCE(NULLIF(r.return_date, ''), r.departure_date) >= ?
    ORDER BY r.departure_date ASC
    LIMIT 250
  `).all(today) as any[];

  return rows.map((row) => {
    let stops: RouteStop[] = [];
    try {
      stops = JSON.parse(row.stops_json || '[]');
    } catch {
      stops = [];
    }
    return {
      id: row.id,
      userId: row.user_id,
      title: row.title,
      routeType: row.route_type || 'delivery_run',
      departureDate: row.departure_date,
      returnDate: row.return_date || null,
      origin: row.origin || '',
      originLat: row.origin_lat !== null && row.origin_lat !== undefined ? Number(row.origin_lat) : null,
      originLon: row.origin_lon !== null && row.origin_lon !== undefined ? Number(row.origin_lon) : null,
      destination: row.destination || '',
      destinationLat: row.destination_lat !== null && row.destination_lat !== undefined ? Number(row.destination_lat) : null,
      destinationLon: row.destination_lon !== null && row.destination_lon !== undefined ? Number(row.destination_lon) : null,
      stops,
      totalSpots: Number(row.total_spots || 0),
      bookedSpots: Number(row.booked_spots || 0),
      feePerHoleCents:
        row.fee_per_hole_cents !== null && row.fee_per_hole_cents !== undefined
          ? Number(row.fee_per_hole_cents)
          : null,
      driverRabbitryName: row.driver_rabbitry_name || '',
      driverSlug: row.driver_slug || '',
    };
  });
}

function matchAvailableRoutesForSeller(
  sellerUserId: string,
  sellerLocation: string,
  sellerLat: number | null,
  sellerLon: number | null,
  maxMeetMiles: number,
  activeRoutes: ActivePublicRoute[]
): AvailableRouteSummary[] {
  const hasSellerCoords = sellerLat !== null && sellerLon !== null && Number.isFinite(sellerLat) && Number.isFinite(sellerLon);
  const sellerCityToken = normalizeCityToken(sellerLocation || '');
  const matched: AvailableRouteSummary[] = [];

  for (const rt of activeRoutes) {
    const openSpots = Math.max(0, rt.totalSpots - rt.bookedSpots);
    if (openSpots <= 0) continue;

    const isSellerRoute = rt.userId === sellerUserId;
    let bestDist: number | null = null;
    let bestCity = rt.origin;
    let bestSpot = '';

    if (isSellerRoute) {
      bestDist = 0;
      bestCity = rt.origin || rt.stops[0]?.city || '';
      bestSpot = rt.stops[0]?.meetingSpot || '';
    } else {
      const waypoints: Array<{ city: string; spot: string; lat: number | null; lon: number | null }> = [
        { city: rt.origin, spot: '', lat: rt.originLat, lon: rt.originLon },
        ...rt.stops.map((st) => ({
          city: st.city || '',
          spot: st.meetingSpot || '',
          lat: st.lat !== undefined && st.lat !== null ? Number(st.lat) : null,
          lon: st.lon !== undefined && st.lon !== null ? Number(st.lon) : null,
        })),
        { city: rt.destination, spot: '', lat: rt.destinationLat, lon: rt.destinationLon },
      ];

      for (const wp of waypoints) {
        if (hasSellerCoords && wp.lat !== null && wp.lon !== null && Number.isFinite(wp.lat) && Number.isFinite(wp.lon)) {
          const dist = Math.round(haversineMiles(sellerLat!, sellerLon!, wp.lat, wp.lon) * 10) / 10;
          if (bestDist === null || dist < bestDist) {
            bestDist = dist;
            bestCity = wp.city;
            bestSpot = wp.spot;
          }
        } else if (sellerCityToken && wp.city && normalizeCityToken(wp.city) === sellerCityToken) {
          if (bestDist === null || 0 < bestDist) {
            bestDist = 0;
            bestCity = wp.city;
            bestSpot = wp.spot;
          }
        }
      }
    }

    if (bestDist !== null && bestDist <= maxMeetMiles) {
      matched.push({
        id: rt.id,
        title: rt.title,
        routeType: rt.routeType,
        departureDate: rt.departureDate,
        returnDate: rt.returnDate,
        origin: rt.origin,
        destination: rt.destination,
        driverUserId: rt.userId,
        driverRabbitryName: rt.driverRabbitryName,
        driverSlug: rt.driverSlug,
        openSpots,
        totalSpots: rt.totalSpots,
        feePerHoleCents: rt.feePerHoleCents,
        nearestStopCity: bestCity,
        nearestStopSpot: bestSpot,
        distanceMiles: bestDist,
        isSellerRoute,
        stops: rt.stops.map((st) => ({
          city: st.city,
          meetingSpot: st.meetingSpot,
          eta: st.eta,
        })),
      });
    }
  }

  matched.sort(
    (a, b) =>
      Number(b.isSellerRoute) - Number(a.isSellerRoute) ||
      (a.distanceMiles ?? 99999) - (b.distanceMiles ?? 99999) ||
      a.departureDate.localeCompare(b.departureDate)
  );
  return matched;
}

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
          const payload = jwt.verify(authHeader.slice(7), config.jwtSecret) as { sub: string };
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
    const breed = String(req.query.breed || '').trim();
    const species = String(req.query.species || 'all');
    const sex = String(req.query.sex || 'all');
    const q = String(req.query.q || '').trim().toLowerCase();
    const maxPriceCents = req.query.maxPriceCents ? Number(req.query.maxPriceCents) : null;
    const hasRoutes = req.query.hasRoutes === 'true';
    const sort = String(req.query.sort || 'newest');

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
      JOIN rabbitry_settings rs ON rs.user_id = r.user_id
      LEFT JOIN rabbits s ON s.id = r.sire_id
      LEFT JOIN rabbits d ON d.id = r.dam_id
      WHERE rs.public_profile_enabled = 1
        AND r.origin != 'external'
        AND (r.is_public_for_sale = 1 OR r.status = 'for_sale')
        AND r.status NOT IN ('sold', 'butchered', 'deceased', 'archived')
      ORDER BY r.updated_at DESC
      LIMIT 200
    `).all() as any[];

    const activeRoutes = loadActivePublicRoutes(db);

    const breedCountsMap = new Map<string, number>();
    for (const row of rows) {
      if (row.breed) {
        breedCountsMap.set(row.breed, (breedCountsMap.get(row.breed) || 0) + 1);
      }
    }

    let listings = rows.map((row) => {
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

      const availableRoutes = matchAvailableRoutesForSeller(
        row.user_id,
        row.rabbitry_location || '',
        sellerLat,
        sellerLon,
        effectiveRouteMeetMiles,
        activeRoutes
      );

      return {
        ...rabbit,
        rabbitryName: row.rabbitry_name,
        rabbitrySlug: row.rabbitry_slug,
        rabbitreeNumber: row.rabbitree_number || '',
        rabbitryOwner: row.rabbitry_owner,
        rabbitryLocation: row.rabbitry_location || '',
        sellerLocationLat: sellerLat,
        sellerLocationLon: sellerLon,
        effectiveRouteMeetMiles,
        availableRoutesCount: availableRoutes.length,
        availableRoutes,
        rabbitryEmail: row.rabbitry_email || '',
        rabbitryPhone: row.rabbitry_phone || '',
        weightUnit: row.weight_unit || 'lbs_oz',
        currency: row.currency || 'USD',
      };
    });

    if (breed && breed !== 'all') {
      listings = listings.filter((l) => l.breed.toLowerCase() === breed.toLowerCase());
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
      listings = listings.filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          l.prefix.toLowerCase().includes(q) ||
          l.breed.toLowerCase().includes(q) ||
          l.variety.toLowerCase().includes(q) ||
          l.rabbitryName.toLowerCase().includes(q) ||
          (l.rabbitreeNumber || '').toLowerCase().includes(q) ||
          l.rabbitryLocation.toLowerCase().includes(q) ||
          l.notes.toLowerCase().includes(q)
      );
    }

    if (sort === 'price_asc') {
      listings.sort((a, b) => (a.priceCents ?? Number.MAX_SAFE_INTEGER) - (b.priceCents ?? Number.MAX_SAFE_INTEGER));
    } else if (sort === 'price_desc') {
      listings.sort((a, b) => (b.priceCents ?? 0) - (a.priceCents ?? 0));
    } else if (sort === 'routes_desc') {
      listings.sort((a, b) => b.availableRoutesCount - a.availableRoutesCount);
    }

    const breeds = Array.from(breedCountsMap.entries())
      .map(([name, count]) => ({ breed: name, count }))
      .sort((a, b) => b.count - a.count || a.breed.localeCompare(b.breed));

    res.json({ listings, breeds });
  });

  function buildPublicProfileResponse(settingsRow: any, authHeader: string | undefined) {
    const settings = mapSettings(settingsRow);
    const activeRoutes = loadActivePublicRoutes(db);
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
      const availableRoutes = matchAvailableRoutesForSeller(
        settings.userId,
        settings.location || '',
        settings.locationLat ?? null,
        settings.locationLon ?? null,
        effectiveRouteMeetMiles,
        activeRoutes
      );
      return {
        ...rabbit,
        effectiveRouteMeetMiles,
        availableRoutesCount: availableRoutes.length,
        availableRoutes,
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
        const payload = jwt.verify(authHeader.slice(7), config.jwtSecret) as { sub: string };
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

    if (!senderName || !bodyText) {
      res.status(400).json({ error: 'Your name and message are required' });
      return;
    }

    const id = newId('inq');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO public_inquiries (id, recipient_user_id, sender_name, sender_email, sender_phone, body, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, settingsRow.user_id, senderName.slice(0, 120), senderEmail.slice(0, 160), senderPhone.slice(0, 40), bodyText.slice(0, 2000), now);

    res.status(201).json({ ok: true, id });
  });

  // RFC 5545 iCalendar (.ics) subscription feed for Apple / Google / Outlook Calendar sync
  router.get('/calendar/:token.ics', (req, res) => {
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

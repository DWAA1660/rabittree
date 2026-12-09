import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { showCreateSchema, type PublicShowDetail, type ShowEntryItem, type UpcomingShow, type UpcomingShowType } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { config } from '../config.js';
import { newId, requireAuth, type AuthRequest } from '../auth.js';
import { mapShow } from '../mappers.js';

const showPhotoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(config.uploadsDir, { recursive: true });
      cb(null, config.uploadsDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '.jpg') || '.jpg';
      cb(null, `show-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const VALID_SHOW_TYPES = new Set<UpcomingShowType>([
  'arba_all_breed',
  'double_show',
  'specialty',
  'convention',
  'county_fair',
  'youth_4h',
]);

function normalizeShowTypes(rawTypes: any, fallbackType?: any): UpcomingShowType[] {
  const list: UpcomingShowType[] = [];
  if (Array.isArray(rawTypes)) {
    for (const t of rawTypes) {
      if (VALID_SHOW_TYPES.has(t)) list.push(t);
    }
  }
  if (list.length === 0) {
    const fb = VALID_SHOW_TYPES.has(fallbackType) ? (fallbackType as UpcomingShowType) : 'arba_all_breed';
    list.push(fb);
  }
  return Array.from(new Set(list));
}

function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3958.8; // Earth radius in miles
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function createPublicShowsRouter(db: DB): Router {
  const router = Router();
  router.get('/public/shows/:id', (req, res) => {
    res.set('Cache-Control', 'no-store');
    // Allowlist only the details the host explicitly published. Never hydrate RSVP or entry rows here.
    const show = db.prepare(`
      SELECT id, title, club_name AS clubName, city, venue_name AS venueName, address,
        start_date AS startDate, start_time AS startTime, NULLIF(end_date, '') AS endDate,
        end_time AS endTime, NULLIF(entry_deadline, '') AS entryDeadline, cancelled
      FROM upcoming_shows
      WHERE id = ? AND publicly_listed = 1
    `).get(req.params.id) as (Omit<PublicShowDetail, 'cancelled'> & { cancelled: number }) | undefined;
    if (!show) {
      res.status(404).json({ error: 'Public show not found' });
      return;
    }
    res.json({ ...show, cancelled: Boolean(show.cancelled) } satisfies PublicShowDetail);
  });
  return router;
}

export function createShowsRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  // ==========================
  // UPCOMING COMMUNITY SHOWS & NEARBY SHOW FINDER
  // ==========================
  const hydrateUpcomingShows = (
    rows: any[],
    uid: string,
    originLat: number | null,
    originLon: number | null,
    originLabel = ''
  ): UpcomingShow[] => {
    const rsvpStmt = db.prepare(`
      SELECT sr.*, s.name as rabbitry_name, s.slug as rabbitry_slug
      FROM show_rsvps sr
      LEFT JOIN rabbitry_settings s ON s.user_id = sr.user_id
      WHERE sr.show_id = ?
      ORDER BY CASE sr.status WHEN 'going' THEN 0 ELSE 1 END, sr.created_at ASC
    `);
    const myEntriesCountStmt = db.prepare(
      'SELECT COUNT(*) as c FROM show_entries WHERE show_id = ? AND user_id = ?'
    );

    return rows.map((row) => {
      let sanctionedBreeds: string[] = [];
      try {
        sanctionedBreeds = JSON.parse(row.sanctioned_breeds_json || '[]');
      } catch {
        sanctionedBreeds = [];
      }

      let parsedShowTypes: UpcomingShowType[] = [];
      try {
        parsedShowTypes = normalizeShowTypes(JSON.parse(row.show_types_json || '[]'), row.show_type);
      } catch {
        parsedShowTypes = normalizeShowTypes([], row.show_type);
      }

      const rsvps = rsvpStmt.all(row.id) as any[];
      let attendeesCount = 0;
      let interestedCount = 0;
      let myRsvp: 'going' | 'interested' | null = null;
      const attendees = rsvps.map((r) => {
        if (r.status === 'going') attendeesCount += 1;
        else if (r.status === 'interested') interestedCount += 1;
        if (r.user_id === uid) myRsvp = r.status;
        return {
          userId: r.user_id,
          rabbitryName: r.rabbitry_name || 'RabbitTree Member',
          slug: r.rabbitry_slug || '',
          status: r.status as 'going' | 'interested',
          bringingCount: Number(r.bringing_count || 0),
        };
      });

      const myEntriesCount = Number((myEntriesCountStmt.get(row.id, uid) as any)?.c || 0);

      const showLat = row.lat !== null && row.lat !== undefined ? Number(row.lat) : null;
      const showLon = row.lon !== null && row.lon !== undefined ? Number(row.lon) : null;
      const distanceMiles =
        originLat !== null && originLon !== null && showLat !== null && showLon !== null
          ? Math.round(haversineMiles(originLat, originLon, showLat, showLon) * 10) / 10
          : null;

      return {
        id: row.id,
        userId: row.user_id,
        hostRabbitryName: row.host_rabbitry_name || 'RabbitTree Member',
        hostSlug: row.host_slug || '',
        hostOwnerName: row.host_owner_name || '',
        title: row.title,
        publiclyListed: Boolean(row.publicly_listed),
        cancelled: Boolean(row.cancelled),
        clubName: row.club_name || '',
        showType: parsedShowTypes[0] || 'arba_all_breed',
        showTypes: parsedShowTypes,
        startDate: row.start_date,
        startTime: row.start_time || '',
        endDate: row.end_date || null,
        endTime: row.end_time || '',
        photoUrl: row.photo_url || null,
        city: row.city,
        venueName: row.venue_name || '',
        address: row.address || '',
        lat: showLat,
        lon: showLon,
        sanctionedBreeds,
        entryDeadline: row.entry_deadline || null,
        entryFeeText: row.entry_fee_text || '',
        secretaryName: row.secretary_name || '',
        secretaryEmail: row.secretary_email || '',
        catalogUrl: row.catalog_url || '',
        notes: row.notes || '',
        attendeesCount,
        interestedCount,
        myRsvp,
        myEntriesCount,
        distanceMiles,
        distanceOriginLabel: distanceMiles !== null ? originLabel : undefined,
        attendees,
        createdAt: row.created_at,
      };
    });
  };

  router.get('/shows/upcoming', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const q = String(req.query.q || '').trim().toLowerCase();
    const breed = String(req.query.breed || '').trim().toLowerCase();
    const includePast = req.query.includePast === 'true';
    const onlyMine = req.query.onlyMine === 'true';
    const sort = String(req.query.sort || 'date');
    const lat = req.query.lat !== undefined && req.query.lat !== '' ? Number(req.query.lat) : null;
    const lon = req.query.lon !== undefined && req.query.lon !== '' ? Number(req.query.lon) : null;
    const radiusMiles = req.query.radiusMiles ? Number(req.query.radiusMiles) : null;

    let originLat = lat !== null && Number.isFinite(lat) ? lat : null;
    let originLon = lon !== null && Number.isFinite(lon) ? lon : null;
    let originLabel = 'search location';

    // Automatically compute distance from the logged-in user's own rabbitry location when no search location is set
    if (originLat === null || originLon === null) {
      const me = db
        .prepare('SELECT location, location_lat, location_lon FROM rabbitry_settings WHERE user_id = ?')
        .get(uid) as any;
      if (me?.location_lat != null && me?.location_lon != null) {
        originLat = Number(me.location_lat);
        originLon = Number(me.location_lon);
        originLabel = me.location ? `your town (${me.location})` : 'your location';
      }
    }

    // Use a 1-day UTC buffer so today's shows never disappear early in US timezones,
    // and treat empty-string end_date the same as NULL via NULLIF.
    const cutoffDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const rows = db.prepare(`
      SELECT u.*, s.name as host_rabbitry_name, s.slug as host_slug, s.owner_name as host_owner_name
      FROM upcoming_shows u
      LEFT JOIN rabbitry_settings s ON s.user_id = u.user_id
      ${includePast ? '' : "WHERE COALESCE(NULLIF(u.end_date, ''), u.start_date) >= ?"}
      ORDER BY u.start_date ASC
      LIMIT 200
    `).all(...(includePast ? [] : [cutoffDate]));

    let shows = hydrateUpcomingShows(rows, uid, originLat, originLon, originLabel);

    if (onlyMine) {
      shows = shows.filter((sh) => sh.userId === uid || sh.myRsvp !== null);
    }

    if (q) {
      shows = shows.filter(
        (sh) =>
          sh.title.toLowerCase().includes(q) ||
          sh.clubName.toLowerCase().includes(q) ||
          sh.city.toLowerCase().includes(q) ||
          sh.venueName.toLowerCase().includes(q) ||
          sh.address.toLowerCase().includes(q) ||
          sh.notes.toLowerCase().includes(q) ||
          sh.sanctionedBreeds.some((b) => b.toLowerCase().includes(q))
      );
    }

    if (breed && breed !== 'all') {
      shows = shows.filter(
        (sh) =>
          sh.sanctionedBreeds.length === 0 ||
          sh.sanctionedBreeds.some((b) => b.trim().toLowerCase() === breed)
      );
    }

    if (originLat !== null && originLon !== null && radiusMiles && radiusMiles > 0) {
      shows = shows.filter((sh) => sh.distanceMiles !== null && sh.distanceMiles <= radiusMiles);
    }

    if (sort === 'distance' && originLat !== null && originLon !== null) {
      shows.sort((a, b) => {
        const da = a.distanceMiles ?? Number.MAX_SAFE_INTEGER;
        const dbDist = b.distanceMiles ?? Number.MAX_SAFE_INTEGER;
        return da - dbDist || a.startDate.localeCompare(b.startDate);
      });
    }

    res.json(shows);
  });

  router.post('/shows/upcoming', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const b = req.body || {};
    const title = String(b.title || '').trim();
    const startDate = String(b.startDate || '').trim();
    const endDate = b.endDate ? String(b.endDate).trim() : null;
    const city = String(b.city || '').trim();

    if (!title || !startDate || !city) {
      res.status(400).json({ error: 'Show title, start date, and town/city are required' });
      return;
    }
    if (endDate && endDate < startDate) {
      res.status(400).json({ error: 'Show end date must be on or after the start date' });
      return;
    }

    const id = newId('ush');
    const now = new Date().toISOString();
    const sanctionedBreeds = Array.isArray(b.sanctionedBreeds)
      ? b.sanctionedBreeds.map((s: any) => String(s).trim()).filter(Boolean)
      : [];

    const lat = b.lat !== undefined && b.lat !== null && b.lat !== '' ? Number(b.lat) : null;
    const lon = b.lon !== undefined && b.lon !== null && b.lon !== '' ? Number(b.lon) : null;
    const validLat = lat !== null && Number.isFinite(lat) ? lat : null;
    const validLon = lon !== null && Number.isFinite(lon) ? lon : null;

    // Duplicate prevention: detect if a show on the same start date is already posted in the same town / within 30 miles
    if (!b.forceCreate) {
      const sameDayRows = db.prepare(`
        SELECT u.*, s.name as host_rabbitry_name, s.slug as host_slug, s.owner_name as host_owner_name
        FROM upcoming_shows u
        LEFT JOIN rabbitry_settings s ON s.user_id = u.user_id
        WHERE u.start_date = ?
      `).all(startDate) as any[];

      const normCity = city.toLowerCase().replace(/[^a-z0-9]/g, '');
      const normTitle = title.toLowerCase().replace(/[^a-z0-9]/g, '');
      const dup = sameDayRows.find((r) => {
        const rCity = String(r.city || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const rTitle = String(r.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        if (rCity && normCity && rCity === normCity) return true;
        if (rTitle && normTitle && (rTitle === normTitle || rTitle.includes(normTitle) || normTitle.includes(rTitle))) return true;
        if (validLat !== null && validLon !== null && r.lat != null && r.lon != null) {
          return haversineMiles(validLat, validLon, Number(r.lat), Number(r.lon)) <= 30;
        }
        return false;
      });
      if (dup) {
        res.status(409).json({
          error: 'A show on this date near this town is already posted. Click RSVP on the existing show instead of posting a duplicate.',
          duplicateShow: hydrateUpcomingShows([dup], uid, validLat, validLon)[0],
        });
        return;
      }
    }

    const showTypes = normalizeShowTypes(b.showTypes, b.showType);
    const startTime = String(b.startTime || '').trim().slice(0, 20);
    const endTime = String(b.endTime || '').trim().slice(0, 20);

    db.prepare(`
      INSERT INTO upcoming_shows (
        id, user_id, title, club_name, show_type, show_types_json, start_date, start_time, end_date, end_time,
        city, venue_name, address, lat, lon, sanctioned_breeds_json,
        entry_deadline, entry_fee_text, secretary_name, secretary_email,
        catalog_url, notes, created_at, publicly_listed
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      uid,
      title.slice(0, 140),
      String(b.clubName || '').trim().slice(0, 120),
      showTypes[0],
      JSON.stringify(showTypes),
      startDate,
      startTime,
      endDate,
      endTime,
      city.slice(0, 120),
      String(b.venueName || '').trim().slice(0, 160),
      String(b.address || '').trim().slice(0, 240),
      validLat,
      validLon,
      JSON.stringify(sanctionedBreeds),
      b.entryDeadline ? String(b.entryDeadline).trim() : null,
      String(b.entryFeeText || '').trim().slice(0, 80),
      String(b.secretaryName || '').trim().slice(0, 100),
      String(b.secretaryEmail || '').trim().slice(0, 140),
      String(b.catalogUrl || '').trim().slice(0, 300),
      String(b.notes || '').trim().slice(0, 2000),
      now,
      b.publiclyListed === true ? 1 : 0
    );

    // Mark poster as Going by default so it appears in their schedule
    if (b.iAmGoing !== false) {
      db.prepare(`
        INSERT OR REPLACE INTO show_rsvps (show_id, user_id, status, bringing_count, created_at)
        VALUES (?, ?, 'going', ?, ?)
      `).run(id, uid, Number(b.bringingCount || 0), now);
    }

    const row = db.prepare(`
      SELECT u.*, s.name as host_rabbitry_name, s.slug as host_slug, s.owner_name as host_owner_name
      FROM upcoming_shows u LEFT JOIN rabbitry_settings s ON s.user_id = u.user_id
      WHERE u.id = ?
    `).get(id);
    res.status(201).json(hydrateUpcomingShows([row], uid, null, null)[0]);
  });

  router.put('/shows/upcoming/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM upcoming_shows WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Upcoming show not found' });
      return;
    }

    const b = req.body || {};
    const nextStart = b.startDate ?? existing.start_date;
    const nextEnd = b.endDate !== undefined ? (b.endDate || null) : existing.end_date;
    if (nextEnd && String(nextEnd) < String(nextStart)) {
      res.status(400).json({ error: 'Show end date must be on or after the start date' });
      return;
    }

    const sanctionedJson = Array.isArray(b.sanctionedBreeds)
      ? JSON.stringify(b.sanctionedBreeds.map((s: any) => String(s).trim()).filter(Boolean))
      : existing.sanctioned_breeds_json;

    const lat = b.lat !== undefined ? (b.lat !== null && b.lat !== '' ? Number(b.lat) : null) : existing.lat;
    const lon = b.lon !== undefined ? (b.lon !== null && b.lon !== '' ? Number(b.lon) : null) : existing.lon;

    const showTypes = b.showTypes !== undefined || b.showType !== undefined
      ? normalizeShowTypes(b.showTypes, b.showType ?? existing.show_type)
      : normalizeShowTypes(JSON.parse(existing.show_types_json || '[]'), existing.show_type);

    db.prepare(`
      UPDATE upcoming_shows SET
        title = ?, club_name = ?, show_type = ?, show_types_json = ?, start_date = ?, start_time = ?, end_date = ?, end_time = ?,
        city = ?, venue_name = ?, address = ?, lat = ?, lon = ?,
        sanctioned_breeds_json = ?, entry_deadline = ?, entry_fee_text = ?,
        secretary_name = ?, secretary_email = ?, catalog_url = ?, notes = ?, publicly_listed = ?, cancelled = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.title ?? existing.title,
      b.clubName ?? existing.club_name,
      showTypes[0],
      JSON.stringify(showTypes),
      nextStart,
      b.startTime !== undefined ? String(b.startTime || '').trim().slice(0, 20) : (existing.start_time || ''),
      nextEnd,
      b.endTime !== undefined ? String(b.endTime || '').trim().slice(0, 20) : (existing.end_time || ''),
      b.city ?? existing.city,
      b.venueName ?? existing.venue_name,
      b.address ?? existing.address,
      lat,
      lon,
      sanctionedJson,
      b.entryDeadline !== undefined ? (b.entryDeadline || null) : existing.entry_deadline,
      b.entryFeeText ?? existing.entry_fee_text,
      b.secretaryName ?? existing.secretary_name,
      b.secretaryEmail ?? existing.secretary_email,
      b.catalogUrl ?? existing.catalog_url,
      b.notes ?? existing.notes,
      typeof b.publiclyListed === 'boolean' ? Number(b.publiclyListed) : existing.publicly_listed,
      typeof b.cancelled === 'boolean' ? Number(b.cancelled) : existing.cancelled,
      existing.id,
      uid
    );

    const row = db.prepare(`
      SELECT u.*, s.name as host_rabbitry_name, s.slug as host_slug, s.owner_name as host_owner_name
      FROM upcoming_shows u LEFT JOIN rabbitry_settings s ON s.user_id = u.user_id
      WHERE u.id = ?
    `).get(existing.id);
    res.json(hydrateUpcomingShows([row], uid, null, null)[0]);
  });

  // Upload show flyer / banner photo
  router.post('/shows/upcoming/:id/photo', showPhotoUpload.any(), (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT id FROM upcoming_shows WHERE id = ? AND user_id = ?').get(req.params.id, uid);
    if (!existing) {
      res.status(404).json({ error: 'Upcoming show not found' });
      return;
    }
    const files = (req.files as Express.Multer.File[] | undefined) || [];
    const file = files[0] || (req as any).file;
    if (!file) {
      res.status(400).json({ error: 'Show photo file is required' });
      return;
    }
    const photoUrl = `/uploads/${file.filename}`;
    db.prepare('UPDATE upcoming_shows SET photo_url = ? WHERE id = ? AND user_id = ?').run(photoUrl, req.params.id, uid);
    res.json({ photoUrl });
  });

  // ==========================
  // PRIVATE PER-USER SHOW ENTRY LISTS (printable per-show rabbit/cavy lists)
  // ==========================
  router.get('/shows/entries', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const showId = req.query.showId ? String(req.query.showId) : null;
    const rows = db.prepare(`
      SELECT e.*, r.prefix, r.name as rabbit_name, r.species, r.tattoo, r.breed, r.variety, r.sex, r.weight_grams
      FROM show_entries e
      JOIN rabbits r ON r.id = e.rabbit_id AND r.user_id = ?
      WHERE e.user_id = ? ${showId ? 'AND e.show_id = ?' : ''}
      ORDER BY e.created_at ASC
    `).all(...(showId ? [uid, uid, showId] : [uid, uid])) as any[];

    const items: ShowEntryItem[] = rows.map((row) => ({
      id: row.id,
      showId: row.show_id,
      userId: row.user_id,
      rabbitId: row.rabbit_id,
      rabbitName: row.rabbit_name,
      prefix: row.prefix || '',
      species: row.species === 'cavy' ? 'cavy' : 'rabbit',
      tattoo: row.tattoo || '',
      breed: row.breed || '',
      variety: row.variety || '',
      sex: row.sex || 'unknown',
      weightGrams: row.weight_grams !== null && row.weight_grams !== undefined ? Number(row.weight_grams) : null,
      entryClass: row.entry_class || '',
      notes: row.notes || '',
      createdAt: row.created_at,
    }));
    res.json(items);
  });

  router.post('/shows/upcoming/:id/entries', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const show = db.prepare('SELECT id FROM upcoming_shows WHERE id = ?').get(req.params.id);
    if (!show) {
      res.status(404).json({ error: 'Upcoming show not found' });
      return;
    }
    const b = req.body || {};
    const rabbitIds: string[] = Array.isArray(b.rabbitIds)
      ? b.rabbitIds.map(String).filter(Boolean)
      : b.rabbitId
        ? [String(b.rabbitId)]
        : [];
    if (rabbitIds.length === 0) {
      res.status(400).json({ error: 'At least one rabbitId is required' });
      return;
    }

    const now = new Date().toISOString();
    const checkRab = db.prepare('SELECT id FROM rabbits WHERE id = ? AND user_id = ?');
    const insert = db.prepare(`
      INSERT OR IGNORE INTO show_entries (id, show_id, user_id, rabbit_id, entry_class, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const rid of rabbitIds) {
      if (!checkRab.get(rid, uid)) continue;
      insert.run(
        newId('sen'),
        req.params.id,
        uid,
        rid,
        String(b.entryClass || '').trim().slice(0, 60),
        String(b.notes || '').trim().slice(0, 300),
        now
      );
    }

    // Also sync RSVP bringing_count if user already RSVP'd Going
    const countRow = db
      .prepare('SELECT COUNT(*) as c FROM show_entries WHERE show_id = ? AND user_id = ?')
      .get(req.params.id, uid) as any;
    db.prepare('UPDATE show_rsvps SET bringing_count = ? WHERE show_id = ? AND user_id = ?').run(
      Number(countRow?.c || 0),
      req.params.id,
      uid
    );

    res.status(201).json({ ok: true, count: Number(countRow?.c || 0) });
  });

  router.put('/shows/entries/:entryId', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM show_entries WHERE id = ? AND user_id = ?').get(req.params.entryId, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Show entry not found' });
      return;
    }
    const b = req.body || {};
    db.prepare('UPDATE show_entries SET entry_class = ?, notes = ? WHERE id = ? AND user_id = ?').run(
      b.entryClass !== undefined ? String(b.entryClass).trim().slice(0, 60) : existing.entry_class,
      b.notes !== undefined ? String(b.notes).trim().slice(0, 300) : existing.notes,
      existing.id,
      uid
    );
    res.json({ ok: true });
  });

  router.delete('/shows/entries/:entryId', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT show_id FROM show_entries WHERE id = ? AND user_id = ?').get(req.params.entryId, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Show entry not found' });
      return;
    }
    db.prepare('DELETE FROM show_entries WHERE id = ? AND user_id = ?').run(req.params.entryId, uid);
    const countRow = db
      .prepare('SELECT COUNT(*) as c FROM show_entries WHERE show_id = ? AND user_id = ?')
      .get(existing.show_id, uid) as any;
    db.prepare('UPDATE show_rsvps SET bringing_count = ? WHERE show_id = ? AND user_id = ?').run(
      Number(countRow?.c || 0),
      existing.show_id,
      uid
    );
    res.json({ ok: true });
  });

  function upcomingShowRemoval(id: string, uid: string) {
    return db.prepare(`
      SELECT u.id, u.title, u.publicly_listed AS publiclyListed, u.cancelled,
        (SELECT COUNT(*) FROM show_rsvps WHERE show_id = u.id) AS rsvpCount,
        (SELECT COUNT(*) FROM show_entries WHERE show_id = u.id) AS entryCount
      FROM upcoming_shows u WHERE u.id = ? AND u.user_id = ?
    `).get(id, uid) as { id: string; title: string; publiclyListed: number; cancelled: number; rsvpCount: number; entryCount: number } | undefined;
  }

  router.get('/shows/upcoming/:id/removal-preview', (req: AuthRequest, res) => {
    res.set('Cache-Control', 'private, no-store');
    const show = upcomingShowRemoval(String(req.params.id), req.userId!);
    if (!show) { res.status(404).json({ error: 'Upcoming show not found' }); return; }
    res.json({
      ...show, publiclyListed: Boolean(show.publiclyListed), cancelled: Boolean(show.cancelled),
      canDelete: !show.publiclyListed && !show.rsvpCount && !show.entryCount && !show.cancelled,
    });
  });

  router.post('/shows/upcoming/:id/cancel', (req: AuthRequest, res) => {
    const result = db.prepare('UPDATE upcoming_shows SET cancelled = 1 WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.userId);
    if (!result.changes) { res.status(404).json({ error: 'Upcoming show not found' }); return; }
    res.json({ cancelled: true });
  });

  router.delete('/shows/upcoming/:id', (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const uid = req.userId!;
    const outcome = db.transaction(() => {
      const show = upcomingShowRemoval(id, uid);
      if (!show) return 404;
      if (show.publiclyListed || show.rsvpCount || show.entryCount || show.cancelled) return 409;
      db.prepare('DELETE FROM upcoming_shows WHERE id = ? AND user_id = ?').run(id, uid);
      return 200;
    })();
    if (outcome === 404) { res.status(404).json({ error: 'Upcoming show not found' }); return; }
    if (outcome === 409) {
      res.status(409).json({ error: 'An advertised, cancelled, or attended show must remain in history. Record a cancellation instead.' });
      return;
    }
    res.json({ ok: true });
  });

  router.get('/shows/upcoming/:id/rsvp', (req: AuthRequest, res) => {
    res.set('Cache-Control', 'private, no-store');
    const show = db.prepare('SELECT id FROM upcoming_shows WHERE id = ? AND publicly_listed = 1').get(req.params.id);
    if (!show) {
      res.status(404).json({ error: 'Public show not found' });
      return;
    }
    const mine = db.prepare('SELECT status, bringing_count AS bringingCount FROM show_rsvps WHERE show_id = ? AND user_id = ?')
      .get(req.params.id, req.userId);
    res.json(mine ?? { status: null, bringingCount: 0 });
  });

  router.post('/shows/upcoming/:id/rsvp', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const show = db.prepare('SELECT * FROM upcoming_shows WHERE id = ?').get(req.params.id) as any;
    const publicDetail = req.query.view === 'public';
    if (!show || (publicDetail && !show.publicly_listed)) {
      res.status(404).json({ error: 'Upcoming show not found' });
      return;
    }

    const status = String(req.body?.status || 'going');
    if (show.cancelled && status !== 'none') {
      res.status(409).json({ error: 'This show has been cancelled; new RSVPs are closed.' });
      return;
    }
    const bringingCount = Math.max(0, Number(req.body?.bringingCount || 0));
    const addCalendarTask = req.body?.addCalendarTask !== false;
    const now = new Date().toISOString();

    if (status === 'none') {
      db.prepare('DELETE FROM show_rsvps WHERE show_id = ? AND user_id = ?').run(show.id, uid);
    } else if (status === 'going' || status === 'interested') {
      db.prepare(`
        INSERT OR REPLACE INTO show_rsvps (show_id, user_id, status, bringing_count, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(show.id, uid, status, bringingCount, now);

      // Automatically add a show day reminder to the breeder's Tasks / iCal feed when RSVP'ing Going
      if (status === 'going' && addCalendarTask) {
        const taskTitle = `Rabbit Show: ${show.title} (${show.city})`;
        const existsTask = db
          .prepare('SELECT id FROM tasks WHERE user_id = ? AND title = ? AND due_date = ?')
          .get(uid, taskTitle, show.start_date);
        if (!existsTask) {
          db.prepare(`
            INSERT INTO tasks (id, user_id, title, category, due_date, status, priority, recurrence, notes, created_at)
            VALUES (?, ?, ?, 'show', ?, 'pending', 'high', 'none', ?, ?)
          `).run(
            newId('tsk'),
            uid,
            taskTitle,
            show.start_date,
            [show.venue_name, show.address, show.entry_deadline ? `Entry deadline: ${show.entry_deadline}` : '']
              .filter(Boolean)
              .join(' • '),
            now
          );
        }
      }
    } else {
      res.status(400).json({ error: 'status must be going, interested, or none' });
      return;
    }

    if (publicDetail) {
      res.set('Cache-Control', 'private, no-store');
      res.json({ status: status === 'none' ? null : status, bringingCount: status === 'none' ? 0 : bringingCount });
      return;
    }

    const row = db.prepare(`
      SELECT u.*, s.name as host_rabbitry_name, s.slug as host_slug, s.owner_name as host_owner_name
      FROM upcoming_shows u LEFT JOIN rabbitry_settings s ON s.user_id = u.user_id
      WHERE u.id = ?
    `).get(show.id);
    res.json(hydrateUpcomingShows([row], uid, null, null)[0]);
  });

  // ==========================
  // PAST SHOW RESULTS & ARBA GRAND CHAMPION LEGS
  // ==========================
  router.get('/shows', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const rows = db.prepare(`
      SELECT s.*, r.name as rabbit_name
      FROM show_records s
      JOIN rabbits r ON r.id = s.rabbit_id
      WHERE s.user_id = ?
      ORDER BY s.show_date DESC
    `).all(uid);

    const records = rows.map(mapShow);

    // Compute ARBA Grand Champion progress per rabbit (3+ legs, >=1 Senior leg, >=2 unique judges)
    const legsByRabbit = new Map<string, { rabbitId: string; rabbitName: string; legs: number; seniorLegs: number; judges: Set<string> }>();
    for (const rec of records) {
      if (!rec.wonLeg) continue;
      const entry = legsByRabbit.get(rec.rabbitId) ?? {
        rabbitId: rec.rabbitId,
        rabbitName: rec.rabbitName || 'Unknown',
        legs: 0,
        seniorLegs: 0,
        judges: new Set<string>(),
      };
      entry.legs += 1;
      if (/senior/i.test(rec.rabbitClass)) entry.seniorLegs += 1;
      if (rec.judge.trim()) entry.judges.add(rec.judge.trim().toLowerCase());
      legsByRabbit.set(rec.rabbitId, entry);
    }

    const gcTracker = Array.from(legsByRabbit.values())
      .map((e) => ({
        rabbitId: e.rabbitId,
        rabbitName: e.rabbitName,
        legs: e.legs,
        seniorLegs: e.seniorLegs,
        uniqueJudges: e.judges.size,
        gcEligible: e.legs >= 3 && e.seniorLegs >= 1 && e.judges.size >= 2,
      }))
      .sort((a, b) => b.legs - a.legs);

    res.json({ records, gcTracker });
  });

  router.post('/shows', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const parsed = showCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid show record', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const rabbit = db.prepare('SELECT id FROM rabbits WHERE id = ? AND user_id = ?').get(d.rabbitId, uid);
    if (!rabbit) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }

    const id = newId('shw');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO show_records (
        id, user_id, rabbit_id, show_name, show_date, location, judge,
        rabbit_class, placement, rabbits_in_class, exhibitors_in_class,
        won_leg, leg_number, remarks, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, uid, d.rabbitId, d.showName, d.showDate, d.location, d.judge,
      d.rabbitClass, d.placement, d.rabbitsInClass, d.exhibitorsInClass,
      d.wonLeg ? 1 : 0, d.legNumber, d.remarks, now
    );

    const row = db.prepare(`
      SELECT s.*, r.name as rabbit_name
      FROM show_records s JOIN rabbits r ON r.id = s.rabbit_id
      WHERE s.id = ?
    `).get(id);
    res.status(201).json(mapShow(row));
  });

  router.put('/shows/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM show_records WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Show record not found' });
      return;
    }
    const b = req.body || {};
    db.prepare(`
      UPDATE show_records SET
        rabbit_id = ?, show_name = ?, show_date = ?, location = ?, judge = ?,
        rabbit_class = ?, placement = ?, rabbits_in_class = ?, exhibitors_in_class = ?,
        won_leg = ?, leg_number = ?, remarks = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.rabbitId ?? existing.rabbit_id,
      b.showName ?? existing.show_name,
      b.showDate ?? existing.show_date,
      b.location ?? existing.location,
      b.judge ?? existing.judge,
      b.rabbitClass ?? existing.rabbit_class,
      b.placement ?? existing.placement,
      b.rabbitsInClass !== undefined ? Number(b.rabbitsInClass) : existing.rabbits_in_class,
      b.exhibitorsInClass !== undefined ? Number(b.exhibitorsInClass) : existing.exhibitors_in_class,
      b.wonLeg === undefined ? existing.won_leg : b.wonLeg ? 1 : 0,
      b.legNumber ?? existing.leg_number,
      b.remarks ?? existing.remarks,
      existing.id,
      uid
    );
    const updated = db.prepare(`
      SELECT s.*, r.name as rabbit_name
      FROM show_records s JOIN rabbits r ON r.id = s.rabbit_id
      WHERE s.id = ?
    `).get(existing.id);
    res.json(mapShow(updated));
  });

  router.delete('/shows/:id', (req: AuthRequest, res) => {
    const info = db.prepare('DELETE FROM show_records WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Show record not found' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}

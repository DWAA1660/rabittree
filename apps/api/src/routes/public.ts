import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { analyzePedigree, buildPedigreeTree, type Rabbit } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { config } from '../config.js';
import { newId } from '../auth.js';
import { mapRabbit, mapSettings } from '../mappers.js';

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

  // Public RabbitTree Marketplace — all rabbits marked for sale across public rabbitries
  router.get('/public/marketplace', (req, res) => {
    const breed = String(req.query.breed || '').trim();
    const sex = String(req.query.sex || 'all');
    const q = String(req.query.q || '').trim().toLowerCase();
    const maxPriceCents = req.query.maxPriceCents ? Number(req.query.maxPriceCents) : null;
    const sort = String(req.query.sort || 'newest');

    const rows = db.prepare(`
      SELECT r.*,
        s.name as sire_name, d.name as dam_name,
        rs.name as rabbitry_name, rs.slug as rabbitry_slug, rs.owner_name as rabbitry_owner,
        rs.location as rabbitry_location, rs.email as rabbitry_email, rs.phone as rabbitry_phone,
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

    const breedCountsMap = new Map<string, number>();
    for (const row of rows) {
      if (row.breed) {
        breedCountsMap.set(row.breed, (breedCountsMap.get(row.breed) || 0) + 1);
      }
    }

    let listings = rows.map((row) => ({
      ...mapRabbit(row),
      rabbitryName: row.rabbitry_name,
      rabbitrySlug: row.rabbitry_slug,
      rabbitryOwner: row.rabbitry_owner,
      rabbitryLocation: row.rabbitry_location || '',
      rabbitryEmail: row.rabbitry_email || '',
      rabbitryPhone: row.rabbitry_phone || '',
      weightUnit: row.weight_unit || 'lbs_oz',
      currency: row.currency || 'USD',
    }));

    if (breed && breed !== 'all') {
      listings = listings.filter((l) => l.breed.toLowerCase() === breed.toLowerCase());
    }
    if (sex !== 'all') {
      listings = listings.filter((l) => l.sex === sex);
    }
    if (maxPriceCents && maxPriceCents > 0) {
      listings = listings.filter((l) => l.priceCents !== null && l.priceCents <= maxPriceCents);
    }
    if (q) {
      listings = listings.filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          l.prefix.toLowerCase().includes(q) ||
          l.breed.toLowerCase().includes(q) ||
          l.variety.toLowerCase().includes(q) ||
          l.rabbitryName.toLowerCase().includes(q) ||
          l.rabbitryLocation.toLowerCase().includes(q) ||
          l.notes.toLowerCase().includes(q)
      );
    }

    if (sort === 'price_asc') {
      listings.sort((a, b) => (a.priceCents ?? Number.MAX_SAFE_INTEGER) - (b.priceCents ?? Number.MAX_SAFE_INTEGER));
    } else if (sort === 'price_desc') {
      listings.sort((a, b) => (b.priceCents ?? 0) - (a.priceCents ?? 0));
    }

    const breeds = Array.from(breedCountsMap.entries())
      .map(([name, count]) => ({ breed: name, count }))
      .sort((a, b) => b.count - a.count || a.breed.localeCompare(b.breed));

    res.json({ listings, breeds });
  });

  // Public Rabbitry Profile & For-Sale Showcase
  router.get('/public/rabbitry/:slug', (req, res) => {
    const settingsRow = db
      .prepare('SELECT * FROM rabbitry_settings WHERE slug = ? AND public_profile_enabled = 1')
      .get(req.params.slug) as any;
    if (!settingsRow) {
      res.status(404).json({ error: 'Rabbitry profile not found or private' });
      return;
    }

    const settings = mapSettings(settingsRow);
    const availableRabbits = db.prepare(`
      SELECT r.*, s.name as sire_name, d.name as dam_name,
        (SELECT COUNT(*) FROM show_records sr WHERE sr.rabbit_id = r.id AND sr.won_leg = 1) as legs_count
      FROM rabbits r
      LEFT JOIN rabbits s ON s.id = r.sire_id
      LEFT JOIN rabbits d ON d.id = r.dam_id
      WHERE r.user_id = ? AND (r.is_public_for_sale = 1 OR r.status = 'for_sale')
      ORDER BY r.updated_at DESC
    `).all(settings.userId).map(mapRabbit);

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
    const authHeader = req.headers.authorization;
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

    res.json({
      rabbitry: {
        userId: settings.userId,
        name: settings.name,
        slug: settings.slug,
        prefix: settings.prefix,
        arbaNumber: settings.arbaNumber,
        ownerName: settings.ownerName,
        location: settings.location,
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
    });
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

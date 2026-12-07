import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { addDays, DEFAULT_BREED_CHAINS } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { config } from '../config.js';
import { newId, requireAuth, slugify, type AuthRequest } from '../auth.js';
import { mapLitter, mapSettings, mapTask } from '../mappers.js';

function csvEscape(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function createSettingsRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  fs.mkdirSync(config.uploadsDir, { recursive: true });
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, config.uploadsDir),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
        cb(null, `${newId('prof')}${ext}`);
      },
    }),
    limits: { fileSize: 8 * 1024 * 1024 },
  });

  router.post('/settings/avatar', upload.any(), (req: AuthRequest, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) || [];
    const uploaded = req.file || files[0];
    if (!uploaded) {
      res.status(400).json({ error: 'Profile photo file is required' });
      return;
    }
    const avatarUrl = `/uploads/${uploaded.filename}`;
    db.prepare('UPDATE rabbitry_settings SET avatar_url = ?, updated_at = ? WHERE user_id = ?')
      .run(avatarUrl, new Date().toISOString(), req.userId);
    const updated = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId);
    res.json(mapSettings(updated));
  });

  router.post('/settings/cover', upload.any(), (req: AuthRequest, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) || [];
    const uploaded = req.file || files[0];
    if (!uploaded) {
      res.status(400).json({ error: 'Cover banner file is required' });
      return;
    }
    const coverUrl = `/uploads/${uploaded.filename}`;
    db.prepare('UPDATE rabbitry_settings SET cover_url = ?, updated_at = ? WHERE user_id = ?')
      .run(coverUrl, new Date().toISOString(), req.userId);
    const updated = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId);
    res.json(mapSettings(updated));
  });

  router.get('/settings', (req: AuthRequest, res) => {
    const row = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId);
    if (!row) {
      res.status(404).json({ error: 'Settings not found' });
      return;
    }
    res.json(mapSettings(row));
  });

  router.put('/settings', (req: AuthRequest, res) => {
    const current = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId) as any;
    if (!current) {
      res.status(404).json({ error: 'Settings not found' });
      return;
    }

    const body = req.body || {};
    const nextSlug = body.slug ? slugify(String(body.slug)) : current.slug;
    if (nextSlug !== current.slug) {
      const clash = db
        .prepare('SELECT id FROM rabbitry_settings WHERE slug = ? AND user_id != ?')
        .get(nextSlug, req.userId);
      if (clash) {
        res.status(409).json({ error: 'That public rabbitry URL slug is already taken' });
        return;
      }
    }

    const nextLocationLat =
      body.locationLat !== undefined
        ? body.locationLat === null || body.locationLat === ''
          ? null
          : Number.isFinite(Number(body.locationLat))
            ? Number(body.locationLat)
            : null
        : current.location_lat;
    const nextLocationLon =
      body.locationLon !== undefined
        ? body.locationLon === null || body.locationLon === ''
          ? null
          : Number.isFinite(Number(body.locationLon))
            ? Number(body.locationLon)
            : null
        : current.location_lon;
    const nextMaxRouteMeetMiles =
      body.maxRouteMeetMiles !== undefined && body.maxRouteMeetMiles !== null && body.maxRouteMeetMiles !== ''
        ? Math.max(0, Math.min(2000, Math.round(Number(body.maxRouteMeetMiles))))
        : current.max_route_meet_miles ?? 50;

    const nextSpeciesMode =
      body.speciesMode === 'rabbits' || body.speciesMode === 'cavies' || body.speciesMode === 'both'
        ? body.speciesMode
        : (current.species_mode || 'rabbits');

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE rabbitry_settings SET
        name = ?, slug = ?, species_mode = ?, prefix = ?, arba_number = ?, owner_name = ?,
        email = ?, phone = ?, location = ?, location_lat = ?, location_lon = ?,
        max_route_meet_miles = ?, website = ?, bio = ?,
        weight_unit = ?, currency = ?, public_profile_enabled = ?, updated_at = ?
      WHERE user_id = ?
    `).run(
      body.name ?? current.name,
      nextSlug,
      nextSpeciesMode,
      body.prefix ?? current.prefix,
      body.arbaNumber ?? current.arba_number,
      body.ownerName ?? current.owner_name,
      body.email ?? current.email,
      body.phone ?? current.phone,
      body.location ?? current.location,
      nextLocationLat,
      nextLocationLon,
      nextMaxRouteMeetMiles,
      body.website ?? current.website,
      body.bio ?? current.bio,
      body.weightUnit ?? current.weight_unit,
      body.currency ?? current.currency,
      body.publicProfileEnabled === undefined ? current.public_profile_enabled : body.publicProfileEnabled ? 1 : 0,
      now,
      req.userId
    );

    // Ensure the ARBA Cavy Breed Chain template exists if user enables cavies
    if (nextSpeciesMode === 'cavies' || nextSpeciesMode === 'both') {
      const hasCavyChain = db
        .prepare("SELECT id FROM breed_chain_templates WHERE user_id = ? AND LOWER(name) LIKE '%cavy%' LIMIT 1")
        .get(req.userId);
      if (!hasCavyChain) {
        const cavyTemplate = DEFAULT_BREED_CHAINS.find((c) => c.name.toLowerCase().includes('cavy'));
        if (cavyTemplate) {
          db.prepare(
            `INSERT INTO breed_chain_templates (id, user_id, name, description, is_default, steps_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(
            newId('chn'),
            req.userId,
            cavyTemplate.name,
            cavyTemplate.description,
            nextSpeciesMode === 'cavies' ? 1 : 0,
            JSON.stringify(cavyTemplate.steps),
            now
          );
        }
      }
    }

    const updated = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId);
    res.json(mapSettings(updated));
  });

  router.get('/dashboard', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const today = new Date().toISOString().slice(0, 10);
    const in14Days = addDays(today, 14);
    const monthStart = `${today.slice(0, 7)}-01`;

    const counts = db.prepare(`
      SELECT
        SUM(CASE WHEN origin != 'external' AND status IN ('active', 'junior', 'for_sale') THEN 1 ELSE 0 END) as activeRabbits,
        SUM(CASE WHEN origin != 'external' AND status IN ('active', 'junior', 'for_sale') AND sex = 'buck' THEN 1 ELSE 0 END) as activeBucks,
        SUM(CASE WHEN origin != 'external' AND status IN ('active', 'junior', 'for_sale') AND sex = 'doe' THEN 1 ELSE 0 END) as activeDoes,
        SUM(CASE WHEN status = 'for_sale' THEN 1 ELSE 0 END) as forSaleCount
      FROM rabbits WHERE user_id = ?
    `).get(uid) as any;

    const activeLittersCount = (db.prepare(`
      SELECT COUNT(*) as c FROM litters WHERE user_id = ? AND status IN ('bred', 'palpated', 'kindled')
    `).get(uid) as any).c;

    const growingKitsCount = (db.prepare(`
      SELECT COUNT(*) as c FROM kits WHERE user_id = ? AND status IN ('growing', 'for_sale')
    `).get(uid) as any).c;

    const overdueTasksCount = (db.prepare(`
      SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND status = 'pending' AND due_date < ?
    `).get(uid, today) as any).c;

    const dueTodayTasksCount = (db.prepare(`
      SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND status = 'pending' AND due_date = ?
    `).get(uid, today) as any).c;

    const financeTotals = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) as totalIncomeCents,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) as totalExpenseCents,
        COALESCE(SUM(CASE WHEN type = 'income' AND date >= ? THEN amount_cents ELSE 0 END), 0) as monthIncomeCents,
        COALESCE(SUM(CASE WHEN type = 'expense' AND date >= ? THEN amount_cents ELSE 0 END), 0) as monthExpenseCents
      FROM transactions WHERE user_id = ?
    `).get(monthStart, monthStart, uid) as any;

    const totalLegs = (db.prepare(`
      SELECT COUNT(*) as c FROM show_records WHERE user_id = ? AND won_leg = 1
    `).get(uid) as any).c;

    const lowStockCount = (db.prepare(`
      SELECT COUNT(*) as c FROM inventory_items WHERE user_id = ? AND quantity <= reorder_level
    `).get(uid) as any).c;

    const upcomingTasks = db.prepare(`
      SELECT t.*, r.name as rabbit_name, r.species as rabbit_species, l.code as litter_code, l.species as litter_species
      FROM tasks t
      LEFT JOIN rabbits r ON r.id = t.rabbit_id
      LEFT JOIN litters l ON l.id = t.litter_id
      WHERE t.user_id = ? AND t.status = 'pending' AND t.due_date <= ?
      ORDER BY t.due_date ASC, t.priority DESC
      LIMIT 12
    `).all(uid, in14Days).map(mapTask);

    const activeLitters = db.prepare(`
      SELECT l.*,
        (SELECT COUNT(*) FROM kits k WHERE k.litter_id = l.id) as kits_count,
        (SELECT COUNT(*) FROM kits k WHERE k.litter_id = l.id AND k.status != 'died') as alive_count
      FROM litters l
      WHERE l.user_id = ? AND l.status IN ('bred', 'palpated', 'kindled')
      ORDER BY COALESCE(l.expected_due_date, l.bred_date) ASC
      LIMIT 6
    `).all(uid).map(mapLitter);

    // Active meat withdrawal alerts
    const withdrawalAlerts = db.prepare(`
      SELECT h.*, r.name as rabbit_name, r.tattoo as rabbit_tattoo
      FROM health_records h
      JOIN rabbits r ON r.id = h.rabbit_id
      WHERE h.user_id = ? AND h.withdrawal_days IS NOT NULL AND h.withdrawal_days > 0
      ORDER BY h.date DESC
      LIMIT 20
    `).all(uid).filter((row: any) => addDays(row.date, row.withdrawal_days) >= today).map((row: any) => ({
      id: row.id,
      rabbitId: row.rabbit_id,
      rabbitName: row.rabbit_name,
      rabbitTattoo: row.rabbit_tattoo,
      medication: row.medication || row.title,
      clearDate: addDays(row.date, row.withdrawal_days),
    }));

    res.json({
      kpis: {
        activeRabbits: Number(counts.activeRabbits || 0),
        activeBucks: Number(counts.activeBucks || 0),
        activeDoes: Number(counts.activeDoes || 0),
        forSaleCount: Number(counts.forSaleCount || 0),
        activeLitters: Number(activeLittersCount || 0),
        growingKits: Number(growingKitsCount || 0),
        overdueTasks: Number(overdueTasksCount || 0),
        dueTodayTasks: Number(dueTodayTasksCount || 0),
        totalLegs: Number(totalLegs || 0),
        lowStockCount: Number(lowStockCount || 0),
        totalIncomeCents: Number(financeTotals.totalIncomeCents || 0),
        totalExpenseCents: Number(financeTotals.totalExpenseCents || 0),
        monthIncomeCents: Number(financeTotals.monthIncomeCents || 0),
        monthExpenseCents: Number(financeTotals.monthExpenseCents || 0),
      },
      upcomingTasks,
      activeLitters,
      withdrawalAlerts,
    });
  });

  // Full JSON backup export
  router.get('/export/json', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const backup = {
      format: 'rabbittree-backup-v1',
      exportedAt: new Date().toISOString(),
      settings: db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(uid),
      rabbits: db.prepare('SELECT * FROM rabbits WHERE user_id = ?').all(uid),
      weightLogs: db.prepare('SELECT w.* FROM weight_logs w JOIN rabbits r ON r.id = w.rabbit_id WHERE r.user_id = ?').all(uid),
      litters: db.prepare('SELECT * FROM litters WHERE user_id = ?').all(uid),
      kits: db.prepare('SELECT * FROM kits WHERE user_id = ?').all(uid),
      kitWeightLogs: db.prepare('SELECT w.* FROM kit_weight_logs w JOIN kits k ON k.id = w.kit_id WHERE k.user_id = ?').all(uid),
      breedChainTemplates: db.prepare('SELECT * FROM breed_chain_templates WHERE user_id = ?').all(uid),
      tasks: db.prepare('SELECT * FROM tasks WHERE user_id = ?').all(uid),
      healthRecords: db.prepare('SELECT * FROM health_records WHERE user_id = ?').all(uid),
      showRecords: db.prepare('SELECT * FROM show_records WHERE user_id = ?').all(uid),
      contacts: db.prepare('SELECT * FROM contacts WHERE user_id = ?').all(uid),
      transactions: db.prepare('SELECT * FROM transactions WHERE user_id = ?').all(uid),
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="rabbittree-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(backup, null, 2));
  });

  // Restore / Import JSON Backup (merges safely into current user's account)
  router.post('/import/json', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const backup = req.body;
    if (!backup || backup.format !== 'rabbittree-backup-v1') {
      res.status(400).json({ error: 'Invalid RabbitTree JSON backup format' });
      return;
    }

    const now = new Date().toISOString();
    const idMap = new Map<string, string>();
    const mapId = (oldId: string | null | undefined, prefix: string) => {
      if (!oldId) return null;
      if (!idMap.has(oldId)) idMap.set(oldId, `${prefix}_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36).slice(-4)}`);
      return idMap.get(oldId)!;
    };

    let restoredRabbits = 0;
    let restoredLitters = 0;
    let restoredTransactions = 0;

    const tx = db.transaction(() => {
      // Pass 1: insert rabbits without parent FKs first
      if (Array.isArray(backup.rabbits)) {
        const stmt = db.prepare(`
          INSERT INTO rabbits (
            id, user_id, prefix, name, tattoo, registration_number, gc_number,
            sex, breed, variety, genotype, dob, acquired_date, weight_grams,
            cage, status, origin, price_cents, is_public_for_sale, notes,
            share_token, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const r of backup.rabbits) {
          const newRabId = mapId(r.id, 'rab')!;
          stmt.run(
            newRabId, uid, r.prefix || '', r.name || 'Rabbit', r.tattoo || '',
            r.registration_number || '', r.gc_number || '', r.sex || 'unknown',
            r.breed || '', r.variety || '', r.genotype || '', r.dob || null,
            r.acquired_date || null, r.weight_grams ?? null, r.cage || '',
            r.status || 'active', r.origin || 'born_here', r.price_cents ?? null,
            r.is_public_for_sale ? 1 : 0, r.notes || '',
            `${newRabId}_${Math.random().toString(36).slice(2, 8)}`,
            r.created_at || now, now
          );
          restoredRabbits += 1;
        }
        // Pass 2: link sire_id / dam_id
        const linkStmt = db.prepare('UPDATE rabbits SET sire_id = ?, dam_id = ? WHERE id = ? AND user_id = ?');
        for (const r of backup.rabbits) {
          const newRabId = idMap.get(r.id);
          const newSire = r.sire_id ? idMap.get(r.sire_id) ?? null : null;
          const newDam = r.dam_id ? idMap.get(r.dam_id) ?? null : null;
          if (newRabId && (newSire || newDam)) {
            linkStmt.run(newSire, newDam, newRabId, uid);
          }
        }
      }

      if (Array.isArray(backup.litters)) {
        const stmt = db.prepare(`
          INSERT INTO litters (
            id, user_id, code, sire_id, dam_id, sire_name_snapshot, dam_name_snapshot,
            breed, bred_date, fall_offs, palpation_date, palpation_result, expected_due_date,
            kindle_date, wean_date, cage, born_alive, born_dead, fostered_in, fostered_out,
            status, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const l of backup.litters) {
          const newLitId = mapId(l.id, 'lit')!;
          stmt.run(
            newLitId, uid, l.code || 'L-RESTORED',
            l.sire_id ? idMap.get(l.sire_id) ?? null : null,
            l.dam_id ? idMap.get(l.dam_id) ?? null : null,
            l.sire_name_snapshot || '', l.dam_name_snapshot || '',
            l.breed || '', l.bred_date || now.slice(0, 10), Number(l.fall_offs || 0),
            l.palpation_date || null, l.palpation_result || 'pending',
            l.expected_due_date || null, l.kindle_date || null, l.wean_date || null,
            l.cage || '', Number(l.born_alive || 0), Number(l.born_dead || 0),
            Number(l.fostered_in || 0), Number(l.fostered_out || 0),
            l.status || 'bred', l.notes || '', l.created_at || now, now
          );
          restoredLitters += 1;
        }
      }

      if (Array.isArray(backup.transactions)) {
        const stmt = db.prepare(`
          INSERT INTO transactions (
            id, user_id, type, category, amount_cents, date, description, rabbit_id, litter_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const t of backup.transactions) {
          stmt.run(
            mapId(t.id, 'txn')!, uid, t.type || 'expense', t.category || 'Other',
            Number(t.amount_cents || 0), t.date || now.slice(0, 10), t.description || '',
            t.rabbit_id ? idMap.get(t.rabbit_id) ?? null : null,
            t.litter_id ? idMap.get(t.litter_id) ?? null : null,
            t.created_at || now
          );
          restoredTransactions += 1;
        }
      }
    });

    tx();
    res.json({ ok: true, restoredRabbits, restoredLitters, restoredTransactions });
  });

  // CSV exports for Rabbits, Litters, Transactions
  router.get('/export/csv/:entity', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const entity = req.params.entity;
    let headers: string[] = [];
    let rows: any[] = [];

    if (entity === 'rabbits') {
      rows = db.prepare('SELECT prefix, name, tattoo, registration_number, gc_number, sex, breed, variety, genotype, dob, weight_grams, cage, status, origin, price_cents, notes FROM rabbits WHERE user_id = ? ORDER BY name ASC').all(uid);
      headers = ['prefix', 'name', 'tattoo', 'registration_number', 'gc_number', 'sex', 'breed', 'variety', 'genotype', 'dob', 'weight_grams', 'cage', 'status', 'origin', 'price_cents', 'notes'];
    } else if (entity === 'litters') {
      rows = db.prepare('SELECT code, sire_name_snapshot, dam_name_snapshot, breed, bred_date, expected_due_date, kindle_date, wean_date, cage, born_alive, born_dead, status, notes FROM litters WHERE user_id = ? ORDER BY bred_date DESC').all(uid);
      headers = ['code', 'sire_name_snapshot', 'dam_name_snapshot', 'breed', 'bred_date', 'expected_due_date', 'kindle_date', 'wean_date', 'cage', 'born_alive', 'born_dead', 'status', 'notes'];
    } else if (entity === 'transactions') {
      rows = db.prepare('SELECT date, type, category, amount_cents, description FROM transactions WHERE user_id = ? ORDER BY date DESC').all(uid);
      headers = ['date', 'type', 'category', 'amount_cents', 'description'];
    } else {
      res.status(400).json({ error: 'Unsupported CSV export entity' });
      return;
    }

    const lines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(',')),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="rabbittree-${entity}.csv"`);
    res.send(lines.join('\n'));
  });

  return router;
}

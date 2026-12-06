import { Router } from 'express';
import { addDays } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { requireAuth, slugify, type AuthRequest } from '../auth.js';
import { mapLitter, mapSettings, mapTask } from '../mappers.js';

function csvEscape(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function createSettingsRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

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

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE rabbitry_settings SET
        name = ?, slug = ?, prefix = ?, arba_number = ?, owner_name = ?,
        email = ?, phone = ?, location = ?, website = ?, bio = ?,
        weight_unit = ?, currency = ?, public_profile_enabled = ?, updated_at = ?
      WHERE user_id = ?
    `).run(
      body.name ?? current.name,
      nextSlug,
      body.prefix ?? current.prefix,
      body.arbaNumber ?? current.arba_number,
      body.ownerName ?? current.owner_name,
      body.email ?? current.email,
      body.phone ?? current.phone,
      body.location ?? current.location,
      body.website ?? current.website,
      body.bio ?? current.bio,
      body.weightUnit ?? current.weight_unit,
      body.currency ?? current.currency,
      body.publicProfileEnabled === undefined ? current.public_profile_enabled : body.publicProfileEnabled ? 1 : 0,
      now,
      req.userId
    );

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

    const upcomingTasks = db.prepare(`
      SELECT t.*, r.name as rabbit_name, l.code as litter_code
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

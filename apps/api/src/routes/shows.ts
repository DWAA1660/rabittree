import { Router } from 'express';
import { showCreateSchema } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { newId, requireAuth, type AuthRequest } from '../auth.js';
import { mapShow } from '../mappers.js';

export function createShowsRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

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

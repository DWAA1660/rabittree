import { Router } from 'express';
import { healthCreateSchema } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { newId, requireAuth, type AuthRequest } from '../auth.js';
import { mapHealth } from '../mappers.js';

export function createHealthRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/health', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const rabbitId = req.query.rabbitId ? String(req.query.rabbitId) : null;
    const rows = rabbitId
      ? db.prepare(`
          SELECT h.*, r.name as rabbit_name
          FROM health_records h JOIN rabbits r ON r.id = h.rabbit_id
          WHERE h.user_id = ? AND h.rabbit_id = ?
          ORDER BY h.date DESC
        `).all(uid, rabbitId)
      : db.prepare(`
          SELECT h.*, r.name as rabbit_name
          FROM health_records h JOIN rabbits r ON r.id = h.rabbit_id
          WHERE h.user_id = ?
          ORDER BY h.date DESC
        `).all(uid);

    res.json(rows.map(mapHealth));
  });

  router.post('/health', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const parsed = healthCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid health record', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const rabbit = db.prepare('SELECT id, name FROM rabbits WHERE id = ? AND user_id = ?').get(d.rabbitId, uid) as any;
    if (!rabbit) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }

    const id = newId('hlt');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO health_records (
        id, user_id, rabbit_id, record_type, title, date, medication, dosage,
        withdrawal_days, follow_up_date, cost_cents, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, uid, d.rabbitId, d.recordType, d.title, d.date, d.medication, d.dosage,
      d.withdrawalDays, d.followUpDate, d.costCents, d.notes, now
    );

    if (d.followUpDate && d.createFollowUpTask) {
      db.prepare(`
        INSERT INTO tasks (
          id, user_id, title, category, due_date, status, priority, recurrence,
          rabbit_id, notes, created_at
        ) VALUES (?, ?, ?, 'health', ?, 'pending', 'high', 'none', ?, ?, ?)
      `).run(
        newId('tsk'), uid, `Health follow-up: ${d.title} — ${rabbit.name}`,
        d.followUpDate, d.rabbitId, d.medication ? `Medication: ${d.medication} (${d.dosage})` : d.notes, now
      );
    }

    if (d.costCents && d.costCents > 0) {
      db.prepare(`
        INSERT INTO transactions (
          id, user_id, type, category, amount_cents, date, description, rabbit_id, created_at
        ) VALUES (?, ?, 'expense', 'Medical & Vet', ?, ?, ?, ?, ?)
      `).run(newId('txn'), uid, d.costCents, d.date, `${d.title} (${rabbit.name})`, d.rabbitId, now);
    }

    const row = db.prepare(`
      SELECT h.*, r.name as rabbit_name
      FROM health_records h JOIN rabbits r ON r.id = h.rabbit_id
      WHERE h.id = ?
    `).get(id);
    res.status(201).json(mapHealth(row));
  });

  router.put('/health/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM health_records WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Health record not found' });
      return;
    }
    const b = req.body || {};
    db.prepare(`
      UPDATE health_records SET
        rabbit_id = ?, record_type = ?, title = ?, date = ?, medication = ?,
        dosage = ?, withdrawal_days = ?, follow_up_date = ?, cost_cents = ?, notes = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.rabbitId ?? existing.rabbit_id,
      b.recordType ?? existing.record_type,
      b.title ?? existing.title,
      b.date ?? existing.date,
      b.medication ?? existing.medication,
      b.dosage ?? existing.dosage,
      b.withdrawalDays !== undefined ? b.withdrawalDays : existing.withdrawal_days,
      b.followUpDate !== undefined ? b.followUpDate : existing.follow_up_date,
      b.costCents !== undefined ? b.costCents : existing.cost_cents,
      b.notes ?? existing.notes,
      existing.id,
      uid
    );
    const updated = db.prepare(`
      SELECT h.*, r.name as rabbit_name
      FROM health_records h JOIN rabbits r ON r.id = h.rabbit_id
      WHERE h.id = ?
    `).get(existing.id);
    res.json(mapHealth(updated));
  });

  router.delete('/health/:id', (req: AuthRequest, res) => {
    const info = db.prepare('DELETE FROM health_records WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Health record not found' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}

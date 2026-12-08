import { Router } from 'express';
import { healthCreateSchema } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { newId, requireAuth, type AuthRequest } from '../auth.js';
import { mapHealth } from '../mappers.js';

import { readExpenseHistory } from '../healthExpenseAudit.js';

export function createHealthRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  const createFollowUp = (uid: string, recordId: string, title: string, dueDate: string, rabbitId: string, notes: string, now: string) => {
    db.prepare(`
      INSERT INTO tasks (
        id, user_id, title, category, due_date, status, priority, recurrence,
        rabbit_id, notes, created_at, health_record_id
      ) VALUES (?, ?, ?, 'health', ?, 'pending', 'high', 'none', ?, ?, ?, ?)
    `).run(newId('tsk'), uid, title, dueDate, rabbitId, notes, now, recordId);
  };

  const removePendingFollowUp = (uid: string, recordId: string) => {
    db.prepare("DELETE FROM tasks WHERE user_id = ? AND health_record_id = ? AND status = 'pending'").run(uid, recordId);
  };

  const withLinks = `
    SELECT h.*, r.name as rabbit_name, t.id as expense_id, t.amount_cents as expense_amount_cents,
           (SELECT COUNT(*) FROM tasks s WHERE s.user_id = h.user_id
             AND s.health_record_id = h.id AND s.status = 'pending') as pending_follow_up_count
    FROM health_records h JOIN rabbits r ON r.id = h.rabbit_id
    LEFT JOIN transactions t ON t.health_record_id = h.id AND t.user_id = h.user_id
  `;
  const mapWithLinks = (row: any) => ({
    ...mapHealth(row),
    expenseId: row.expense_id ?? null,
    expenseAmountCents: row.expense_amount_cents ?? null,
    pendingFollowUpCount: row.pending_follow_up_count,
  });

  router.get('/health', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const rabbitId = req.query.rabbitId ? String(req.query.rabbitId) : null;
    const rows = rabbitId
      ? db.prepare(`
          ${withLinks}
          WHERE h.user_id = ? AND h.rabbit_id = ?
          ORDER BY h.date DESC
        `).all(uid, rabbitId)
      : db.prepare(`
          ${withLinks}
          WHERE h.user_id = ?
          ORDER BY h.date DESC
        `).all(uid);

    res.json(rows.map(mapWithLinks));
  });

  router.get('/health/:id/expense', (req: AuthRequest, res) => {
    const row = db.prepare(`
      SELECT id, amount_cents, health_expense_history FROM transactions WHERE health_record_id = ? AND user_id = ?
    `).get(req.params.id, req.userId!);
    if (!row) {
      res.status(404).json({ error: 'Linked expense not found' });
      return;
    }
    res.json({ id: row.id, amountCents: row.amount_cents, history: readExpenseHistory(row.health_expense_history) });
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
    db.transaction(() => {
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
        createFollowUp(
          uid, id, `Health follow-up: ${d.title} — ${rabbit.name}`, d.followUpDate, d.rabbitId,
          d.medication ? `Medication: ${d.medication} (${d.dosage})` : d.notes, now,
        );
      }

      if (d.costCents && d.costCents > 0) {
        db.prepare(`
          INSERT INTO transactions (
            id, user_id, type, category, amount_cents, date, description, rabbit_id, created_at, health_record_id
          ) VALUES (?, ?, 'expense', 'Medical & Vet', ?, ?, ?, ?, ?, ?)
        `).run(newId('txn'), uid, d.costCents, d.date, `${d.title} (${rabbit.name})`, d.rabbitId, now, id);
      }
    })();

    const row = db.prepare(`${withLinks} WHERE h.id = ? AND h.user_id = ?`).get(id, uid);
    res.status(201).json(mapWithLinks(row));
  });

  router.put('/health/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM health_records WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Health record not found' });
      return;
    }
    const b = req.body || {};
    const parsed = healthCreateSchema.safeParse({
      rabbitId: existing.rabbit_id,
      recordType: existing.record_type,
      title: existing.title,
      date: existing.date,
      medication: existing.medication,
      dosage: existing.dosage,
      withdrawalDays: existing.withdrawal_days,
      followUpDate: existing.follow_up_date,
      costCents: existing.cost_cents,
      notes: existing.notes,
      ...b,
    });
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid health record', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const rabbit = db.prepare('SELECT id, name FROM rabbits WHERE id = ? AND user_id = ?').get(d.rabbitId, uid);
    if (!rabbit) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }

    db.transaction(() => {
      db.prepare(`
        UPDATE health_records SET
          rabbit_id = ?, record_type = ?, title = ?, date = ?, medication = ?,
          dosage = ?, withdrawal_days = ?, follow_up_date = ?, cost_cents = ?, notes = ?
        WHERE id = ? AND user_id = ?
      `).run(
        d.rabbitId, d.recordType, d.title, d.date, d.medication, d.dosage,
        d.withdrawalDays, d.followUpDate, d.costCents, d.notes, existing.id, uid
      );

      const expense = db.prepare(`
        SELECT id, amount_cents, date, description, rabbit_id FROM transactions
        WHERE user_id = ? AND health_record_id = ? AND type = 'expense'
      `).get(uid, existing.id);
      if (expense) {
        const amount = d.costCents !== existing.cost_cents ? d.costCents ?? 0 : expense.amount_cents;
        const date = d.date !== existing.date ? d.date : expense.date;
        const description = d.title !== existing.title || d.rabbitId !== existing.rabbit_id
          ? `${d.title} (${rabbit.name})` : expense.description;
        const rabbitId = d.rabbitId !== existing.rabbit_id ? d.rabbitId : expense.rabbit_id;
        if (amount !== expense.amount_cents || date !== expense.date || description !== expense.description || rabbitId !== expense.rabbit_id) {
          const snapshot = JSON.stringify({
            changedAt: new Date().toISOString(),
            before: { amountCents: expense.amount_cents, date: expense.date, description: expense.description },
            after: { amountCents: amount, date, description },
          });
          // Keep the row and its audit history even when the cost is cleared.
          db.prepare(`
            UPDATE transactions SET amount_cents = ?, date = ?, description = ?, rabbit_id = ?,
              health_expense_history = json_insert(
                CASE WHEN json_valid(health_expense_history) THEN
                  CASE WHEN json_type(health_expense_history) = 'array' THEN health_expense_history ELSE '[]' END
                ELSE '[]' END,
                '$[#]', json(?)
              )
            WHERE id = ? AND user_id = ?
          `).run(amount, date, description, rabbitId, snapshot, expense.id, uid);
        }
      }

      if (!d.followUpDate) {
        removePendingFollowUp(uid, existing.id);
      } else {
        const title = `Health follow-up: ${d.title} — ${rabbit.name}`;
        const notes = d.medication ? `Medication: ${d.medication} (${d.dosage})` : d.notes;
        const pending = db.prepare(`
          UPDATE tasks SET title = ?, due_date = ?, rabbit_id = ?, notes = ?
          WHERE user_id = ? AND health_record_id = ? AND status = 'pending'
        `).run(title, d.followUpDate, d.rabbitId, notes, uid, existing.id);
        // A change to the scheduled date can add a reminder to an existing record.
        // Unrelated edits never re-create a completed, opted-out or manually deleted task.
        if (pending.changes === 0 && d.followUpDate !== existing.follow_up_date && d.createFollowUpTask) {
          createFollowUp(uid, existing.id, title, d.followUpDate, d.rabbitId, notes, new Date().toISOString());
        }
      }
    })();
    const updated = db.prepare(`${withLinks} WHERE h.id = ? AND h.user_id = ?`).get(existing.id, uid);
    res.json(mapWithLinks(updated));
  });

  router.delete('/health/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const info = db.transaction(() => {
      const record = db.prepare('SELECT id FROM health_records WHERE id = ? AND user_id = ?').get(req.params.id, uid);
      if (record) removePendingFollowUp(uid, record.id);
      return db.prepare('DELETE FROM health_records WHERE id = ? AND user_id = ?').run(req.params.id, uid);
    })();
    if (info.changes === 0) {
      res.status(404).json({ error: 'Health record not found' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}

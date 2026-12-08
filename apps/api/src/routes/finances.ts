import { Router } from 'express';
import { contactCreateSchema, transactionCreateSchema } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { newId, requireAuth, type AuthRequest } from '../auth.js';
import { mapContact, mapTransaction } from '../mappers.js';
import { readExpenseHistory } from '../healthExpenseAudit.js';

export function createFinancesRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  // List transactions + monthly cashflow & per-breeder ROI analytics
  router.get('/finances/transactions', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const type = req.query.type ? String(req.query.type) : 'all';

    const where = type !== 'all' ? 'WHERE t.user_id = ? AND t.type = ?' : 'WHERE t.user_id = ?';
    const params = type !== 'all' ? [uid, type] : [uid];

    const rows = db.prepare(`
      SELECT t.*, r.name as rabbit_name, l.code as litter_code, c.name as contact_name
      FROM transactions t
      LEFT JOIN rabbits r ON r.id = t.rabbit_id
      LEFT JOIN litters l ON l.id = t.litter_id
      LEFT JOIN contacts c ON c.id = t.contact_id
      ${where}
      ORDER BY t.date DESC, t.created_at DESC
    `).all(...params);

    res.json(rows.map((row) => ({
      ...mapTransaction(row),
      healthRecordId: row.health_record_id ?? null,
      healthExpenseHistory: readExpenseHistory(row.health_expense_history),
    })));
  });

  router.get('/finances/summary', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const totals = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) as incomeCents,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) as expenseCents
      FROM transactions WHERE user_id = ?
    `).get(uid) as any;

    const byMonth = db.prepare(`
      SELECT
        substr(date, 1, 7) as month,
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) as incomeCents,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) as expenseCents
      FROM transactions
      WHERE user_id = ?
      GROUP BY substr(date, 1, 7)
      ORDER BY month ASC
      LIMIT 12
    `).all(uid);

    const byCategory = db.prepare(`
      SELECT type, category, SUM(amount_cents) as totalCents
      FROM transactions
      WHERE user_id = ?
      GROUP BY type, category
      ORDER BY totalCents DESC
    `).all(uid);

    const byBreeder = db.prepare(`
      SELECT
        r.id as rabbitId,
        r.name as rabbitName,
        r.tattoo as tattoo,
        COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END), 0) as incomeCents,
        COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END), 0) as expenseCents
      FROM transactions t
      JOIN rabbits r ON r.id = t.rabbit_id
      WHERE t.user_id = ?
      GROUP BY r.id
      ORDER BY (incomeCents - expenseCents) DESC
    `).all(uid);

    res.json({
      incomeCents: Number(totals.incomeCents || 0),
      expenseCents: Number(totals.expenseCents || 0),
      netCents: Number(totals.incomeCents || 0) - Number(totals.expenseCents || 0),
      byMonth,
      byCategory,
      byBreeder,
    });
  });

  router.post('/finances/transactions', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const parsed = transactionCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid transaction data', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const id = newId('txn');
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO transactions (
        id, user_id, type, category, amount_cents, date, description,
        rabbit_id, litter_id, contact_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, uid, d.type, d.category, d.amountCents, d.date, d.description, d.rabbitId, d.litterId, d.contactId, now);

    const row = db.prepare(`
      SELECT t.*, r.name as rabbit_name, l.code as litter_code, c.name as contact_name
      FROM transactions t
      LEFT JOIN rabbits r ON r.id = t.rabbit_id
      LEFT JOIN litters l ON l.id = t.litter_id
      LEFT JOIN contacts c ON c.id = t.contact_id
      WHERE t.id = ?
    `).get(id);
    res.status(201).json(mapTransaction(row));
  });

  router.put('/finances/transactions/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Transaction not found' });
      return;
    }
    const b = req.body || {};
    db.prepare(`
      UPDATE transactions SET
        type = ?, category = ?, amount_cents = ?, date = ?, description = ?,
        rabbit_id = ?, litter_id = ?, contact_id = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.type ?? existing.type,
      b.category ?? existing.category,
      b.amountCents !== undefined ? Number(b.amountCents) : existing.amount_cents,
      b.date ?? existing.date,
      b.description ?? existing.description,
      b.rabbitId !== undefined ? b.rabbitId : existing.rabbit_id,
      b.litterId !== undefined ? b.litterId : existing.litter_id,
      b.contactId !== undefined ? b.contactId : existing.contact_id,
      existing.id,
      uid
    );
    const updated = db.prepare(`
      SELECT t.*, r.name as rabbit_name, l.code as litter_code, c.name as contact_name
      FROM transactions t
      LEFT JOIN rabbits r ON r.id = t.rabbit_id
      LEFT JOIN litters l ON l.id = t.litter_id
      LEFT JOIN contacts c ON c.id = t.contact_id
      WHERE t.id = ?
    `).get(existing.id);
    res.json(mapTransaction(updated));
  });

  router.delete('/finances/transactions/:id', (req: AuthRequest, res) => {
    const info = db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Transaction not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Contacts CRM CRUD
  router.get('/contacts', (req: AuthRequest, res) => {
    const rows = db.prepare('SELECT * FROM contacts WHERE user_id = ? ORDER BY name ASC').all(req.userId);
    res.json(rows.map(mapContact));
  });

  router.post('/contacts', (req: AuthRequest, res) => {
    const parsed = contactCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid contact data', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const id = newId('cnt');
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO contacts (id, user_id, name, rabbitry_name, contact_type, email, phone, location, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.userId, d.name, d.rabbitryName, d.contactType, d.email, d.phone, d.location, d.notes, now);

    const row = db.prepare('SELECT * FROM contacts WHERE id = ?').get(id);
    res.status(201).json(mapContact(row));
  });

  router.put('/contacts/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM contacts WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Contact not found' });
      return;
    }
    const b = req.body || {};
    db.prepare(`
      UPDATE contacts SET name = ?, rabbitry_name = ?, contact_type = ?, email = ?, phone = ?, location = ?, notes = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.name ?? existing.name,
      b.rabbitryName ?? existing.rabbitry_name,
      b.contactType ?? existing.contact_type,
      b.email ?? existing.email,
      b.phone ?? existing.phone,
      b.location ?? existing.location,
      b.notes ?? existing.notes,
      existing.id,
      uid
    );
    const updated = db.prepare('SELECT * FROM contacts WHERE id = ?').get(existing.id);
    res.json(mapContact(updated));
  });

  router.delete('/contacts/:id', (req: AuthRequest, res) => {
    const info = db.prepare('DELETE FROM contacts WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Contact not found' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}

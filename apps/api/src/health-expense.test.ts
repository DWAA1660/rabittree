import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase, runMigrations, type DB } from './db.js';

describe('medical ledger links and health record deletion', () => {
  let db: DB;
  let api: ReturnType<typeof request>;
  let auth: string;
  let rabbitId: string;

  async function register(name: string) {
    const result = await api.post('/api/v1/auth/register').send({
      email: `${name}@example.test`, password: 'fixture-password', ownerName: name, rabbitryName: name,
    }).expect(201);
    return `Bearer ${result.body.token}`;
  }

  beforeEach(async () => {
    db = createDatabase(':memory:');
    api = request(createApp(db));
    auth = await register('keeper');
    const rabbit = await api.post('/api/v1/rabbits').set('Authorization', auth).send({
      name: 'Oak', sex: 'doe', breed: 'Holland Lop',
    }).expect(201);
    rabbitId = rabbit.body.id;
  });

  afterEach(() => db.close());

  async function addHealth(title = 'Checkup') {
    return (await api.post('/api/v1/health').set('Authorization', auth).send({
      rabbitId, title, recordType: 'vet_visit', date: '2026-12-08', followUpDate: '2026-12-12', costCents: 1200,
    }).expect(201)).body;
  }

  async function updateHealth(id: string, body: Record<string, unknown>) {
    return (await api.put(`/api/v1/health/${id}`).set('Authorization', auth).send(body).expect(200)).body;
  }

  async function history(id: string) {
    return (await api.get(`/api/v1/health/${id}/expense`).set('Authorization', auth).expect(200)).body;
  }

  it('updates the original ledger entry exactly once per change and leaves similar expenses alone', async () => {
    const record = await addHealth();
    expect(record).toMatchObject({ expenseAmountCents: 1200, pendingFollowUpCount: 1 });
    const manual = await api.post('/api/v1/finances/transactions').set('Authorization', auth).send({
      type: 'expense', category: 'Medical & Vet', description: 'Checkup (Oak)', amountCents: 1200, date: '2026-12-08', rabbitId,
    }).expect(201);
    expect(manual.body.id).not.toBe(record.expenseId);
    const update = { costCents: 1700, title: 'Updated treatment', date: '2026-12-09' };
    expect(await updateHealth(record.id, update)).toMatchObject({ expenseId: record.expenseId, expenseAmountCents: 1700 });
    await updateHealth(record.id, update);
    await updateHealth(record.id, { costCents: null });
    const audited = await history(record.id);
    expect(audited).toMatchObject({
      id: record.expenseId, amountCents: 0,
      history: [
        { before: { amountCents: 1200, date: '2026-12-08' }, after: { amountCents: 1700, description: 'Updated treatment (Oak)', date: '2026-12-09' } },
        { before: { amountCents: 1700 }, after: { amountCents: 0 } },
      ],
    });
    const ledger = await api.get('/api/v1/finances/transactions').set('Authorization', auth).expect(200);
    expect(ledger.body).toHaveLength(2);
    expect(ledger.body.find((txn: { id: string }) => txn.id === manual.body.id).amountCents).toBe(1200);
  });

  it('keeps the ledger entry and audit on delete and removes the pending reminder', async () => {
    const record = await addHealth();
    await updateHealth(record.id, { costCents: 1300 });
    const outsider = await register('other');
    await api.get(`/api/v1/health/${record.id}/expense`).set('Authorization', outsider).expect(404);
    await api.delete(`/api/v1/health/${record.id}`).set('Authorization', outsider).expect(404);
    await api.delete(`/api/v1/health/${record.id}`).set('Authorization', auth).expect(200);
    expect(db.prepare('SELECT COUNT(*) AS count FROM tasks WHERE status = ?').get('pending').count).toBe(0);
    const detached = db.prepare('SELECT * FROM transactions WHERE id = ?').get(record.expenseId);
    expect(detached).toMatchObject({ health_record_id: null, amount_cents: 1300 });
    expect(JSON.parse(detached.health_expense_history)).toHaveLength(1);
    const ledger = await api.get('/api/v1/finances/transactions').set('Authorization', auth).expect(200);
    expect(ledger.body[0]).toMatchObject({ healthRecordId: null, healthExpenseHistory: [{ after: { amountCents: 1300 } }] });
  });

  it('links provable legacy expenses and leaves ambiguous ones and their costs untouched', async () => {
    const match = await addHealth('Unique');
    const ambiguous = await addHealth('Duplicate');
    db.prepare(`
      INSERT INTO transactions (id, user_id, type, category, amount_cents, date, description, rabbit_id, created_at)
      SELECT 'fixture-duplicate', user_id, type, category, amount_cents, date, description, rabbit_id, created_at
      FROM transactions WHERE id = ?
    `).run(ambiguous.expenseId);
    db.exec('UPDATE transactions SET health_record_id = NULL; DELETE FROM schema_migrations WHERE version = 3;');
    runMigrations(db);
    expect(await updateHealth(match.id, { costCents: 2400 })).toMatchObject({ expenseId: match.expenseId, expenseAmountCents: 2400 });
    expect(await updateHealth(ambiguous.id, { costCents: 2600 })).toMatchObject({ expenseId: null });
    expect(db.prepare('SELECT amount_cents FROM transactions WHERE id = ?').get(ambiguous.expenseId).amount_cents).toBe(1200);
    expect(db.prepare('SELECT COUNT(*) AS count FROM transactions').get().count).toBe(3);
  });

  it('remaps linked expenses and preserves audit history during a backup round trip', async () => {
    const record = await addHealth();
    await updateHealth(record.id, { costCents: 1300 });
    const backup = (await api.get('/api/v1/export/json').set('Authorization', auth).expect(200)).body;
    const destination = await register('restore');
    await api.post('/api/v1/import/json').set('Authorization', destination).send(backup).expect(200);
    const restored = await api.get('/api/v1/health').set('Authorization', destination).expect(200);
    const copy = restored.body[0];
    expect(copy.id).not.toBe(record.id);
    expect(copy.expenseId).not.toBe(record.expenseId);
    const audited = await api.get(`/api/v1/health/${copy.id}/expense`).set('Authorization', destination).expect(200);
    expect(audited.body.history).toHaveLength(1);
    expect(audited.body.amountCents).toBe(1300);
  });
});

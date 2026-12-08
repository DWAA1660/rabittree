import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase, runMigrations, type DB } from './db.js';

describe('linked health follow-up reminders', () => {
  let db: DB;
  let api: ReturnType<typeof request>;
  let auth: string;
  let rabbitId: string;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    api = request(createApp(db));
    const account = await api.post('/api/v1/auth/register').send({
      email: 'followup@example.test',
      password: 'test-password',
      ownerName: 'Test Keeper',
      rabbitryName: 'Fixture Barn',
      prefix: 'FB',
    }).expect(201);
    auth = `Bearer ${account.body.token}`;
    const rabbit = await api.post('/api/v1/rabbits').set('Authorization', auth).send({
      name: 'Oak', sex: 'doe', breed: 'Holland Lop',
    }).expect(201);
    rabbitId = rabbit.body.id;
  });

  afterEach(() => db.close());

  async function addHealth(title = 'Checkup', extra: Record<string, unknown> = {}) {
    return (await api.post('/api/v1/health').set('Authorization', auth).send({
      rabbitId, title, recordType: 'vet_visit', date: '2026-12-08', followUpDate: '2026-12-12', ...extra,
    }).expect(201)).body;
  }

  async function updateHealth(id: string, body: Record<string, unknown>) {
    return (await api.put(`/api/v1/health/${id}`).set('Authorization', auth).send(body).expect(200)).body;
  }

  async function tasks() {
    return (await api.get('/api/v1/tasks').set('Authorization', auth).expect(200)).body as Array<{
      id: string; title: string; dueDate: string; status: string;
    }>;
  }

  it('moves and clears the linked pending task without touching a similar manual task', async () => {
    const health = await addHealth();
    const generated = (await tasks()).find((task) => task.title === 'Health follow-up: Checkup — Oak')!;
    const manual = (await api.post('/api/v1/tasks').set('Authorization', auth).send({
      title: generated.title, dueDate: generated.dueDate, category: 'health', rabbitId,
    }).expect(201)).body;
    await updateHealth(health.id, { title: 'Recheck', followUpDate: '2026-12-15' });
    await updateHealth(health.id, { title: 'Recheck', followUpDate: '2026-12-15' });
    const afterMove = await tasks();
    expect(afterMove.find((task) => task.id === generated.id)).toMatchObject({
      title: 'Health follow-up: Recheck — Oak', dueDate: '2026-12-15',
    });
    expect(afterMove.filter((task) => task.title === 'Health follow-up: Recheck — Oak')).toHaveLength(1);
    expect(afterMove.find((task) => task.id === manual.id)).toMatchObject({ dueDate: '2026-12-12' });
    await updateHealth(health.id, { followUpDate: null });
    expect(await tasks()).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: generated.id })]));
    expect(await tasks()).toEqual(expect.arrayContaining([expect.objectContaining({ id: manual.id })]));
  });

  it('preserves completed history and cancels only the new pending reminder on record deletion', async () => {
    const health = await addHealth();
    const generated = (await tasks()).find((task) => task.title.includes('Checkup'))!;
    await api.put(`/api/v1/tasks/${generated.id}`).set('Authorization', auth)
      .send({ status: 'completed' }).expect(200);
    await updateHealth(health.id, { notes: 'Unrelated update' });
    expect((await tasks()).filter((task) => task.title.includes('Checkup'))).toHaveLength(1);
    await updateHealth(health.id, { followUpDate: '2026-12-23' });
    expect((await tasks()).filter((task) => task.title.includes('Checkup'))).toHaveLength(2);
    await api.delete(`/api/v1/health/${health.id}`).set('Authorization', auth).expect(200);
    expect((await tasks()).filter((task) => task.title.includes('Checkup'))).toEqual([
      expect.objectContaining({ id: generated.id, status: 'completed', dueDate: '2026-12-12' }),
    ]);
  });

  it('can schedule a later follow-up on a record that originally had none', async () => {
    const health = await addHealth('No follow-up', { followUpDate: null });
    await updateHealth(health.id, { followUpDate: '2026-12-15' });
    expect(await tasks()).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: 'Health follow-up: No follow-up — Oak', dueDate: '2026-12-15' }),
    ]));
  });

  it('backfills only exact one-to-one associations for legacy tasks', async () => {
    const exact = await addHealth('Exact');
    const ambiguous = await addHealth('Ambiguous');
    db.prepare(`INSERT INTO tasks (
      id, user_id, title, category, due_date, status, priority, recurrence, rabbit_id, notes, created_at
    ) SELECT 'legacy-copy', user_id, title, category, due_date, status, priority, recurrence, rabbit_id, notes, created_at
      FROM tasks WHERE health_record_id = ?`).run(ambiguous.id);
    db.exec('UPDATE tasks SET health_record_id = NULL; DELETE FROM schema_migrations WHERE version = 2;');
    runMigrations(db);
    expect(db.prepare('SELECT health_record_id FROM tasks WHERE title LIKE ?').all('%Exact%'))
      .toEqual([{ health_record_id: exact.id }]);
    expect(db.prepare('SELECT health_record_id FROM tasks WHERE title LIKE ?').all('%Ambiguous%'))
      .toEqual([{ health_record_id: null }, { health_record_id: null }]);
  });
});

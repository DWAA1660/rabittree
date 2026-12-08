import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase, type DB } from './db.js';

describe('production report periods', () => {
  let db: DB;
  let api: ReturnType<typeof request>;
  let auth: string;
  let uid: string;
  const endpoint = '/api/v1/reports/production';

  beforeEach(async () => {
    db = createDatabase(':memory:');
    api = request(createApp(db));
    const registration = await api.post('/api/v1/auth/register').send({
      email: 'reports@example.test', password: 'fixture-password', ownerName: 'Fixture', rabbitryName: 'Fixture Barn',
    }).expect(201);
    auth = `Bearer ${registration.body.token}`;
    uid = registration.body.user.id;
    const rabbit = await api.post('/api/v1/rabbits').set('Authorization', auth).send({ name: 'Oak', sex: 'doe' }).expect(201);
    const insertLitter = db.prepare(`
      INSERT INTO litters (id, user_id, code, dam_id, bred_date, kindle_date, born_alive, born_dead, created_at, updated_at)
      VALUES(?, ?, ?, ?, ?, ?, ?, ?, '2026-04-01', '2026-04-01')
    `);
    insertLitter.run('early', uid, 'E', rabbit.body.id, '2026-01-10', '2026-02-01', 3, 1);
    insertLitter.run('late', uid, 'L', rabbit.body.id, '2026-02-20', '2026-03-01', 1, 0);
    insertLitter.run('unborn', uid, 'U', rabbit.body.id, '2026-02-28', null, 0, 0);
    for (const id of ['early', 'late']) {
      db.prepare(`INSERT INTO kits (id, litter_id, user_id, status, live_weight_grams, dressed_weight_grams, created_at, updated_at)
        VALUES (?, ?, ?, 'butchered', 1000, 600, '2026-04-01', '2026-04-01')`).run(`kit-${id}`, id, uid);
    }
    const insertTx = db.prepare(`INSERT INTO transactions (id, user_id, type, category, amount_cents, date, rabbit_id, created_at)
      VALUES (?, ?, ?, 'Fixture', ?, ?, ?, '2026-04-01')`);
    insertTx.run('expense', uid, 'expense', 1300, '2026-02-01', rabbit.body.id);
    insertTx.run('income', uid, 'income', 2200, '2026-02-28', rabbit.body.id);
    insertTx.run('outside', uid, 'expense', 9000, '2026-03-01', rabbit.body.id);
  });

  afterEach(() => db.close());

  it('filters by inclusive kindle or breeding date and ledger date, and compares the selected cohorts', async () => {
    const feb = await api.get(endpoint).set('Authorization', auth).query({ start: '2026-02-01', end: '2026-02-28' }).expect(200);
    expect(feb.body).toMatchObject({
      period: { start: '2026-02-01', end: '2026-02-28' },
      overview: { totalLitters: 2, totalKitsBornAlive: 3, totalKitsBornDead: 1 },
      harvest: { butcheredCount: 1, totalDressedGrams: 600 },
      breederLeaderboard: [{ totalLitters: 2, totalBornAlive: 3, netCents: 900 }],
    });
    const after = await api.get(endpoint).set('Authorization', auth).query({ start: '2026-03-01' }).expect(200);
    expect(after.body.overview.totalLitters).toBe(1);
    expect(after.body.breederLeaderboard[0].netCents).toBe(-9000);
    const all = await api.get(endpoint).set('Authorization', auth).expect(200);
    expect(all.body.overview.totalLitters).toBe(3);
    expect(all.body.harvest.butcheredCount).toBe(2);
  });

  it('rejects impossible dates, reversed ranges, and ambiguous query values', async () => {
    for (const query of ['?start=2026-02-30', '?start=2026-03-01&end=2026-02-28', '?start=2026-01-01&start=2026-02-01']) {
      await api.get(endpoint + query).set('Authorization', auth).expect(400);
    }
  });
});

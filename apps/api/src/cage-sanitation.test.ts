import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

it('uses a default cadence and atomically marks only the reviewed cages in the current account', async () => {
  const db = createDatabase(':memory:');
  try {
    const app = createApp(db);
    async function register(label: string) {
      const response = await request(app).post('/api/v1/auth/register').send({
        email: label + '@example.test', password: 'fixture-only-password',
        ownerName: label, rabbitryName: label, seedDemo: false,
      });
      expect(response.status).toBe(201);
      return 'Bearer ' + response.body.token;
    }
    const authorization = await register('clean-cages');
    const otherAuth = await register('other-cages');
    async function create(code: string, auth: string, sanitationIntervalDays?: number) {
      return request(app).post('/api/v1/barn/cages').set('Authorization', auth)
        .send({ code, sanitationIntervalDays, lastSanitizedAt: '2026-02-20' });
    }
    const first = await create('A1', authorization);
    const second = await create('A2', authorization, 7);
    const other = await create('B1', otherAuth);
    expect(first.body.sanitationIntervalDays).toBe(14);
    expect(second.body.sanitationIntervalDays).toBe(7);
    expect((await create('A3', authorization, 0)).status).toBe(400);
    const apply = (ids: string[], date: string) => request(app).post('/api/v1/barn/cages/sanitize')
      .set('Authorization', authorization).set('Idempotency-Key', globalThis.crypto.randomUUID()).send({ ids, date });
    const list = () => request(app).get('/api/v1/barn/cages').set('Authorization', authorization);
    expect((await apply([first.body.id, other.body.id], '2026-03-01')).status).toBe(404);
    expect((await list()).body.every((cage: { lastSanitizedAt: string }) => cage.lastSanitizedAt === '2026-02-20')).toBe(true);
    expect((await apply([first.body.id], '2026-02-30')).status).toBe(400);
    expect((await apply([first.body.id, first.body.id], '2026-03-01')).status).toBe(400);
    expect((await apply([first.body.id, second.body.id], '2026-03-01')).body).toEqual({ updated: 2, date: '2026-03-01' });
    expect((await apply([first.body.id], '2026-02-21')).body).toEqual({ updated: 0, date: '2026-02-21' });
    expect((await list()).body.map((cage: { lastSanitizedAt: string }) => cage.lastSanitizedAt)).toEqual(['2026-03-01', '2026-03-01']);
  } finally {
    db.close();
  }
});

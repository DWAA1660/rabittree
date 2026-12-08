import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

describe('batch kit weights', () => {
  it('validates the complete batch before writing and acknowledges a retry without doubling entries', async () => {
    const db = createDatabase(':memory:');
    try {
      const app = createApp(db);
      const signUp = await request(app).post('/api/v1/auth/register').send({
        email: 'batch@batch-fixture.test', password: 'fixturePassword123', ownerName: 'Batch fixture',
        rabbitryName: 'Fixture barn',
      }).expect(201);
      const authorization = 'Bearer ' + signUp.body.token;
      const create = await request(app).post('/api/v1/litters').set('Authorization', authorization)
        .send({ bredDate: '2027-01-01', cage: 'B-1' }).expect(201);
      const litterId = create.body.litter.id;
      const recordedAt = '2027-02-11';
      await request(app).put(`/api/v1/litters/${litterId}`).set('Authorization', authorization)
        .send({ status: 'kindled', kindleDate: '2027-02-04', bornAlive: 2, autoGenerateKits: true }).expect(200);
      const getDetail = () => request(app).get(`/api/v1/litters/${litterId}`).set('Authorization', authorization).expect(200);
      const detail = await getDetail();
      const [first, second] = detail.body.kits as Array<{ id: string }>;
      const post = () => request(app).post(`/api/v1/litters/${litterId}/batch-weights`).set('Authorization', authorization);
      await post().send({ recordedAt, entries: [{ kitId: first.id, weightGrams: 96.75 }, { kitId: 'missing_fixture', weightGrams: 97.25 }] }).expect(409);
      expect((await getDetail()).body.kits.map((item: { weights: unknown[] }) => item.weights.length)).toEqual([0, 0]);
      const valid = { recordedAt, entries: [{ kitId: first.id, weightGrams: 96.75 }, { kitId: second.id, weightGrams: 97.25 }] };
      const key = randomUUID();
      const attempt = () => post().set('Idempotency-Key', key).send(valid).expect(201);
      const accepted = await attempt();
      const repeated = await attempt();
      expect(accepted.headers['idempotency-key']).toBe(key);
      expect(repeated.body).toEqual(accepted.body);
      expect(repeated.body.loggedCount).toBe(2);
      expect((await getDetail()).body.kits.map((item: { weights: Array<{ weightGrams: number }> }) => item.weights.map((w) => w.weightGrams)))
        .toEqual([[96.75], [97.25]]);
    } finally {
      db.close();
    }
  });
});

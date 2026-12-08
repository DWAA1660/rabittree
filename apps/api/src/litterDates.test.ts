import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

it('enforces real and chronological litter dates and records an explicit historical reconciliation', async () => {
  const db = createDatabase(':memory:');
  const app = createApp(db);
  const registration = await request(app).post('/api/v1/auth/register').send({
    email: 'litter-dates@example.test', password: 'fixture-only-password',
    ownerName: 'Date Fixture', rabbitryName: 'Date Rabbitry',
  });
  expect(registration.status).toBe(201);
  const auth = `Bearer ${registration.body.token}`;
  const create = (bredDate: string) => request(app).post('/api/v1/litters').set('Authorization', auth).send({ bredDate, code: 'DATE-1' });
  expect((await create('2027-02-29')).status).toBe(400);
  const litter = await create('2028-02-29');
  expect(litter.status).toBe(201);
  const path = `/api/v1/litters/${litter.body.litter.id}`;
  const update = (body: object) => request(app).put(path).set('Authorization', auth).send(body);
  expect((await update({ kindleDate: '2028-03-29', bornAlive: 2, autoGenerateKits: true })).status).toBe(200);
  const invalid = await update({ weanDate: '2028-03-25' });
  expect(invalid.status).toBe(400);
  expect(invalid.body.fields.weanDate).toMatch(/before kindling/);
  expect((await update({ weanDate: '2028-04-31', dateCorrectionReason: 'Preserve historical paper record' })).status).toBe(400);
  const unchanged = await request(app).get(path).set('Authorization', auth);
  expect(unchanged.body.litter.weanDate).toBeNull();
  expect(unchanged.body.logs).toHaveLength(0);

  const receipt = '6f77fd23-dc67-455e-8f56-260fd40f0019';
  const correction = () => update({ weanDate: '2028-03-25', dateCorrectionReason: 'Kindling date is from a disputed paper record' })
    .set('Idempotency-Key', receipt);
  const saved = await correction();
  expect(saved.status).toBe(200);
  expect(saved.get('Idempotency-Key')).toBe(receipt);
  expect((await correction()).body).toEqual(saved.body);
  expect((await update({ notes: 'An unrelated edit remains possible' })).status).toBe(200);
  const corrected = await request(app).get(path).set('Authorization', auth);
  expect(corrected.body.litter.weanDate).toBe('2028-03-25');
  expect(corrected.body.logs).toHaveLength(1);
  expect(corrected.body.logs[0]).toMatchObject({
    title: 'Historical date correction',
    notes: expect.stringContaining('Weaning date: not recorded → 2028-03-25'),
  });
  expect(corrected.body.logs[0].notes).toContain('Kindling date is from a disputed paper record');
  db.close();
});

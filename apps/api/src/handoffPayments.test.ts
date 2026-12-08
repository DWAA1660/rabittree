import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

it('rejects invalid handoff amounts and requires deliberate credit on new amounts', async () => {
  const db = createDatabase(':memory:');
  const app = createApp(db);
  const registration = await request(app).post('/api/v1/auth/register').send({
    email: 'payment-fixture@example.test', password: 'fixture-only-password',
    ownerName: 'Payment Fixture', rabbitryName: 'Payment Rabbitry',
  });
  expect(registration.status).toBe(201);
  const auth = `Bearer ${registration.body.token}`;
  const create = (amounts: object) => request(app).post('/api/v1/deliveries/pickups').set('Authorization', auth)
    .send({ scheduledDate: '2099-01-08', contactName: 'Fixture Buyer', location: 'Fixture Meeting Place', ...amounts });
  expect((await create({ priceCents: -100 })).status).toBe(400);
  expect((await create({ priceCents: 10.5 })).status).toBe(400);
  expect((await create({ priceCents: 1000, depositCents: 1200 })).status).toBe(400);
  const created = await create({ priceCents: 1000, depositCents: 1200, allowCredit: true });
  expect(created.status).toBe(201);
  expect(created.body).toMatchObject({ priceCents: 1000, depositCents: 1200, balanceDueCents: 0 });
  const update = (amounts: object) => request(app).put(`/api/v1/deliveries/pickups/${created.body.id}`).set('Authorization', auth).send(amounts);
  expect((await update({ depositCents: 1300 })).status).toBe(400);
  expect((await update({ notes: 'Unrelated edit' })).status).toBe(200);
  expect((await update({ depositCents: 900 })).body.balanceDueCents).toBe(100);
  db.close();
});

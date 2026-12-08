import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

it('records and reverses only the latest quick inventory adjustment without duplicating offline writes', async () => {
  const db = createDatabase(':memory:');
  const app = createApp(db);
  const account = async (label: string) => {
    const result = await request(app).post('/api/v1/auth/register').send({
      email: `${label}@inventory-fixture.test`, password: 'fixture-password',
      ownerName: label, rabbitryName: `${label} Rabbitry`,
    });
    expect(result.status).toBe(201);
    return `Bearer ${result.body.token}`;
  };
  const auth = await account('Owner');
  const other = await account('Other');
  const created = await request(app).post('/api/v1/barn/inventory').set('Authorization', auth)
    .send({ name: 'Pellets', quantity: 3, unit: 'bags', lastRestockedAt: '2025-01-01' });
  expect(created.status).toBe(201);
  const path = `/api/v1/barn/inventory/${created.body.id}`;
  const change = (payload: object, receipt = randomUUID(), header = auth) => request(app).put(path)
    .set('Authorization', header).set('Idempotency-Key', receipt).send(payload);

  const receipt = randomUUID();
  const adjustment = await change({ delta: 1 }, receipt);
  expect(adjustment.status).toBe(200);
  expect(adjustment.get('Idempotency-Key')).toBe(receipt);
  expect((await change({ delta: 1 }, receipt)).body).toEqual(adjustment.body);
  expect(adjustment.body.quantity).toBe(4);
  expect(adjustment.body.lastRestockedAt).not.toBe('2025-01-01');
  expect(adjustment.body.recentAdjustments).toHaveLength(1);
  const [restock] = adjustment.body.recentAdjustments;
  expect(restock).toMatchObject({ quantityBefore: 3, quantityAfter: 4, delta: 1, reason: 'Restocked', unit: 'bags' });
  expect(Date.parse(restock.undoUntil) - Date.parse(restock.createdAt)).toBe(30_000);
  expect((await change({ undoAdjustmentId: restock.id }, randomUUID(), other)).status).toBe(404);

  const reverseReceipt = randomUUID();
  const undone = await change({ undoAdjustmentId: restock.id }, reverseReceipt);
  expect(undone.status).toBe(200);
  expect((await change({ undoAdjustmentId: restock.id }, reverseReceipt)).body).toEqual(undone.body);
  expect(undone.body).toMatchObject({ quantity: 3, lastRestockedAt: '2025-01-01' });
  expect(undone.body.recentAdjustments).toHaveLength(2);
  expect(undone.body.recentAdjustments[0]).toMatchObject({ delta: -1, reason: 'Undo: Restocked', undoOf: restock.id, undoUntil: null });
  expect((await change({ undoAdjustmentId: restock.id })).status).toBe(409);

  const used = await change({ delta: -1 });
  const [use] = used.body.recentAdjustments;
  expect(used.body).toMatchObject({ quantity: 2, lastRestockedAt: '2025-01-01' });
  expect((await change({ lastRestockedAt: '2024-08-01' })).body.recentAdjustments[0].id).toBe(use.id);
  expect((await change({ undoAdjustmentId: use.id })).body).toMatchObject({ quantity: 3, lastRestockedAt: '2024-08-01' });

  const latest = (await change({ delta: -1 })).body.recentAdjustments[0];
  db.prepare('UPDATE inventory_adjustments SET created_at = ? WHERE item_id = ?')
    .run(new Date(Date.now() - 31_000).toISOString(), created.body.id);
  expect((await change({ undoAdjustmentId: latest.id })).status).toBe(409);

  const recent = (await change({ delta: 1 })).body.recentAdjustments[0];
  const manual = await change({ quantity: 1.75, adjustmentReason: 'Measured after inventory count' });
  expect(manual.body.recentAdjustments[0]).toMatchObject({ quantityAfter: 1.75, reason: 'Measured after inventory count', undoUntil: null });
  expect((await change({ undoAdjustmentId: recent.id })).status).toBe(409);
  const list = await request(app).get('/api/v1/barn/inventory').set('Authorization', auth);
  expect(list.body[0]).toMatchObject({ quantity: 1.75, recentAdjustments: expect.any(Array) });
  expect((await request(app).get('/api/v1/barn/inventory').set('Authorization', other)).body).toEqual([]);
  db.close();
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createDatabase } from './db.js';
import { createApp } from './app.js';

describe('durable offline acknowledgements', () => {
  it('returns the original task after lost acknowledgement and restart, without creating a duplicate', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rabbit-outbox-test-'));
    const filename = path.join(dir, 'fixture.sqlite');
    const operationId = randomUUID();
    let db = createDatabase(filename);
    try {
      let app = createApp(db);
      const registration = await request(app).post('/api/v1/auth/register').send({
        email: 'outbox@rabbittree.test',
        password: 'fixturePassword123',
        ownerName: 'Offline Fixture',
        rabbitryName: 'Fixture Rabbitry',
      });
      expect(registration.status, JSON.stringify(registration.body)).toBe(201);
      const token: string = registration.body.token;
      const task = { title: 'Check feeder', dueDate: '2026-12-10' };
      const create = () => request(app).post('/api/v1/tasks')
        .set('Authorization', 'Bearer ' + token).set('Idempotency-Key', operationId);

      const original = await create().send(task);
      expect(original.status, JSON.stringify(original.body)).toBe(201);
      expect(original.headers['idempotency-key']).toBe(operationId);
      db.close();
      db = createDatabase(filename);
      app = createApp(db);
      const retry = await create().send(task);
      expect(retry.status).toBe(201);
      expect(retry.body).toEqual(original.body);
      const other = await create().send({ ...task, title: 'A different task' });
      expect(other.status).toBe(409);
      const tasks = await request(app).get('/api/v1/tasks').set('Authorization', 'Bearer ' + token);
      expect(tasks.status).toBe(200);
      expect(tasks.body.map((item: { id: string }) => item.id)).toEqual([original.body.id]);
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

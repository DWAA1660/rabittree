import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

describe('notification mark-all snapshot', () => {
  it('retries the same cutoff without marking a message that arrived afterward', async () => {
    const db = createDatabase(':memory:');
    try {
      const app = createApp(db);
      const createAccount = (name: string) => request(app).post('/api/v1/auth/register').send({
        email: name + '@rabbit-notifications.test',
        ownerName: name,
        rabbitryName: name,
        password: 'fixturePassword123',
      });
      const sender = await createAccount('sender');
      const recipient = await createAccount('recipient');
      expect(sender.status).toBe(201);
      expect(recipient.status).toBe(201);
      const senderAuth = 'Bearer ' + sender.body.token;
      const recipientAuth = 'Bearer ' + recipient.body.token;
      const send = (body: string) => request(app).post('/api/v1/community/messages').set('Authorization', senderAuth)
        .send({ recipientUserId: recipient.body.user.id, body });
      const feed = () => request(app).get('/api/v1/notifications').set('Authorization', recipientAuth);
      const first = await send('Original fixture message');
      expect(first.status).toBe(201);
      const before = await feed();
      expect(before.body.dmUnreadCount).toBe(1);
      const { readThrough } = before.body;
      expect(typeof readThrough).toBe('string');
      const mark = () => request(app).post('/api/v1/notifications/read-all').set('Authorization', recipientAuth).send({ readThrough });
      expect((await mark()).body).toEqual({ ok: true });
      const second = await send('New fixture message');
      expect(second.status).toBe(201);
      db.prepare('UPDATE direct_messages SET created_at = ? WHERE id = ?')
        .run(new Date(Date.parse(readThrough) + 1000).toISOString(), second.body.id);
      expect((await mark()).status).toBe(200);
      const after = await feed();
      expect(after.body.dmUnreadCount).toBe(1);
      expect(after.body.items[0]).toMatchObject({ body: 'New fixture message', unread: true });
    } finally {
      db.close();
    }
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

describe('Community safety', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('keeps mute private, blocks Community contact in both directions, and keeps existing messages', async () => {
    vi.stubEnv('COMMUNITY_MODERATOR_USER_IDS', '');
    const db = createDatabase(':memory:');
    try {
      const app = createApp(db);
      const register = (name: string) => request(app).post('/api/v1/auth/register').send({
        email: name + '@moderation-fixture.test', ownerName: name,
        rabbitryName: name, password: 'fixturePassword123',
      });
      const [alice, bob] = await Promise.all([register('Alice'), register('Bob')]);
      expect(alice.status).toBe(201);
      expect(bob.status).toBe(201);
      const aliceId = alice.body.user.id;
      const bobId = bob.body.user.id;
      const aliceAuth = 'Bearer ' + alice.body.token;
      const bobAuth = 'Bearer ' + bob.body.token;
      const send = (authorization: string, recipientUserId: string) => request(app).post('/api/v1/community/messages')
        .set('Authorization', authorization).send({ recipientUserId, body: 'Fixture message' });
      const preferences = (muted: boolean, blocked: boolean) =>
        request(app).put('/api/v1/community/moderation/people/' + bobId).set('Authorization', aliceAuth).send({ muted, blocked });
      const feed = () => request(app).get('/api/v1/community/posts').set('Authorization', aliceAuth);
      const inbox = () => request(app).get('/api/v1/notifications').set('Authorization', aliceAuth);

      const bobPost = await request(app).post('/api/v1/community/posts').set('Authorization', bobAuth).send({ postType: 'update', body: 'Bob fixture post' });
      expect(bobPost.status).toBe(201);
      expect((await feed()).body).toHaveLength(1);
      expect((await preferences(true, false)).status).toBe(200);
      expect((await feed()).body).toEqual([]);
      expect((await send(bobAuth, aliceId)).status).toBe(201);
      expect((await inbox()).body.dmUnreadCount).toBe(0);
      expect((await request(app).get('/api/v1/community/moderation').set('Authorization', bobAuth)).body.people).toEqual([]);
      expect((await preferences(false, true)).status).toBe(200);
      expect((await send(bobAuth, aliceId)).status).toBe(404);
      expect((await send(aliceAuth, bobId)).status).toBe(404);
      expect((await request(app).post('/api/v1/community/connect/' + aliceId).set('Authorization', bobAuth)).status).toBe(404);
      expect((await request(app).post(`/api/v1/community/posts/${bobPost.body.id}/comments`)
        .set('Authorization', aliceAuth).send({ body: 'Comment fixture' })).status).toBe(404);
      const history = await request(app).get('/api/v1/community/messages/' + bobId).set('Authorization', aliceAuth);
      expect(history.body.communicationBlocked).toBe(true);
      expect(history.body.messages).toHaveLength(1);
      expect((await preferences(false, false)).status).toBe(200);
      expect((await send(bobAuth, aliceId)).status).toBe(201);
      expect((await feed()).body).toHaveLength(1);
    } finally {
      db.close();
    }
  });

  it('stores private deduplicated reports and authorizes review by configured account IDs only', async () => {
    vi.stubEnv('COMMUNITY_MODERATOR_USER_IDS', '');
    const db = createDatabase(':memory:');
    try {
      let app = createApp(db);
      const register = (name: string) => request(app).post('/api/v1/auth/register').send({
        email: name + '@review-fixture.test', ownerName: name,
        rabbitryName: name, password: 'fixturePassword123',
      });
      const [alice, bob, moderator] = await Promise.all([register('Alice'), register('Bob'), register('Moderator')]);
      expect([alice.status, bob.status, moderator.status]).toEqual([201, 201, 201]);
      const aliceAuth = 'Bearer ' + alice.body.token;
      const bobAuth = 'Bearer ' + bob.body.token;
      const moderatorAuth = 'Bearer ' + moderator.body.token;
      const view = (token: string) => request(app).get('/api/v1/community/moderation/reports').set('Authorization', token);
      const submit = (kind: string, targetId: string) => request(app).post('/api/v1/community/reports')
        .set('Authorization', aliceAuth).send({ kind, targetId, reason: 'harassment' });
      expect((await view(moderatorAuth)).status).toBe(403);
      const post = await request(app).post('/api/v1/community/posts').set('Authorization', bobAuth).send({ postType: 'update', body: 'Public evidence fixture' });
      expect(post.status).toBe(201);
      expect((await submit('post', post.body.id)).status).toBe(202);
      expect((await submit('post', post.body.id)).status).toBe(202);
      expect((await submit('conversation', bob.body.user.id)).status).toBe(404);
      const dm = await request(app).post('/api/v1/community/messages').set('Authorization', bobAuth)
        .send({ recipientUserId: alice.body.user.id, body: 'Private message fixture' });
      expect(dm.status).toBe(201);
      expect((await submit('conversation', bob.body.user.id)).status).toBe(202);
      vi.stubEnv('COMMUNITY_MODERATOR_USER_IDS', moderator.body.user.id);
      app = createApp(db);
      expect((await view(bobAuth)).status).toBe(403);
      expect((await view(aliceAuth)).status).toBe(403);
      const queue = await view(moderatorAuth);
      expect(queue.status).toBe(200);
      expect(queue.headers['cache-control']).toContain('no-store');
      expect(queue.body).toHaveLength(2);
      expect(JSON.stringify(queue.body)).not.toContain(alice.body.user.id);
      expect(JSON.stringify(queue.body)).not.toContain('Private message fixture');
      const postReport = queue.body.find((entry: { kind: string }) => entry.kind === 'post');
      expect(postReport.evidence).toBe('Public evidence fixture');
      const review = (token: string) => request(app).put('/api/v1/community/moderation/reports/' + postReport.id).set('Authorization', token);
      expect((await review(bobAuth)).status).toBe(403);
      expect((await review(moderatorAuth)).status).toBe(200);
      expect((await view(moderatorAuth)).body).toHaveLength(1);
    } finally {
      db.close();
    }
  });
});

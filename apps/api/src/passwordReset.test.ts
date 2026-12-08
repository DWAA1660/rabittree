import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase, type DB } from './db.js';
import { digestResetToken, RESET_COOLDOWN_MS, RESET_LIFETIME_MS } from './passwordReset.js';

const auth = '/api/v1/auth';

describe('password reset', () => {
  let db: DB;
  let api: ReturnType<typeof request>;
  let time: number;
  let oldToken: string;
  const send = vi.fn(async (_message: { to: string; link: string }) => {});

  beforeEach(async () => {
    send.mockClear();
    db = createDatabase(':memory:');
    time = 1_800_000_000_000;
    api = request(createApp(db, { now: () => time, resetDelivery: { publicUrl: 'https://rabbit.example.test', send } }));
    const registration = await api.post(`${auth}/register`).send({
      email: 'owner@example.test', password: 'previous-password', ownerName: 'Fixture Owner', rabbitryName: 'Fixture Barn',
    }).expect(201);
    oldToken = registration.body.token;
  });

  afterEach(() => db.close());

  async function requestLink(email = 'owner@example.test') {
    return api.post(`${auth}/password-reset/request`).set('Origin', 'https://irrelevant.example.test')
      .send({ email }).expect('Cache-Control', 'no-store').expect(202);
  }

  function complete(token: string, password = 'updated-password') {
    return api.post(`${auth}/password-reset/complete`).send({ token, password }).expect('Cache-Control', 'no-store');
  }

  async function issuedToken(index = 0) {
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(index + 1));
    const link = new URL(send.mock.calls[index][0].link);
    expect(link.origin).toBe('https://rabbit.example.test');
    expect(link.pathname + link.search).toBe('/auth?mode=reset');
    return new URLSearchParams(link.hash.slice(1)).get('token')!;
  }

  it('avoids account disclosure, throttles repeat delivery, and persists a digest only', async () => {
    const unknown = await requestLink('other@example.test');
    const known = await requestLink(' OWNER@EXAMPLE.TEST ');
    await requestLink();
    expect(known.body).toEqual(unknown.body);
    const token = await issuedToken();
    expect(send.mock.calls[0][0].to).toBe('owner@example.test');
    expect(db.prepare('SELECT token_digest FROM password_reset_tokens').get()).toMatchObject({ token_digest: digestResetToken(token) });
  });

  it('updates credentials exactly once even with concurrent requests and revokes the old session', async () => {
    await requestLink();
    const token = await issuedToken();
    const outcomes = await Promise.all([complete(token), complete(token)]);
    expect(outcomes.map((res) => res.status).sort()).toEqual([200, 400]);
    await complete(token).expect(400);
    await api.get(`${auth}/me`).set('Authorization', `Bearer ${oldToken}`).expect(401);
    await api.post(`${auth}/login`).send({ email: 'owner@example.test', password: 'previous-password' }).expect(401);
    const session = await api.post(`${auth}/login`).send({ email: 'owner@example.test', password: 'updated-password' }).expect(200);
    const me = await api.get(`${auth}/me`).set('Authorization', `Bearer ${session.body.token}`).expect(200);
    await api.get(`${auth}/me`).set('Authorization', `Bearer ${me.body.refreshedToken}`).expect(200);
  });

  it('expires links and supersedes an earlier unused link after the cooldown', async () => {
    await requestLink();
    const first = await issuedToken();
    time += RESET_COOLDOWN_MS;
    await requestLink();
    const second = await issuedToken(1);
    expect(second).not.toBe(first);
    await complete(first).expect(400);
    await complete(second, 'short').expect(400);
    await complete(second, 'é'.repeat(37)).expect(400);
    time += RESET_LIFETIME_MS;
    await complete(second).expect(400);
    await api.get(`${auth}/me`).set('Authorization', `Bearer ${oldToken}`).expect(200);
  });

  it('does not enable email by default or disclose account existence when unavailable', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    try {
      const offline = request(createApp(db));
      const results = await Promise.all(['owner@example.test', 'other@example.test'].map((email) =>
        offline.post(`${auth}/password-reset/request`).send({ email }).expect(503)));
      expect(results[0].body).toEqual(results[1].body);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

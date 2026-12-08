import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const dir = await mkdtemp(join(tmpdir(), 'rabbittree-native-smoke-'));
const origins = ['https://localhost', 'capacitor://localhost'];
Object.assign(process.env, {
  NODE_ENV: 'production',
  DATABASE_PATH: join(dir, 'fixture.db'),
  UPLOADS_DIR: join(dir, 'uploads'),
  CORS_ORIGINS: origins.join(','),
  JWT_SECRET: randomBytes(32).toString('hex'),
});

let server;
let db;
try {
  const { createApp } = await import('../apps/api/dist/app.js');
  const { createDatabase } = await import('../apps/api/dist/db.js');
  db = createDatabase(process.env.DATABASE_PATH);
  server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const photo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aC4cAAAAASUVORK5CYII=', 'base64');

  for (const [index, origin] of origins.entries()) {
    async function request(path, status, { headers, ...options } = {}) {
      const response = await fetch(new URL(path, base), {
        redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { Origin: origin, ...headers }, ...options,
      });
      assert.equal(response.status, status, `${origin} ${path}`);
      assert.equal(response.headers.get('access-control-allow-origin'), origin, `CORS for ${path}`);
      return response;
    }

    const json = (body) => ({
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const health = await request('/api/v1/healthcheck', 200);
    assert.equal((await health.json()).status, 'ok');
    const preflight = await request('/api/v1/rabbits', 204, {
      method: 'OPTIONS',
      headers: { 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' },
    });
    assert.match(preflight.headers.get('access-control-allow-headers') || '', /\bauthorization\b/i);
    assert.match(preflight.headers.get('access-control-allow-methods') || '', /\bPOST\b/);

    const credentials = { email: `native-smoke-${index}@example.test`, password: randomBytes(24).toString('hex') };
    await request('/api/v1/auth/register', 201, json({ ...credentials, ownerName: 'Smoke test', rabbitryName: 'Fixture' }));
    const { token } = await (await request('/api/v1/auth/login', 200, json(credentials))).json();
    assert.ok(token, 'login returns a token');
    const headers = { Authorization: 'Bearer ' + token };
    const me = await (await request('/api/v1/auth/me', 200, { headers })).json();
    assert.equal(me.user.email, credentials.email);
    const body = json({ name: 'Smoke test rabbit' });
    const rabbit = await (await request('/api/v1/rabbits', 201, { ...body, headers: { ...body.headers, ...headers } })).json();
    const form = new FormData();
    form.append('photo', new Blob([photo], { type: 'image/png' }), 'fixture.png');
    const { photoUrl } = await (await request(`/api/v1/rabbits/${rabbit.id}/photo`, 200, {
      method: 'POST', headers, body: form,
    })).json();
    // Only retrieve fixture URLs from the known local origin.
    assert.match(photoUrl, /^\/uploads\/[\w.-]+\.png$/);
    const downloaded = await request(photoUrl, 200);
    assert.equal(downloaded.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), photo);
    // The app signs out by discarding its token; the API must reject the next anonymous request.
    await request('/api/v1/auth/me', 401);
    console.log(`PASS ${origin}: CORS, health, login, upload/download, anonymous session rejection`);
  }
} finally {
  if (server) await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  db?.close();
  await rm(dir, { recursive: true, force: true });
}

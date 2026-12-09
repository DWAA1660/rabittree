import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

test('Herd first load is bounded in a synthetic 4,000-animal workspace', async () => {
  const db = createDatabase(':memory:');
  try {
    const api = request(createApp(db));
    async function founder(email: string) {
      const created = await api.post('/api/v1/auth/register').send({
        email, password: 'fixture-only-password', ownerName: 'Herd paging fixture', rabbitryName: 'Fixture', seedDemo: false,
      }).expect(201);
      return { uid: created.body.user.id as string, headers: { Authorization: `Bearer ${created.body.token}` } };
    }
    const first = await founder('herd-benchmark@example.test');
    const other = await founder('herd-benchmark-other@example.test');
    const add = db.prepare(`
      INSERT INTO rabbits (id, user_id, name, tattoo, sex, breed, cage, share_token, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'buck', 'Holland Lop', ?, ?, '2026-01-01', '2026-01-01')
    `);
    db.transaction(() => {
      for (let i = 1; i <= 4000; i++) add.run(`bulk-${i}`, first.uid, `Fixture ${i}`, `TAG${i}`, `C${i}`, `token-${i}`);
      add.run('other', other.uid, 'Other workspace', 'OTHER', 'OTHER', 'token-other');
    })();

    const timeBeforeLegacy = performance.now();
    const legacy = await api.get('/api/v1/rabbits').set(first.headers).expect(200);
    const legacyMs = performance.now() - timeBeforeLegacy;
    const timeBeforePage = performance.now();
    const page = await api.get('/api/v1/rabbits/herd-page?sort=tattoo').set(first.headers).expect(200);
    const pageMs = performance.now() - timeBeforePage;
    expect(legacy.body).toHaveLength(4000);
    expect(page.body).toMatchObject({ page: 1, pages: 84, total: 4000, hasCavies: false });
    expect(page.body.items).toHaveLength(48);
    expect(page.body.items[1].tattoo).toBe('TAG2');
    expect(page.body.items[9].tattoo).toBe('TAG10');
    const pageBytes = Buffer.byteLength(page.text);
    const legacyBytes = Buffer.byteLength(legacy.text);
    expect(pageBytes).toBeLessThan(legacyBytes / 40);
    console.info(`Herd benchmark (4,000 records): legacy ${legacyBytes} bytes in ${legacyMs.toFixed(1)} ms; first page ${pageBytes} bytes in ${pageMs.toFixed(1)} ms.`);

    const next = await api.get('/api/v1/rabbits/herd-page?sort=tattoo&page=2').set(first.headers).expect(200);
    expect(next.body.items[0].tattoo).toBe('TAG49');
    const match = await api.get('/api/v1/rabbits/herd-page?q=TAG3999').set(first.headers).expect(200);
    expect(match.body.items.map((r: { tattoo: string }) => r.tattoo)).toEqual(['TAG3999']);
    const parent = await api.get('/api/v1/rabbits/herd-parent-choices').set(other.headers).expect(200);
    expect(parent.body).toEqual([{ id: 'other', name: 'Other workspace', prefix: '', tattoo: 'OTHER', status: 'active', sex: 'buck', species: 'rabbit' }]);
  } finally {
    db.close();
  }
});

import { expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

const fixture = (email: string, rabbitryName: string) => ({
  email, rabbitryName, password: 'synthetic-workspace-password', ownerName: 'Fixture owner', seedDemo: false,
});

it('preserves display names and existing URLs when the base and first alternative slug are occupied', async () => {
  const db = createDatabase(':memory:');
  const app = createApp(db);
  const register = (email: string, name: string) => request(app).post('/api/v1/auth/register').send(fixture(email, name));
  const primary = await register('primary@example.test', 'Occupied Rabbitry');
  const alternate = await register('alternate@example.test', 'Occupied Rabbitry 2');
  const next = await register('next@example.test', 'Occupied Rabbitry');
  expect([primary.status, alternate.status, next.status]).toEqual([201, 201, 201]);
  expect([primary.body.settings.slug, alternate.body.settings.slug, next.body.settings.slug]).toEqual([
    'occupied-rabbitry', 'occupied-rabbitry-2', 'occupied-rabbitry-3',
  ]);
  expect(next.body.settings.name).toBe('Occupied Rabbitry');
  const slugFor = (id: string) => db.prepare('SELECT slug FROM rabbitry_settings WHERE user_id = ?').get(id)?.slug;
  expect(slugFor(primary.body.user.id)).toBe('occupied-rabbitry');
  expect(slugFor(alternate.body.user.id)).toBe('occupied-rabbitry-2');
});

it('returns a generic error, rolls back partially initialized workspaces, and permits retry', async () => {
  const db = createDatabase(':memory:');
  const app = createApp(db);
  const body = fixture('retry@example.test', 'Retry Rabbitry');
  const register = () => request(app).post('/api/v1/auth/register').send(body);
  db.exec(`CREATE TRIGGER synthetic_setup_failure BEFORE INSERT ON breed_chain_templates
    BEGIN SELECT RAISE(ABORT, 'Synthetic setup failure'); END;`);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const failed = await register();
    expect(failed.status).toBe(500);
    expect(failed.body).toEqual({ error: 'Could not create your account. Please try again.' });
    expect(db.prepare('SELECT id FROM users WHERE email = ?').get(body.email)).toBeUndefined();
    expect(db.prepare('SELECT id FROM rabbitry_settings WHERE email = ?').get(body.email)).toBeUndefined();
  } finally {
    log.mockRestore();
    db.exec('DROP TRIGGER synthetic_setup_failure');
  }
  const retried = await register();
  expect(retried.status).toBe(201);
  expect(retried.body.settings.slug).toBe('retry-rabbitry');
  expect((await register()).status).toBe(409);
});

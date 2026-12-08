import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase, type DB } from './db.js';
import { config } from './config.js';

describe('backup preview and portable photos', () => {
  const originalUploads = config.uploadsDir;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z4E4AAAAASUVORK5CYII=', 'base64');
  let fixtures: string;
  let db: DB;
  let app: ReturnType<typeof createApp>;

  function openInstance(name: string) {
    config.uploadsDir = path.join(fixtures, name);
    db = createDatabase(':memory:');
    app = createApp(db);
  }
  beforeEach(() => {
    fixtures = fs.mkdtempSync(path.join(os.tmpdir(), 'rabbit-tree-backup-'));
    openInstance('source');
  });
  afterEach(() => {
    db.close();
    config.uploadsDir = originalUploads;
    fs.rmSync(fixtures, { recursive: true, force: true });
  });

  async function register(name: string) {
    const res = await request(app).post('/api/v1/auth/register')
      .send({ email: `${name}@example.test`, password: 'fixture-only-pass', ownerName: name, rabbitryName: name }).expect(201);
    return `Bearer ${res.body.token}`;
  }

  function upload(auth: string, segment: string, backup: object) {
    return request(app).post(`/api/v1/import/json${segment}`).set('Authorization', auth)
      .attach('backup', Buffer.from(JSON.stringify(backup)), 'fixture.json');
  }

  it('previews the import, preserves merge settings, and prevents repeats even if timestamps or ordering change', async () => {
    const destination = await register('existing');
    const second = await register('second');
    const backup = {
      format: 'rabbittree-backup-v1',
      exportedAt: 'one',
      settings: { name: 'Imported settings' },
      rabbits: [{ id: 'a', name: 'Doe', tattoo: 'D-1' }, { id: 'b', name: 'Buck' }],
      transactions: [{ id: 't', category: 'feed', type: 'expense', amount_cents: 100 }],
    };
    const firstPreview = await upload(destination, '/preview', backup).expect(200);
    expect(firstPreview.body).toMatchObject({ emptyWorkspace: true, alreadyImported: false, incomingCounts: { rabbits: 2, transactions: 1 } });
    const firstRead = await request(app).get('/api/v1/export/json').set('Authorization', destination).expect(200);
    expect(firstRead.body.rabbits).toEqual([]);
    await request(app).post('/api/v1/rabbits').set('Authorization', destination).send({ name: 'Existing Doe', tattoo: 'D-1' }).expect(201);
    const secondPreview = await upload(destination, '/preview', backup).expect(200);
    expect(secondPreview.body).toMatchObject({ emptyWorkspace: false, conflicts: { rabbits: 1 } });
    await upload(destination, '?mode=empty', backup).expect(409);
    await upload(destination, '?mode=merge', backup).expect(200);
    const reordered = { ...backup, exportedAt: 'two', rabbits: [...backup.rabbits].reverse() };
    expect((await upload(destination, '/preview', reordered).expect(200)).body.alreadyImported).toBe(true);
    await upload(destination, '?mode=merge', reordered).expect(409);
    const final = await request(app).get('/api/v1/export/json').set('Authorization', destination).expect(200);
    expect(final.body).toMatchObject({ settings: { name: 'existing' } });
    expect(final.body.rabbits).toHaveLength(3);
    expect(final.body.transactions).toHaveLength(1);
    await upload(second, '?mode=empty', backup).expect(200);
  });

  it('round-trips images and photo log links from one server to a fresh instance', async () => {
    const source = await register('source');
    const rabbit = await request(app).post('/api/v1/rabbits').set('Authorization', source).send({ name: 'Picture Rabbit' }).expect(201);
    const id = rabbit.body.id;
    const profile = await request(app).post(`/api/v1/rabbits/${id}/photo`).set('Authorization', source).attach('photo', png, 'fixture.png').expect(200);
    await request(app).post(`/api/v1/rabbits/${id}/photos`).set('Authorization', source)
      .field('caption', 'Photo log fixture').attach('photo', png, 'log.png').expect(201);
    await request(app).post('/api/v1/settings/avatar').set('Authorization', source).attach('photo', png, 'avatar.png').expect(200);
    const portable = (await request(app).get('/api/v1/export/json?media=true').set('Authorization', source).expect(200)).body;
    expect(portable).toMatchObject({ format: 'rabbittree-backup-v2', media: { missing: 0 } });
    expect(portable.media.files).toHaveLength(3);
    const records = (await request(app).get('/api/v1/export/json').set('Authorization', source).expect(200)).body;
    expect(records.media).toBeUndefined();
    db.close();
    openInstance('fresh');
    const target = await register('target');
    const recordsPreview = await upload(target, '/preview', records).expect(200);
    expect(recordsPreview.body).toMatchObject({ mediaCount: 0, missingMedia: 3, skippedPhotos: 2 });
    const preview = await upload(target, '/preview', portable).expect(200);
    expect(preview.body).toMatchObject({ emptyWorkspace: true, mediaCount: 3, incomingCounts: { rabbits: 1, rabbitPhotos: 2 } });
    expect(fs.readdirSync(config.uploadsDir)).toEqual([]);
    expect((await upload(target, '?mode=empty', portable).expect(200)).body).toMatchObject({ restoredCounts: { rabbitPhotos: 2 }, restoredMedia: 3 });
    const restored = (await request(app).get('/api/v1/export/json').set('Authorization', target).expect(200)).body;
    expect(restored.rabbits[0].id).not.toBe(id);
    expect(restored.rabbits[0].photo_url).not.toBe(profile.body.photoUrl);
    expect(restored.rabbitPhotos).toEqual(expect.arrayContaining([
      expect.objectContaining({ rabbit_id: restored.rabbits[0].id, photo_url: restored.rabbits[0].photo_url }),
      expect.objectContaining({ rabbit_id: restored.rabbits[0].id, caption: 'Photo log fixture' }),
    ]));
    for (const photoUrl of [restored.settings.avatar_url, ...restored.rabbitPhotos.map((row: { photo_url: string }) => row.photo_url)]) {
      const image = await request(app).get(photoUrl).expect('Content-Type', /image\/png/).expect(200);
      expect(image.body).toEqual(png);
    }
    await request(app).get(profile.body.photoUrl).expect(404);
  });

  it('rejects malformed portable photos and invalid database records without writing files', async () => {
    const auth = await register('invalid');
    const backup = {
      format: 'rabbittree-backup-v2',
      rabbits: [{ id: 'a', name: 'Doe', photo_url: '/uploads/fixture.png' }],
      media: { files: [{ source: '/uploads/fixture.png', data: png.toString('base64') }] },
    };
    await upload(auth, '/preview', { ...backup, media: { files: [{ ...backup.media.files[0], data: 'eA==' }] } }).expect(400);
    const invalid = { ...backup, rabbitPhotos: [{ id: 'log', rabbit_id: 'a', photo_url: '/uploads/fixture.png' }] };
    await upload(auth, '/preview', invalid).expect(400);
    await upload(auth, '?mode=empty', invalid).expect(400);
    expect(fs.readdirSync(config.uploadsDir)).toEqual([]);
    await upload(auth, '?mode=empty', backup).expect(200);
  });
});

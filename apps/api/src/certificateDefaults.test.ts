import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from './app.js';
import { config } from './config.js';
import { createDatabase } from './db.js';

it('migrates certificate defaults, validates account updates and shares them across sign-ins only for the same account', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rabbittree-certificate-settings-'));
  const databaseFile = join(directory, 'fixture.sqlite');
  const priorUploadsDir = config.uploadsDir;
  config.uploadsDir = join(directory, 'uploads');
  let db = createDatabase(databaseFile);
  const register = { email: 'certificate-a@example.test', password: 'fixture-only-password', ownerName: 'Fixture', rabbitryName: 'A Rabbitry' };
  const defaultStyle = { certificateLayoutStyle: 'classic_sheet', certificateThemeId: 'sage_rose_classic' };
  const chosen = { certificateLayoutStyle: 'modern_banner', certificateThemeId: 'royal_gold' };
  try {
    let api = request(createApp(db));
    const initial = await api.post('/api/v1/auth/register').send(register).expect(201);
    expect(initial.body.settings).toMatchObject(defaultStyle);
    const account = 'Bearer ' + initial.body.token;

    // Exercise additive startup migration with an existing account from
    // the schema before the two certificate columns were introduced.
    db.exec('ALTER TABLE rabbitry_settings DROP COLUMN certificate_layout_style');
    db.exec('ALTER TABLE rabbitry_settings DROP COLUMN certificate_theme_id');
    db.close();
    db = createDatabase(databaseFile);
    api = request(createApp(db));
    expect((await api.get('/api/v1/settings').set('Authorization', account).expect(200)).body).toMatchObject(defaultStyle);

    const updated = await api.put('/api/v1/settings').set('Authorization', account).send(chosen).expect(200);
    expect(updated.body).toMatchObject(chosen);
    await api.put('/api/v1/settings').set('Authorization', account)
      .send({ certificateLayoutStyle: 'broken', certificateThemeId: 'sage_rose_classic' }).expect(400);
    await api.put('/api/v1/settings').set('Authorization', account).send({ certificateThemeId: 4 }).expect(400);
    await api.put('/api/v1/settings').set('Authorization', account).send({ location: 'Fixture City' }).expect(200);

    const second = await api.post('/api/v1/auth/login').send({ email: register.email, password: register.password }).expect(200);
    expect(second.body.settings).toMatchObject({ ...chosen, location: 'Fixture City' });
    const me = await api.get('/api/v1/auth/me').set('Authorization', 'Bearer ' + second.body.token).expect(200);
    expect(me.body.settings).toMatchObject(chosen);
    const other = await api.post('/api/v1/auth/register')
      .send({ ...register, email: 'certificate-b@example.test', rabbitryName: 'B Rabbitry' }).expect(201);
    expect(other.body.settings).toMatchObject(defaultStyle);
  } finally {
    db.close();
    config.uploadsDir = priorUploadsDir;
    rmSync(directory, { recursive: true, force: true });
  }
});

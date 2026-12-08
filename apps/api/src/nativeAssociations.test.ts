import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createApp } from './app.js';
import { config } from './config.js';
import { createDatabase } from './db.js';

const originalAssociationDir = config.nativeAssociationDir;
const originalUploadsDir = config.uploadsDir;
let directory: string;
let db: ReturnType<typeof createDatabase>;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'rabbittree-associations-'));
  config.uploadsDir = join(directory, 'uploads');
  config.nativeAssociationDir = join(directory, '.well-known');
  mkdirSync(config.nativeAssociationDir);
  db = createDatabase(join(directory, 'fixture.db'));
});

afterEach(() => {
  db.close();
  config.nativeAssociationDir = originalAssociationDir;
  config.uploadsDir = originalUploadsDir;
  rmSync(directory, { recursive: true, force: true });
});

it('serves the two association paths as JSON without exposing the rest of the directory', async () => {
  const android = [{ relation: ['delegate_permission/common.handle_all_urls'], target: {
    namespace: 'android_app', package_name: 'com.rabbittree.app', sha256_cert_fingerprints: ['AA'],
  } }];
  const apple = { applinks: { details: [{ appIDs: ['EXAMPLE000.com.rabbittree.app'], components: [{ '/': '/p/*' }] }] } };
  const files = config.nativeAssociationDir!;
  writeFileSync(join(files, 'assetlinks.json'), JSON.stringify(android));
  writeFileSync(join(files, 'apple-app-site-association'), JSON.stringify(apple));
  writeFileSync(join(files, 'other.txt'), 'this should not be served');
  const api = request(createApp(db));
  await api.get('/.well-known/assetlinks.json').expect(200).expect('Content-Type', /application\/json/).expect(android);
  await api.get('/.well-known/apple-app-site-association').expect(200).expect('Content-Type', /application\/json/).expect(apple);
  expect((await api.get('/.well-known/other.txt')).text).not.toContain('this should not be served');
});

it('does not return SPA HTML when a known association is missing or malformed', async () => {
  const api = request(createApp(db));
  await api.get('/.well-known/assetlinks.json').expect(404);
  writeFileSync(join(config.nativeAssociationDir!, 'apple-app-site-association'), '{}');
  await api.get('/.well-known/apple-app-site-association').expect(503);
  config.nativeAssociationDir = undefined;
  await api.get('/.well-known/apple-app-site-association').expect(404);
});

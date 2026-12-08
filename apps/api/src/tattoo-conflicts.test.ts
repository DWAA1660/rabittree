import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase, type DB } from './db.js';

describe('active tattoo and ear-tag conflicts', () => {
  let db: DB;
  let api: ReturnType<typeof request>;
  let auth: string;
  let matchId: string;

  async function register(name: string) {
    const result = await api.post('/api/v1/auth/register').send({
      email: `${name}@example.test`, password: 'fixture-password', ownerName: name, rabbitryName: name,
    }).expect(201);
    return `Bearer ${result.body.token}`;
  }

  beforeEach(async () => {
    db = createDatabase(':memory:');
    api = request(createApp(db));
    auth = await register('fixture');
    const match = await create({ name: 'Oak', prefix: 'Barn', tattoo: 'AB-12' }).expect(201);
    matchId = match.body.id;
  });

  afterEach(() => db.close());

  function create(payload: Record<string, unknown>, owner = auth) {
    return api.post('/api/v1/rabbits').set('Authorization', owner).send(payload);
  }

  function update(id: string, payload: Record<string, unknown>) {
    return api.put(`/api/v1/rabbits/${id}`).set('Authorization', auth).send(payload);
  }

  function importPedigree(payload: Record<string, unknown>) {
    return api.post('/api/v1/pedigrees/import').set('Authorization', auth).send(payload);
  }

  it('warns with matching same-species in-herd data and requires an explicit override before writing', async () => {
    const payload = { name: 'Ash', tattoo: '  ａｂ-12  ' };
    const conflict = await create({ ...payload, allowDuplicateTattoo: 'true' }).expect(409);
    expect(conflict.body).toMatchObject({
      code: 'duplicate_active_tattoo', matchCount: 1,
      matches: [{ id: matchId, name: 'Barn Oak', tattoo: 'AB-12', status: 'active' }],
    });
    expect(db.prepare('SELECT COUNT(*) AS n FROM rabbits').get().n).toBe(1);
    await create({ ...payload, allowDuplicateTattoo: true }).expect(201);
    expect(db.prepare('SELECT COUNT(*) AS n FROM rabbits').get().n).toBe(2);
  });

  it('does not compare other accounts, other species, archival records, or blank identifiers', async () => {
    const other = await register('other');
    await create({ name: 'Other herd', tattoo: 'AB-12' }, other).expect(201);
    await create({ name: 'Cavy', species: 'cavy', tattoo: 'AB-12' }).expect(201);
    await create({ name: 'Archived', status: 'archived', tattoo: 'AB-12' }).expect(201);
    await create({ name: 'External', origin: 'external', tattoo: 'AB-12' }).expect(201);
    await create({ name: 'No tattoo' }).expect(201);
    const conflict = await create({ name: 'Junior', status: 'junior', tattoo: 'AB-12' }).expect(409);
    expect(conflict.body.matches.map((row: { id: string }) => row.id)).toEqual([matchId]);
  });

  it('does not block unrelated edits to an unchanged legacy duplicate, but checks reactivation, species and ID changes', async () => {
    const legacy = await create({ name: 'Legacy', tattoo: 'AB-12', allowDuplicateTattoo: true }).expect(201);
    await update(legacy.body.id, { notes: 'A separate update', tattoo: ' ab-12 ', status: 'for_sale' }).expect(200);
    await update(legacy.body.id, { status: 'archived' }).expect(200);
    await update(legacy.body.id, { status: 'active' }).expect(409);
    await update(legacy.body.id, { status: 'active', allowDuplicateTattoo: true }).expect(200);
    const cavy = await create({ name: 'Cavy', species: 'cavy', tattoo: 'AB-12' }).expect(201);
    await update(cavy.body.id, { species: 'rabbit' }).expect(409);
    await update(cavy.body.id, { species: 'rabbit', tattoo: 'CD-23' }).expect(200);
    await update(cavy.body.id, { tattoo: 'AB-12' }).expect(409);
  });

  it('warns before importing any rows, distinguishes cavy pedigrees, and checks filling a target tattoo without overwriting an existing tag', async () => {
    const pedigree = { name: 'Imported', tattoo: 'AB-12', sire: { name: 'External father', tattoo: 'AB-12' } };
    await importPedigree({ pedigree }).expect(409);
    expect(db.prepare('SELECT COUNT(*) AS n FROM rabbits').get().n).toBe(1);
    const cavyImport = await importPedigree({ pedigree, species: 'cavy' }).expect(201);
    expect(cavyImport.body).toMatchObject({ species: 'cavy', ancestorsImported: 1 });
    expect(db.prepare('SELECT species FROM rabbits WHERE id = ?').get(cavyImport.body.sireId).species).toBe('cavy');
    const target = await create({ name: 'Target' }).expect(201);
    await importPedigree({ pedigree, targetRabbitId: target.body.id }).expect(409);
    expect(db.prepare('SELECT tattoo FROM rabbits WHERE id = ?').get(target.body.id).tattoo).toBe('');
    await importPedigree({ pedigree, targetRabbitId: target.body.id, allowDuplicateTattoo: true }).expect(201);
    await importPedigree({ pedigree: { ...pedigree, tattoo: 'Different' }, targetRabbitId: target.body.id }).expect(201);
    expect(db.prepare('SELECT tattoo FROM rabbits WHERE id = ?').get(target.body.id).tattoo).toBe('AB-12');
  });
});

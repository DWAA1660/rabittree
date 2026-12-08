import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase, type DB } from './db.js';

describe('staged Herd actions', () => {
  let db: DB;
  let api: ReturnType<typeof request>;
  let auth: string;
  let oak: string;
  let ash: string;
  let outside: string;
  const base = '/api/v1/herd/batch';

  async function register(name: string) {
    const response = await api.post('/api/v1/auth/register').send({
      email: `${name}@example.test`, password: 'fixture-password', ownerName: name, rabbitryName: name,
    }).expect(201);
    return `Bearer ${response.body.token}`;
  }
  async function animal(name: string, props: Record<string, unknown> = {}, token = auth) {
    const result = await api.post('/api/v1/rabbits').set('Authorization', token).send({ name, ...props }).expect(201);
    return result.body.id as string;
  }
  function row(id: string) {
    return db.prepare('SELECT cage, status, is_public_for_sale, updated_at, notes FROM rabbits WHERE id = ?').get(id);
  }
  function preview(payload: Record<string, unknown>) {
    return api.post(`${base}/preview`).set('Authorization', auth).send(payload);
  }
  function apply(token: string, actor = auth) {
    return api.post(`${base}/apply`).set('Authorization', actor).send({ token });
  }
  function undo(token: string, actor = auth) {
    return api.post(`${base}/undo`).set('Authorization', actor).send({ token });
  }

  beforeEach(async () => {
    db = createDatabase(':memory:');
    api = request(createApp(db));
    auth = await register('batch');
    outside = await register('other');
    oak = await animal('Oak', { cage: 'A-1', tattoo: 'O-1', status: 'for_sale', isPublicForSale: true, notes: 'Original details' });
    ash = await animal('Ash', { cage: 'A-2', tattoo: 'A-2', species: 'cavy' });
  });
  afterEach(() => db.close());

  it('previews the two animals without mutating, applies one staged move and can undo it only once', async () => {
    const response = await preview({ action: 'move', cage: ' B-4 ', ids: [ash, oak] }).expect('Cache-Control', 'no-store').expect(200);
    expect(response.body.items).toMatchObject([
      { id: ash, name: 'Ash', species: 'cavy', cage: 'A-2', nextCage: 'B-4', skipReason: null },
      { id: oak, name: 'Oak', cage: 'A-1', nextCage: 'B-4', skipReason: null },
    ]);
    expect(row(oak).cage).toBe('A-1');
    await apply(response.body.token, outside).expect(409);
    const applied = await apply(response.body.token).expect(200);
    expect(applied.body.changedCount).toBe(2);
    expect(row(oak)).toMatchObject({ cage: 'B-4', is_public_for_sale: 1, notes: 'Original details' });
    await apply(response.body.token).expect(409);
    await undo(applied.body.undoToken, outside).expect(409);
    await undo(applied.body.undoToken).expect(200, { changedCount: 2 });
    expect(row(oak).cage).toBe('A-1');
    expect(row(ash).cage).toBe('A-2');
    await undo(applied.body.undoToken).expect(409);
  });

  it('archives and unlists animals without deleting records, and restores their old statuses and listings', async () => {
    const review = await preview({ action: 'archive', ids: [oak, ash] }).expect(200);
    const applied = await apply(review.body.token).expect(200);
    expect(row(oak)).toMatchObject({ cage: 'A-1', status: 'archived', is_public_for_sale: 0, notes: 'Original details' });
    expect(row(ash).status).toBe('archived');
    await undo(applied.body.undoToken).expect(200);
    expect(row(oak)).toMatchObject({ status: 'for_sale', is_public_for_sale: 1 });
    expect(row(ash)).toMatchObject({ status: 'active', is_public_for_sale: 0 });
  });

  it('rejects stale changes atomically at both apply and undo boundaries and does not leak other accounts', async () => {
    const otherAnimal = await animal('Private owner name', {}, outside);
    const hidden = await preview({ action: 'move', cage: 'B', ids: [oak, otherAnimal] }).expect(404);
    expect(JSON.stringify(hidden.body)).not.toContain('Private owner name');
    const stale = await preview({ action: 'move', cage: 'A-2', ids: [oak, ash] }).expect(200);
    expect(stale.body.items[1].skipReason).toBe('Already in this cage.');
    await api.put(`/api/v1/rabbits/${ash}`).set('Authorization', auth).send({ cage: 'D-2' }).expect(200);
    await apply(stale.body.token).expect(409);
    expect(row(oak).cage).toBe('A-1');
    const review = await preview({ action: 'move', cage: 'B-4', ids: [oak, ash] }).expect(200);
    const applied = await apply(review.body.token).expect(200);
    await api.put(`/api/v1/rabbits/${ash}`).set('Authorization', auth).send({ cage: 'B-5' }).expect(200);
    await undo(applied.body.undoToken).expect(409);
    expect(row(ash).cage).toBe('B-5');
    expect(row(oak).cage).toBe('B-4');
  });

  it('will not undo an archive into an active tattoo conflict', async () => {
    const review = await preview({ action: 'archive', ids: [oak, ash] }).expect(200);
    const applied = await apply(review.body.token).expect(200);
    await animal('New Oak', { tattoo: ' o-1 ' });
    const failed = await undo(applied.body.undoToken).expect(409);
    expect(failed.body.error).toMatch(/duplicate tattoo/);
    expect(row(oak).status).toBe('archived');
    expect(row(ash).status).toBe('archived');
  });

  it('returns only eligible cage-card selections without changing any animal', async () => {
    const fostered = await animal('Fostered', { status: 'fostered' });
    const state = row(oak);
    const review = await preview({ action: 'cards', ids: [oak, fostered] }).expect(200);
    expect(review.body.token).toBeNull();
    expect(review.body.items[0].skipReason).toBeNull();
    expect(review.body.items[1].skipReason).not.toBeNull();
    expect(row(oak)).toEqual(state);
    await preview({ action: 'move', cage: 'A-1', ids: [oak, oak] }).expect(400);
  });
});

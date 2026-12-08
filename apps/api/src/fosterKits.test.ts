import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

it('moves a kit exactly once, retains biological lineage and backs up both histories', async () => {
  const db = createDatabase(':memory:');
  const app = createApp(db);
  const account = async (label: string) => {
    const registration = await request(app).post('/api/v1/auth/register').send({
      email: `${label}@fostering.test`, password: 'fixture-password',
      ownerName: label, rabbitryName: `${label} Rabbitry`, seedDemo: false,
    });
    expect(registration.status).toBe(201);
    return `Bearer ${registration.body.token}`;
  };
  const owner = await account('owner');
  const other = await account('other');
  const restoredOwner = await account('restored');
  const rabbit = async (name: string, sex: string) => (await request(app).post('/api/v1/rabbits').set('Authorization', owner)
    .send({ name, sex, breed: 'Holland Lop' }).expect(201)).body.id;
  const sireId = await rabbit('Natal sire', 'buck');
  const damId = await rabbit('Natal dam', 'doe');
  const fosterDam = await rabbit('Foster dam', 'doe');

  const litter = async (auth: string, code: string, born: string, extra: object = {}) => {
    const created = await request(app).post('/api/v1/litters').set('Authorization', auth)
      .send({ code, bredDate: '2027-01-01', ...extra }).expect(201);
    const id = created.body.litter.id;
    await request(app).put(`/api/v1/litters/${id}`).set('Authorization', auth)
      .send({ kindleDate: born, bornAlive: 1, autoGenerateKits: true }).expect(200);
    return id;
  };
  const source = await litter(owner, 'NATAL', '2027-02-01', { sireId, damId });
  const destination = await litter(owner, 'FOSTER', '2027-02-03', { damId: fosterDam, cage: 'F-1' });
  const outsider = await litter(other, 'OUTSIDE', '2027-02-01');
  const detail = async (id: string, auth = owner) =>
    (await request(app).get(`/api/v1/litters/${id}`).set('Authorization', auth).expect(200)).body;
  const kitId = (await detail(source)).kits[0].id;
  const body = { kitId, destinationLitterId: destination, fosteredOn: '2027-02-04', notes: 'Even out feeding group', operationId: randomUUID() };
  const transfer = (changes: object = {}, auth = owner) => request(app).post(`/api/v1/litters/${source}/foster`)
    .set('Authorization', auth).send({ ...body, ...changes });

  await transfer({}, other).expect(404);
  await transfer({ destinationLitterId: outsider }).expect(404);
  await transfer({ fosteredOn: '2027-02-02' }).expect(400);
  db.exec("CREATE TRIGGER fail_foster BEFORE INSERT ON kit_foster_moves BEGIN SELECT RAISE(ABORT, 'Injected journal failure'); END;");
  await transfer().expect(500);
  db.exec('DROP TRIGGER fail_foster;');
  const unchanged = await detail(source);
  expect(unchanged.kits[0].id).toBe(kitId);
  expect(unchanged.litter.fosteredOut).toBe(0);
  expect((await detail(destination)).litter.fosteredIn).toBe(0);
  expect((await detail(destination)).logs).toHaveLength(0);

  const moved = await transfer().expect(201);
  expect((await transfer().expect(200)).body).toEqual(moved.body);
  await transfer({ operationId: randomUUID() }).expect(409);
  const before = await detail(source);
  const after = await detail(destination);
  expect(before.kits).toHaveLength(0);
  expect(before.litter).toMatchObject({ bornAlive: 1, fosteredOut: 1 });
  expect(after.litter).toMatchObject({ bornAlive: 1, fosteredIn: 1 });
  expect(after.kits).toHaveLength(2);
  expect(after.kits.find((kit: { id: string }) => kit.id === kitId)).toMatchObject({ biologicalLitterId: source, litterId: destination });
  for (const snapshot of [before, after]) {
    expect(snapshot.logs).toHaveLength(1);
    expect(snapshot.logs[0]).toMatchObject({
      notes: 'Even out feeding group', eventDate: '2027-02-04',
      fosterMove: { kitId, sourceLitterId: source, destinationLitterId: destination },
    });
  }
  await request(app).delete(`/api/v1/litters/${source}`).set('Authorization', owner).expect(409);
  await request(app).delete(`/api/v1/litters/${destination}`).set('Authorization', owner).expect(409);
  await request(app).put(`/api/v1/litters/${source}`).set('Authorization', owner)
    .send({ kindleDate: '2027-02-01', bornAlive: 1, autoGenerateKits: true }).expect(200);
  expect((await detail(source)).kits).toHaveLength(0);

  await request(app).post(`/api/v1/litters/${destination}/batch-weights`).set('Authorization', owner)
    .send({ recordedAt: '2027-02-05', entries: [{ kitId, weightGrams: 120 }] }).expect(201);
  const weighed = await detail(destination);
  expect(weighed.kits.find((kit: { id: string }) => kit.id === kitId).weights[0].ageDays).toBe(4);

  const backup = JSON.parse((await request(app).get('/api/v1/export/json').set('Authorization', owner).expect(200)).text);
  expect(backup.kitFosterMoves).toHaveLength(1);
  await request(app).post('/api/v1/import/json?mode=empty').set('Authorization', restoredOwner)
    .attach('backup', Buffer.from(JSON.stringify(backup)), 'fixture.json').expect(200);
  const restoredLitters = (await request(app).get('/api/v1/litters').set('Authorization', restoredOwner).expect(200)).body;
  const restoredSource = restoredLitters.find((entry: { code: string }) => entry.code === 'NATAL').id;
  const restoredDestination = restoredLitters.find((entry: { code: string }) => entry.code === 'FOSTER').id;
  expect(restoredSource).not.toBe(source);
  const restored = await detail(restoredDestination, restoredOwner);
  expect(restored.logs[0].fosterMove).toMatchObject({ sourceLitterId: restoredSource, destinationLitterId: restoredDestination });
  expect(restored.kits.find((kit: { id: string }) => kit.id === restored.logs[0].fosterMove.kitId).biologicalLitterId).toBe(restoredSource);

  const promoted = await request(app).post(`/api/v1/kits/${kitId}/promote`).set('Authorization', owner).send({}).expect(201);
  expect(promoted.body.rabbit).toMatchObject({ sireId, damId, litterId: source, dob: '2027-02-01', cage: 'F-1' });
  db.close();
});

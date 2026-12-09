import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

test('litter deletion confirms the current impact and preserves detached history and herd records', async () => {
  const db = createDatabase(':memory:');
  try {
    const api = request(createApp(db));
    async function register(email: string) {
      const response = await api.post('/api/v1/auth/register').send({
        email, password: 'fixture-only-password', ownerName: 'Audit breeder', rabbitryName: 'Audit rabbitry', seedDemo: false,
      }).expect(201);
      return { Authorization: `Bearer ${response.body.token}` };
    }
    const headers = await register('delete-impact@example.test');
    const otherHeaders = await register('delete-impact-other@example.test');
    const chain = await api.post('/api/v1/breed-chains').set(headers).send({
      name: 'Audit chain', steps: [{ dayOffset: 14, title: 'Audit due task', category: 'litter', notes: '' }],
    }).expect(201);
    const created = await api.post('/api/v1/litters').set(headers).send({
      code: 'AUDIT-DELETE-154', bredDate: '2027-04-01', chainTemplateId: chain.body.id,
    }).expect(201);
    const litterId = created.body.litter.id;
    const base = `/api/v1/litters/${litterId}`;
    const uid = db.prepare('SELECT user_id FROM litters WHERE id = ?').get(litterId).user_id;
    await api.put(base).set(headers).send({ kindleDate: '2027-05-02', bornAlive: 1, autoGenerateKits: true }).expect(200);
    const kit = db.prepare('SELECT id FROM kits WHERE litter_id = ?').get(litterId);
    await api.post(`/api/v1/kits/${kit.id}/weights`).set(headers).send({ weightGrams: 400, recordedAt: '2027-05-10' }).expect(201);
    const promotion = await api.post(`/api/v1/kits/${kit.id}/promote`).set(headers).send({ name: 'Promoted audit kit' }).expect(201);
    const animalId = promotion.body.rabbit.id;
    const observation = await api.post(`${base}/logs`).set(headers).send({ title: 'Audit observation' }).expect(201);
    db.prepare(`
      INSERT INTO transactions (id, user_id, type, category, amount_cents, date, litter_id, created_at)
      VALUES ('audit-ledger', ?, 'expense', 'other', 250, '2027-05-10', ?, '2027-05-10')
    `).run(uid, litterId);

    const otherLitter = await api.post('/api/v1/litters').set(headers).send({ code: 'FOSTER-NEIGHBOR', bredDate: '2027-04-01' }).expect(201);
    const otherLitterId = otherLitter.body.litter.id;
    db.prepare(`
      INSERT INTO kit_foster_moves (id, user_id, kit_id, source_litter_id, destination_litter_id, source_code,
        destination_code, kit_name, fostered_on, created_at)
      VALUES ('historical-move', ?, ?, ?, ?, 'AUDIT-DELETE-154', 'FOSTER-NEIGHBOR', 'Kit #1', '2027-05-08', '2027-05-08')
    `).run(uid, kit.id, litterId, otherLitterId);
    const third = await api.post('/api/v1/litters').set(headers).send({ code: 'FOSTER-THIRD', bredDate: '2027-04-01' }).expect(201);
    const thirdLitterId = third.body.litter.id;
    db.prepare(`
      INSERT INTO kit_foster_moves (id, user_id, kit_id, source_litter_id, destination_litter_id, source_code,
        destination_code, kit_name, fostered_on, created_at)
      VALUES ('intermediate-move', ?, ?, ?, ?, 'FOSTER-NEIGHBOR', 'FOSTER-THIRD', 'Kit #1', '2027-05-09', '2027-05-09')
    `).run(uid, kit.id, otherLitterId, thirdLitterId);
    db.prepare('UPDATE kits SET biological_litter_id = ? WHERE id = ?').run(otherLitterId, kit.id);
    const blocked = await api.get(`${base}/deletion-impact`).set(headers).expect(200);
    expect(blocked.body.blocker).toContain('fostered across litters');
    await api.delete(base).query({ preview: blocked.body.version }).set(headers).expect(409);
    db.prepare('UPDATE kits SET biological_litter_id = ? WHERE id = ?').run(litterId, kit.id);

    await api.get(`${base}/deletion-impact`).set(otherHeaders).expect(404);
    const preview = await api.get(`${base}/deletion-impact`).set(headers).expect('Cache-Control', 'no-store').expect(200);
    expect(preview.body.removed).toEqual({ kits: 1, kitWeights: 1, observationLogs: 1 });
    expect(preview.body.retained).toMatchObject({ promotedAnimals: 1, ledgerEntries: 1, fosterHistory: 2 });
    expect(preview.body.retained.tasks).toBeGreaterThan(0);
    expect(preview.body.records).toMatchObject({
      observations: ['Audit observation'], animals: ['Promoted audit kit'],
    });
    await api.put(`/api/v1/litter-logs/${observation.body.id}`).set(headers).send({ notes: 'Edited without changing title' }).expect(200);
    await api.delete(base).query({ preview: preview.body.version }).set(headers).expect(409);
    const previewBeforeKitEdit = await api.get(`${base}/deletion-impact`).set(headers).expect(200);
    await api.put(`/api/v1/kits/${kit.id}`).set(headers)
      .send({ liveWeightGrams: 1900, dressedWeightGrams: 1200, notes: 'Updated harvest record' }).expect(200);
    await api.delete(base).query({ preview: previewBeforeKitEdit.body.version }).set(headers).expect(409);
    const currentPreview = await api.get(`${base}/deletion-impact`).set(headers).expect(200);
    await api.post(`${base}/logs`).set(headers).send({ title: 'New observation after preview' }).expect(201);
    await api.delete(base).query({ preview: currentPreview.body.version }).set(headers).expect(409);
    await api.get(base).set(headers).expect(200);

    const updated = await api.get(`${base}/deletion-impact`).set(headers).expect(200);
    expect(updated.body.removed.observationLogs).toBe(2);
    const retainedTaskIds = db.prepare('SELECT id FROM tasks WHERE litter_id = ?').all(litterId);
    await api.delete(base).query({ preview: updated.body.version }).set(headers).expect(200);
    await api.get(base).set(headers).expect(404);
    expect(db.prepare('SELECT id FROM kits WHERE id = ?').get(kit.id)).toBeUndefined();
    expect(db.prepare('SELECT id FROM kit_weight_logs WHERE kit_id = ?').get(kit.id)).toBeUndefined();
    expect(db.prepare('SELECT id FROM litter_logs WHERE litter_id = ?').get(litterId)).toBeUndefined();
    for (const task of retainedTaskIds) expect(db.prepare('SELECT litter_id FROM tasks WHERE id = ?').get(task.id).litter_id).toBeNull();
    expect(db.prepare("SELECT litter_id FROM transactions WHERE id = 'audit-ledger'").get().litter_id).toBeNull();
    expect(db.prepare("SELECT kit_id, source_litter_id, destination_litter_id FROM kit_foster_moves WHERE id = 'historical-move'").get())
      .toMatchObject({ kit_id: null, source_litter_id: null, destination_litter_id: otherLitterId });
    expect(db.prepare("SELECT kit_id, source_litter_id, destination_litter_id FROM kit_foster_moves WHERE id = 'intermediate-move'").get())
      .toMatchObject({ kit_id: null, source_litter_id: otherLitterId, destination_litter_id: thirdLitterId });
    expect(db.prepare('SELECT name FROM rabbits WHERE id = ?').get(animalId)?.name).toBe('Promoted audit kit');
    expect(db.prepare('SELECT weight_grams FROM weight_logs WHERE rabbit_id = ?').get(animalId)?.weight_grams).toBe(400);
  } finally {
    db.close();
  }
});

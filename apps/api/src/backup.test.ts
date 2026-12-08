import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase, type DB } from './db.js';

describe('JSON backup and restore', () => {
  let db: DB;
  let app: ReturnType<typeof createApp>;
  const timestamp = '2026-01-17T12:00:00.000Z';
  const date = timestamp.slice(0, 10);

  beforeEach(() => {
    db = createDatabase(':memory:');
    app = createApp(db);
  });
  afterEach(() => db.close());

  async function register(name: string) {
    const result = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: `${name}@example.test`, password: 'fixture-only-pass', ownerName: name, rabbitryName: name, prefix: name });
    expect(result.status).toBe(201);
    return { userId: result.body.user.id as string, auth: `Bearer ${result.body.token}`, settings: result.body.settings };
  }

  async function exportBackup(auth: string) {
    const response = await request(app).get('/api/v1/export/json').set('Authorization', auth).expect(200);
    expect(response.body.format).toBe('rabbittree-backup-v1');
    return response.body;
  }

  function insert(table: string, row: Record<string, string | number | null>) {
    const names = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...Object.values(row));
  }

  it('round-trips every exported record family while remapping ownership and links', async () => {
    const source = await register('source');
    const destination = await register('destination');
    const uid = source.userId;
    db.prepare("UPDATE rabbitry_settings SET weight_unit = 'g', species_mode = 'both', phone = 'fixture-number' WHERE user_id = ?").run(uid);
    db.prepare('UPDATE breed_chain_templates SET is_default = 0 WHERE user_id = ?').run(uid);
    insert('breed_chain_templates', {
      id: 'custom-chain', user_id: uid, name: 'Custom program', is_default: 1, steps_json: '[]', created_at: timestamp,
    });
    insert('rabbits', {
      id: 'parent', user_id: uid, name: 'Parent', share_token: 'original-parent-token', created_at: timestamp, updated_at: timestamp,
    });
    insert('litters', {
      id: 'litter', user_id: uid, code: 'L-FIXTURE', sire_id: 'parent', bred_date: date, chain_template_id: 'custom-chain',
      created_at: timestamp, updated_at: timestamp, species: 'cavy',
    });
    insert('rabbits', {
      id: 'offspring', user_id: uid, name: 'Offspring', sire_id: 'parent', litter_id: 'litter',
      is_pedigree_public: 0, breeder_name: 'Original line', daily_pellet_oz: 1.75, species: 'cavy',
      share_token: 'original-offspring-token', created_at: timestamp, updated_at: timestamp,
    });
    insert('weight_logs', { id: 'rabbit-weight', rabbit_id: 'offspring', weight_grams: 820, recorded_at: date });
    insert('kits', { id: 'kit', user_id: uid, litter_id: 'litter', promoted_rabbit_id: 'offspring', name: 'Kit', created_at: timestamp, updated_at: timestamp });
    insert('kit_weight_logs', { id: 'kit-weight', kit_id: 'kit', weight_grams: 400, age_days: 5, recorded_at: date });
    insert('tasks', { id: 'task', user_id: uid, title: 'Follow up', due_date: date, rabbit_id: 'offspring', litter_id: 'litter', created_at: timestamp });
    insert('health_records', { id: 'health', user_id: uid, rabbit_id: 'offspring', record_type: 'note', title: 'Health observation', date, created_at: timestamp });
    insert('show_records', { id: 'show', user_id: uid, rabbit_id: 'parent', show_name: 'Fixture show', show_date: date, created_at: timestamp });
    insert('contacts', { id: 'contact', user_id: uid, name: 'Fixture contact', created_at: timestamp });
    insert('transactions', { id: 'transaction', user_id: uid, type: 'income', category: 'Other', amount_cents: 1000, date,
      rabbit_id: 'offspring', litter_id: 'litter', contact_id: 'contact', created_at: timestamp });

    const backup = await exportBackup(source.auth);
    const restored = await request(app).post('/api/v1/import/json').set('Authorization', destination.auth).send(backup).expect(200);
    expect(restored.body.restoredCounts).toMatchObject({
      rabbits: 2, litters: 1, transactions: 1, weightLogs: 1, breedChainTemplates: backup.breedChainTemplates.length,
      kits: 1, kitWeightLogs: 1, tasks: 1, healthRecords: 1, showRecords: 1, contacts: 1,
    });

    const output = await exportBackup(destination.auth);
    const parent = output.rabbits.find((row: any) => row.name === 'Parent');
    const offspring = output.rabbits.find((row: any) => row.name === 'Offspring');
    const [litter] = output.litters;
    const [kit] = output.kits;
    const [contact] = output.contacts;
    const chain = output.breedChainTemplates.find((row: any) => row.is_default === 1);
    expect(chain).toMatchObject({ name: 'Custom program', user_id: destination.userId });
    expect(output.breedChainTemplates.filter((row: any) => row.is_default === 1)).toHaveLength(1);
    expect(parent.id).not.toBe('parent');
    expect(offspring.share_token).not.toBe('original-offspring-token');
    expect(offspring).toMatchObject({
      user_id: destination.userId, sire_id: parent.id, litter_id: litter.id, species: 'cavy', is_pedigree_public: 0,
      breeder_name: 'Original line', daily_pellet_oz: 1.75, created_at: timestamp,
    });
    expect(litter).toMatchObject({ sire_id: parent.id, chain_template_id: chain.id, species: 'cavy' });
    expect(kit).toMatchObject({ litter_id: litter.id, promoted_rabbit_id: offspring.id });
    expect(output.weightLogs).toMatchObject([{ rabbit_id: offspring.id, weight_grams: 820 }]);
    expect(output.kitWeightLogs).toMatchObject([{ kit_id: kit.id, weight_grams: 400, age_days: 5 }]);
    expect(output.tasks).toMatchObject([{ rabbit_id: offspring.id, litter_id: litter.id, title: 'Follow up' }]);
    expect(output.healthRecords).toMatchObject([{ rabbit_id: offspring.id, title: 'Health observation' }]);
    expect(output.showRecords).toMatchObject([{ rabbit_id: parent.id, show_name: 'Fixture show' }]);
    expect(output.transactions).toMatchObject([{ rabbit_id: offspring.id, litter_id: litter.id, contact_id: contact.id, amount_cents: 1000 }]);
    expect(output.settings).toMatchObject({
      user_id: destination.userId, slug: destination.settings.slug, calendar_token: destination.settings.calendarToken,
      weight_unit: 'g', species_mode: 'both', phone: 'fixture-number',
    });
    expect(output.settings.calendar_token).not.toBe(backup.settings.calendar_token);
    expect((await exportBackup(source.auth)).rabbits).toEqual(backup.rabbits);
  });

  it('remaps a health follow-up link when the task-link schema is available', async () => {
    if (!db.prepare('PRAGMA table_info(tasks)').all().some((column) => column.name === 'health_record_id')) {
      db.exec('ALTER TABLE tasks ADD COLUMN health_record_id TEXT REFERENCES health_records(id) ON DELETE SET NULL');
    }
    const destination = await register('linked');
    await request(app).post('/api/v1/import/json').set('Authorization', destination.auth).send({
      format: 'rabbittree-backup-v1',
      rabbits: [{ id: 'rabbit', name: 'Patient' }],
      healthRecords: [{ id: 'old-health', rabbit_id: 'rabbit', title: 'Post-visit observation', record_type: 'note', date, created_at: timestamp }],
      tasks: [{ id: 'old-task', rabbit_id: 'rabbit', health_record_id: 'old-health', title: 'Recheck', due_date: date, created_at: timestamp }],
    }).expect(200);
    const output = await exportBackup(destination.auth);
    expect(output.tasks).toMatchObject([{ health_record_id: output.healthRecords[0].id }]);
    expect(output.healthRecords[0].id).not.toBe('old-health');
  });

  it('accepts old sparse v1 backups and does not resolve their references against existing records', async () => {
    const destination = await register('legacy');
    insert('rabbits', { id: 'existing', user_id: destination.userId, name: 'Existing', share_token: 'existing-token', created_at: timestamp, updated_at: timestamp });
    const backup = {
      format: 'rabbittree-backup-v1',
      rabbits: [{ id: 'old', name: 'Legacy', sire_id: 'existing' }],
      litters: [{ id: 'old', code: 'L-OLD', bred_date: date, sire_id: 'old' }],
      transactions: [{ id: 'old', date, rabbit_id: 'old', litter_id: 'old' }],
    };
    await request(app).post('/api/v1/import/json').set('Authorization', destination.auth).send(backup).expect(200);
    const output = await exportBackup(destination.auth);
    const imported = output.rabbits.find((row: any) => row.name === 'Legacy');
    expect(imported.sire_id).toBeNull();
    expect(output.transactions).toMatchObject([{ rabbit_id: imported.id, litter_id: output.litters[0].id, amount_cents: 0 }]);
    expect(output.litters[0].id).not.toBe(imported.id);
  });

  it('keeps the destination unchanged when a required relationship or record is invalid', async () => {
    const destination = await register('invalid');
    const before = await exportBackup(destination.auth);
    const backup = {
      format: 'rabbittree-backup-v1',
      rabbits: [{ id: 'valid-rabbit', name: 'Should not persist' }],
      weightLogs: [{ id: 'orphan', rabbit_id: 'missing', weight_grams: 100, recorded_at: date }],
    };
    await request(app).post('/api/v1/import/json').set('Authorization', destination.auth).send(backup).expect(400);
    await request(app).post('/api/v1/import/json').set('Authorization', destination.auth)
      .send({ ...backup, weightLogs: [], contacts: [{ id: 'missing-name' }] }).expect(400);
    const after = await exportBackup(destination.auth);
    expect(after).toEqual({ ...before, exportedAt: after.exportedAt });
  });
});

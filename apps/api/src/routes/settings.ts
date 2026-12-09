import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { addDays, DEFAULT_BREED_CHAINS, isPedigreeLayoutStyle, isPedigreeThemeId, localDateKey } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { config } from '../config.js';
import { newId, newToken, requireAuth, slugify, type AuthRequest } from '../auth.js';
import { mapLitter, mapSettings, mapTask } from '../mappers.js';
import { BACKUP_UPLOAD_LIMIT, InvalidBackup, exportBackupMedia, prepareBackupMedia } from '../backupMedia.js';

function resolveTimeZone(value: unknown): string | null | undefined {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^[A-Za-z][A-Za-z0-9_+/-]{0,99}$/.test(value)) return undefined;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

function csvEscape(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

type BackupRow = Record<string, unknown>;
type BackupValue = string | number | boolean | null;

const BACKUP_TABLES = {
  breedChainTemplates: {
    table: 'breed_chain_templates', prefix: 'chain', owner: true,
    fields: 'name description is_default steps_json created_at',
  },
  rabbits: {
    table: 'rabbits', prefix: 'rab', owner: true,
    fields: 'prefix name tattoo registration_number gc_number sex breed variety genotype dob acquired_date weight_grams cage status origin price_cents is_public_for_sale is_pedigree_public photo_url notes created_at updated_at breeder_name route_meet_miles daily_pellet_oz species',
  },
  rabbitPhotos: {
    table: 'rabbit_photos', prefix: 'rph', owner: true,
    fields: 'photo_url taken_date age_label tag caption created_at',
  },
  litters: {
    table: 'litters', prefix: 'lit', owner: true,
    fields: 'code sire_name_snapshot dam_name_snapshot breed bred_date fall_offs palpation_date palpation_result expected_due_date kindle_date wean_date cage born_alive born_dead fostered_in fostered_out status notes created_at updated_at species',
  },
  weightLogs: {
    table: 'weight_logs', prefix: 'wgt', owner: false,
    fields: 'weight_grams recorded_at notes',
  },
  kits: {
    table: 'kits', prefix: 'kit', owner: true,
    fields: 'name tattoo sex variety genotype status current_weight_grams live_weight_grams dressed_weight_grams sale_price_cents notes created_at updated_at',
  },
  kitFosterMoves: {
    table: 'kit_foster_moves', prefix: 'fmove', owner: true,
    fields: 'source_code destination_code kit_name fostered_on notes created_at',
  },
  kitWeightLogs: {
    table: 'kit_weight_logs', prefix: 'kwt', owner: false,
    fields: 'weight_grams age_days recorded_at notes',
  },
  tasks: {
    table: 'tasks', prefix: 'tsk', owner: true,
    fields: 'title category due_date status priority recurrence notes completed_at created_at',
  },
  healthRecords: {
    table: 'health_records', prefix: 'hlt', owner: true,
    fields: 'record_type title date medication dosage withdrawal_days follow_up_date cost_cents notes created_at',
  },
  showRecords: {
    table: 'show_records', prefix: 'shw', owner: true,
    fields: 'show_name show_date location judge rabbit_class placement rabbits_in_class exhibitors_in_class won_leg leg_number remarks created_at',
  },
  contacts: {
    table: 'contacts', prefix: 'con', owner: true,
    fields: 'name rabbitry_name contact_type email phone location notes created_at',
  },
  transactions: {
    table: 'transactions', prefix: 'txn', owner: true,
    fields: 'type category amount_cents date description created_at health_expense_history',
  },
} as const;

type BackupSection = keyof typeof BACKUP_TABLES;
const BACKUP_SECTIONS = Object.keys(BACKUP_TABLES) as BackupSection[];
const BACKUP_SETTINGS = 'name prefix arba_number owner_name email phone location location_lat location_lon website bio avatar_url cover_url weight_unit currency species_mode max_route_meet_miles';

type RestoreMode = 'merge' | 'empty' | 'legacy';

class RestoreConflict extends Error {}
class StaleBackupPreview extends RestoreConflict {
  constructor() { super('This workspace changed since the backup was previewed. No records were added. Refresh the preview to continue.'); }
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!isBackupRow(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]));
}

function orderedRows(rows: BackupRow[]): BackupRow[] {
  return [...rows].sort((a, b) => a.id === b.id ? 0 : (a.id as string) < (b.id as string) ? -1 : 1);
}

function mediaReferences(settings: BackupRow | undefined, rabbits: BackupRow[], photos: BackupRow[]) {
  return [settings?.avatar_url, settings?.cover_url, ...rabbits.map((row) => row.photo_url), ...photos.map((row) => row.photo_url)];
}

function isSeedTemplate(row: BackupRow) {
  return DEFAULT_BREED_CHAINS.some((template) => template.name === row.name
    && template.description === row.description && JSON.stringify(template.steps) === row.steps_json);
}

const linkFields: Partial<Record<BackupSection, string>> = {
  rabbits: 'sire_id dam_id litter_id', rabbitPhotos: 'rabbit_id', litters: 'sire_id dam_id chain_template_id',
  weightLogs: 'rabbit_id', kits: 'litter_id biological_litter_id promoted_rabbit_id', kitWeightLogs: 'kit_id',
  kitFosterMoves: 'kit_id source_litter_id destination_litter_id',
  tasks: 'rabbit_id litter_id health_record_id', healthRecords: 'rabbit_id', showRecords: 'rabbit_id',
  transactions: 'rabbit_id litter_id contact_id health_record_id',
};

const conflictFields: Record<BackupSection, string[]> = {
  rabbits: ['tattoo', 'registration_number'], rabbitPhotos: [], litters: ['code'], weightLogs: [], kits: [],
  kitFosterMoves: [], kitWeightLogs: [], breedChainTemplates: ['name'], tasks: [], healthRecords: [], showRecords: [],
  contacts: ['email'], transactions: ['type', 'category', 'date', 'amount_cents', 'description'],
};

function isBackupRow(value: unknown): value is BackupRow {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function backupFields(row: BackupRow, allowList: string): Record<string, BackupValue> {
  const output: Record<string, BackupValue> = {};
  for (const field of allowList.split(' ')) {
    if (!Object.hasOwn(row, field)) continue;
    const value = row[field];
    if (value !== null && typeof value !== 'string' && typeof value !== 'boolean' && !(typeof value === 'number' && Number.isFinite(value))) {
      throw new InvalidBackup(`Invalid value for ${field}`);
    }
    output[field] = value;
  }
  return output;
}

function restoreBackup(db: DB, userId: string, backup: BackupRow, mode: RestoreMode, previewOnly = false, expectedRevision?: string) {
  const previewRollback = new Error('Backup preview rollback');
  const rows = new Map<BackupSection, BackupRow[]>();
  const newIds = new Map<BackupSection, Map<string, string>>();
  for (const section of BACKUP_SECTIONS) {
    const entries = backup[section] === undefined ? [] : backup[section];
    if (!Array.isArray(entries)) throw new InvalidBackup(`Invalid ${section} section`);
    const ids = new Map<string, string>();
    for (const row of entries) {
      if (!isBackupRow(row) || typeof row.id !== 'string' || !row.id || ids.has(row.id)) {
        throw new InvalidBackup(`Invalid or duplicate record ID in ${section}`);
      }
      backupFields(row, BACKUP_TABLES[section].fields);
      ids.set(row.id, newId(BACKUP_TABLES[section].prefix));
    }
    rows.set(section, entries);
    newIds.set(section, ids);
  }

  if (backup.settings != null && !isBackupRow(backup.settings)) throw new InvalidBackup('Invalid settings section');
  const now = new Date().toISOString();
  const settings = isBackupRow(backup.settings) ? backupFields(backup.settings, BACKUP_SETTINGS) : {};
  if (isBackupRow(backup.settings) && Object.hasOwn(backup.settings, 'time_zone')) {
    const zone = resolveTimeZone(backup.settings.time_zone);
    if (zone === undefined) throw new InvalidBackup('Invalid workspace time zone');
    settings.time_zone = zone;
  }
  if (isBackupRow(backup.settings)) {
    const { certificate_layout_style: layout, certificate_theme_id: theme } = backup.settings;
    if (layout !== undefined) {
      if (!isPedigreeLayoutStyle(layout)) throw new InvalidBackup('Invalid default certificate layout');
      settings.certificate_layout_style = layout;
    }
    if (theme !== undefined) {
      if (!isPedigreeThemeId(theme)) throw new InvalidBackup('Invalid default certificate theme');
      settings.certificate_theme_id = theme;
    }
  }

  const media = prepareBackupMedia(config.uploadsDir, backup.media, mediaReferences(
    isBackupRow(backup.settings) ? backup.settings : undefined, rows.get('rabbits')!, rows.get('rabbitPhotos')!,
  ));
  const fingerprint = createHash('sha256').update(JSON.stringify(canonicalize({
    settings,
    ...Object.fromEntries(BACKUP_SECTIONS.map((section) => [section, orderedRows(rows.get(section)!).map((row) => ({
      id: row.id,
      ...backupFields(row, BACKUP_TABLES[section].fields),
      ...(linkFields[section] ? backupFields(row, linkFields[section]) : {}),
    }))])),
  }))).digest('hex');
  for (const field of ['avatar_url', 'cover_url']) {
    if (Object.hasOwn(settings, field)) settings[field] = media.resolve(settings[field]);
  }
  const count = (section: BackupSection) => rows.get(section)!.length;
  const skippedPhotos = rows.get('rabbitPhotos')!.filter((row) => !media.resolve(row.photo_url)).length;
  const incomingCounts = Object.fromEntries(BACKUP_SECTIONS.map((section) => [section, count(section)]));
  const existingCounts: Record<string, number> = {};
  const conflicts: Record<string, number> = {};
  let emptyWorkspace = true;
  let alreadyImported = false;
  let skippedSeedTemplates = 0;
  let savedMedia = 0;
  let workspaceRevision: string | undefined;

  function mapped(section: BackupSection, id: unknown, required = false): string | null {
    const value = typeof id === 'string' ? newIds.get(section)?.get(id) : undefined;
    if (!value && required) throw new InvalidBackup(`A record refers to a missing entry in ${section}`);
    if (id != null && typeof id !== 'string') throw new InvalidBackup(`Invalid reference to ${section}`);
    // Old backups can refer to deleted or excluded records. Never resolve an old ID against
    // the destination account; surviving relationships are mapped only within this import.
    return value ?? null;
  }

  const restore = db.transaction(() => {
    alreadyImported = Boolean(db.prepare('SELECT 1 FROM backup_imports WHERE user_id = ? AND fingerprint = ?').get(userId, fingerprint));
    const workspaceHash = previewOnly || expectedRevision ? createHash('sha256') : undefined;
    if (workspaceHash) {
      const fields = BACKUP_SETTINGS.replaceAll(' ', ', ') + ', time_zone, certificate_layout_style, certificate_theme_id';
      const currentSettings = db.prepare(`SELECT ${fields} FROM rabbitry_settings WHERE user_id = ?`).get(userId);
      workspaceHash.update(JSON.stringify(canonicalize([userId, fingerprint, alreadyImported, currentSettings])));
    }
    const seedTemplates = new Map<BackupRow, BackupRow>();
    for (const section of BACKUP_SECTIONS) {
      const spec = BACKUP_TABLES[section];
      const fields = conflictFields[section];
      const details = section === 'breedChainTemplates' ? ['description', 'steps_json'] : [];
      const revisionFields = workspaceHash ? [...spec.fields.split(' '), ...(linkFields[section]?.split(' ') ?? [])] : [];
      const columnNames = ['id', ...new Set([...fields, ...details, ...revisionFields])];
      const current = spec.owner
        ? db.prepare(`SELECT ${columnNames.join(', ')} FROM ${spec.table} WHERE user_id = ? ORDER BY id`).all(userId)
        : section === 'weightLogs'
          ? db.prepare(`SELECT ${columnNames.map((column) => 'w.' + column).join(', ')} FROM weight_logs w JOIN rabbits r ON r.id = w.rabbit_id WHERE r.user_id = ? ORDER BY w.id`).all(userId)
          : db.prepare(`SELECT ${columnNames.map((column) => 'w.' + column).join(', ')} FROM kit_weight_logs w JOIN kits k ON k.id = w.kit_id WHERE k.user_id = ? ORDER BY w.id`).all(userId);
      if (workspaceHash) {
        workspaceHash.update(`\n${section}:${current.length}\n`);
        for (const row of current) workspaceHash.update(JSON.stringify(canonicalize(row)) + '\n');
      }
      existingCounts[section] = current.length;
      if (current.some((record) => section !== 'breedChainTemplates' || !isSeedTemplate(record))) emptyWorkspace = false;
      if (section === 'breedChainTemplates' && mode !== 'legacy') {
        const available = current.filter(isSeedTemplate);
        for (const row of rows.get(section)!) {
          if (!isSeedTemplate(row)) continue;
          const index = available.findIndex((record) => record.name === row.name && record.steps_json === row.steps_json);
          if (index >= 0) {
            const [seed] = available.splice(index, 1);
            seedTemplates.set(row, seed);
            newIds.get(section)!.set(row.id as string, seed.id as string);
          }
        }
        skippedSeedTemplates = seedTemplates.size;
      }
      if (previewOnly) {
        const currentIds = new Set(current.map((row) => row.id));
        const key = (row: BackupRow) => JSON.stringify(fields.map((field) => row[field] ?? ''));
        const qualifies = (row: BackupRow) => (section === 'rabbits' ? [] : fields).some((field) => row[field] != null && row[field] !== '');
        const knownKeys = new Set(current.filter(qualifies).map(key));
        const knownRabbitKeys = fields.map((field) => new Set(current.map((row) => row[field]).filter(Boolean)));
        const matched = rows.get(section)!.filter((row) => !seedTemplates.has(row) && (currentIds.has(row.id)
          || (section === 'rabbits' ? fields.some((field, index) => knownRabbitKeys[index].has(row[field])) : qualifies(row) && knownKeys.has(key(row))))).length;
        if (matched) conflicts[section] = matched;
      }
    }
    workspaceRevision = workspaceHash?.digest('hex');
    if (expectedRevision && expectedRevision !== workspaceRevision) throw new StaleBackupPreview();
    if (alreadyImported && previewOnly) throw previewRollback;
    if (alreadyImported) throw new RestoreConflict('This backup was already restored to this workspace. No records were added.');
    if (mode === 'empty' && !emptyWorkspace) throw new RestoreConflict('This workspace already contains records. Choose merge instead.');

    const applyingSettings = mode !== 'merge' || (previewOnly && emptyWorkspace);
    const statements = new Map<string, ReturnType<DB['prepare']>>();
    function insert(section: BackupSection, row: BackupRow, overrides: Record<string, BackupValue> = {}) {
      const spec = BACKUP_TABLES[section];
      const fields = {
        ...backupFields(row, spec.fields),
        ...overrides,
        id: mapped(section, row.id, true)!,
        ...(spec.owner ? { user_id: userId } : {}),
      };
      const columns = Object.keys(fields);
      // Identifiers come only from the fixed schema above; all backup values are bound.
      const sql = `INSERT INTO ${spec.table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
      let statement = statements.get(sql);
      if (!statement) {
        statement = db.prepare(sql);
        statements.set(sql, statement);
      }
      statement.run(...Object.values(fields));
    }

    const restoredDefaults = rows.get('breedChainTemplates')!.filter((row) => row.is_default === 1 || row.is_default === true);
    if (restoredDefaults.length && applyingSettings) {
      db.prepare('UPDATE breed_chain_templates SET is_default = 0 WHERE user_id = ?').run(userId);
    }
    for (const row of rows.get('breedChainTemplates')!) {
      const seed = seedTemplates.get(row);
      const isDefault = applyingSettings && row === restoredDefaults[0];
      if (!seed) insert('breedChainTemplates', row, { is_default: isDefault ? 1 : 0 });
      else if (isDefault) db.prepare('UPDATE breed_chain_templates SET is_default = 1 WHERE id = ? AND user_id = ?').run(seed.id, userId);
    }

    // Parent IDs require existing rabbits; insert all rabbits before wiring up their pedigree.
    for (const row of rows.get('rabbits')!) {
      insert('rabbits', row, {
        name: (row.name as string | undefined) || 'Rabbit',
        created_at: (row.created_at as string | undefined) || now,
        updated_at: (row.updated_at as string | undefined) || now,
        share_token: newToken(),
        photo_url: media.resolve(row.photo_url),
      });
    }
    for (const row of rows.get('litters')!) {
      insert('litters', row, {
        code: (row.code as string | undefined) || 'L-RESTORED',
        bred_date: (row.bred_date as string | undefined) || now.slice(0, 10),
        created_at: (row.created_at as string | undefined) || now,
        updated_at: (row.updated_at as string | undefined) || now,
        sire_id: mapped('rabbits', row.sire_id),
        dam_id: mapped('rabbits', row.dam_id),
        chain_template_id: mapped('breedChainTemplates', row.chain_template_id),
      });
    }

    const linkRabbit = db.prepare('UPDATE rabbits SET sire_id = ?, dam_id = ?, litter_id = ? WHERE id = ? AND user_id = ?');
    for (const row of rows.get('rabbits')!) {
      linkRabbit.run(mapped('rabbits', row.sire_id), mapped('rabbits', row.dam_id), mapped('litters', row.litter_id), mapped('rabbits', row.id, true), userId);
    }

    for (const row of rows.get('rabbitPhotos')!) {
      const rabbitId = mapped('rabbits', row.rabbit_id, true);
      const photoUrl = media.resolve(row.photo_url);
      if (photoUrl) insert('rabbitPhotos', row, { rabbit_id: rabbitId, photo_url: photoUrl });
    }

    for (const row of rows.get('weightLogs')!) insert('weightLogs', row, { rabbit_id: mapped('rabbits', row.rabbit_id, true) });
    for (const row of rows.get('kits')!) {
      insert('kits', row, {
        litter_id: mapped('litters', row.litter_id, true),
        biological_litter_id: mapped('litters', row.biological_litter_id, Boolean(row.biological_litter_id)),
        promoted_rabbit_id: mapped('rabbits', row.promoted_rabbit_id),
      });
    }
    for (const row of rows.get('kitFosterMoves')!) {
      insert('kitFosterMoves', row, {
        kit_id: mapped('kits', row.kit_id),
        source_litter_id: mapped('litters', row.source_litter_id),
        destination_litter_id: mapped('litters', row.destination_litter_id),
      });
    }
    for (const row of rows.get('kitWeightLogs')!) insert('kitWeightLogs', row, { kit_id: mapped('kits', row.kit_id, true) });
    for (const section of ['healthRecords', 'showRecords'] as const) {
      for (const row of rows.get(section)!) insert(section, row, { rabbit_id: mapped('rabbits', row.rabbit_id, true) });
    }
    const taskLinksHealthRecord = db.prepare('PRAGMA table_info(tasks)').all().some((column) => column.name === 'health_record_id');
    for (const row of rows.get('tasks')!) {
      insert('tasks', row, {
        rabbit_id: mapped('rabbits', row.rabbit_id),
        litter_id: mapped('litters', row.litter_id),
        ...(taskLinksHealthRecord ? { health_record_id: mapped('healthRecords', row.health_record_id) } : {}),
      });
    }
    for (const row of rows.get('contacts')!) insert('contacts', row);
    for (const row of rows.get('transactions')!) {
      insert('transactions', row, {
        type: (row.type as string | undefined) || 'expense',
        category: (row.category as string | undefined) || 'Other',
        amount_cents: (row.amount_cents as number | undefined) ?? 0,
        date: (row.date as string | undefined) || now.slice(0, 10),
        created_at: (row.created_at as string | undefined) || now,
        rabbit_id: mapped('rabbits', row.rabbit_id),
        litter_id: mapped('litters', row.litter_id),
        contact_id: mapped('contacts', row.contact_id),
        health_record_id: mapped('healthRecords', row.health_record_id),
      });
    }

    const settingsColumns = Object.keys(settings);
    if (settingsColumns.length && applyingSettings) {
      // Leave account identity, public slug/visibility, and calendar credential unchanged.
      db.prepare(`UPDATE rabbitry_settings SET ${settingsColumns.map((column) => `${column} = ?`).join(', ')}, updated_at = ? WHERE user_id = ?`)
        .run(...Object.values(settings), now, userId);
    }
    if (previewOnly) throw previewRollback;
    db.prepare('INSERT INTO backup_imports (user_id, fingerprint, imported_at) VALUES (?, ?, ?)').run(userId, fingerprint, now);
    savedMedia = media.save(mediaReferences(applyingSettings && isBackupRow(backup.settings) ? backup.settings : undefined,
      rows.get('rabbits')!, rows.get('rabbitPhotos')!));
  });
  try {
    restore();
  } catch (error) {
    media.cleanup();
    if (error !== previewRollback) throw error;
  }

  return {
    ...(previewOnly ? {
      preview: { fingerprint, workspaceRevision, incomingCounts, existingCounts, conflicts, emptyWorkspace, alreadyImported,
        mediaCount: media.count, missingMedia: media.missing, skippedPhotos, skippedSeedTemplates },
    } : {}),
    restoredRabbits: count('rabbits'),
    restoredLitters: count('litters'),
    restoredTransactions: count('transactions'),
    restoredCounts: { ...incomingCounts, rabbitPhotos: count('rabbitPhotos') - skippedPhotos,
      breedChainTemplates: count('breedChainTemplates') - skippedSeedTemplates },
    restoredMedia: savedMedia,
    missingMedia: media.missing,
  };
}

export function createSettingsRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  fs.mkdirSync(config.uploadsDir, { recursive: true });
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, config.uploadsDir),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
        cb(null, `${newId('prof')}${ext}`);
      },
    }),
    limits: { fileSize: 8 * 1024 * 1024 },
  });

  router.post('/settings/avatar', upload.any(), (req: AuthRequest, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) || [];
    const uploaded = req.file || files[0];
    if (!uploaded) {
      res.status(400).json({ error: 'Profile photo file is required' });
      return;
    }
    const avatarUrl = `/uploads/${uploaded.filename}`;
    db.prepare('UPDATE rabbitry_settings SET avatar_url = ?, updated_at = ? WHERE user_id = ?')
      .run(avatarUrl, new Date().toISOString(), req.userId);
    const updated = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId);
    res.json(mapSettings(updated));
  });

  router.post('/settings/cover', upload.any(), (req: AuthRequest, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) || [];
    const uploaded = req.file || files[0];
    if (!uploaded) {
      res.status(400).json({ error: 'Cover banner file is required' });
      return;
    }
    const coverUrl = `/uploads/${uploaded.filename}`;
    db.prepare('UPDATE rabbitry_settings SET cover_url = ?, updated_at = ? WHERE user_id = ?')
      .run(coverUrl, new Date().toISOString(), req.userId);
    const updated = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId);
    res.json(mapSettings(updated));
  });

  // Removing a profile image detaches the current setting; don't remove a file
  // that may still be referenced by history or a backup.
  for (const [kind, column] of [['avatar', 'avatar_url'], ['cover', 'cover_url']] as const) {
    router.delete(`/settings/${kind}`, (req: AuthRequest, res) => {
      const result = db.prepare(`UPDATE rabbitry_settings SET ${column} = NULL, updated_at = ? WHERE user_id = ?`)
        .run(new Date().toISOString(), req.userId);
      if (!result.changes) {
        res.status(404).json({ error: 'Settings not found' });
        return;
      }
      res.json(mapSettings(db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId)));
    });
  }

  router.get('/settings', (req: AuthRequest, res) => {
    const row = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId);
    if (!row) {
      res.status(404).json({ error: 'Settings not found' });
      return;
    }
    res.json(mapSettings(row));
  });

  router.post('/settings/calendar-feed/rotate', (req: AuthRequest, res) => {
    res.set('Cache-Control', 'no-store');
    const expected = req.body?.expectedToken;
    if (typeof expected !== 'string' || !expected || expected.length > 128) {
      res.status(400).json({ error: 'Review the current calendar link before rotating it.' });
      return;
    }
    const calendarToken = newToken();
    const result = db.prepare(`
      UPDATE rabbitry_settings SET calendar_token = ?, updated_at = ?
      WHERE user_id = ? AND calendar_token = ?
    `).run(calendarToken, new Date().toISOString(), req.userId, expected);
    if (result.changes !== 1) {
      res.status(409).json({ error: 'The calendar link changed. Refresh it before rotating again.' });
      return;
    }
    res.json({ calendarToken });
  });

  router.put('/settings/start-view', (req: AuthRequest, res) => {
    const preference = req.body?.workspaceStartView;
    if (preference !== 'barn' && preference !== 'shopping' && preference !== 'transport') {
      res.status(400).json({ error: 'Choose Rabbitry overview, Shopping workspace, or Transporter dashboard.' });
      return;
    }
    const result = db.prepare('UPDATE rabbitry_settings SET workspace_start_view = ?, updated_at = ? WHERE user_id = ?')
      .run(preference, new Date().toISOString(), req.userId);
    if (!result.changes) {
      res.status(404).json({ error: 'Settings not found' });
      return;
    }
    res.json(mapSettings(db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId)));
  });

  router.put('/settings', (req: AuthRequest, res) => {
    const current = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId) as any;
    if (!current) {
      res.status(404).json({ error: 'Settings not found' });
      return;
    }

    const body = req.body || {};
    const nextSlug = body.slug ? slugify(String(body.slug)) : current.slug;
    if (nextSlug !== current.slug) {
      const clash = db
        .prepare('SELECT id FROM rabbitry_settings WHERE slug = ? AND user_id != ?')
        .get(nextSlug, req.userId);
      if (clash) {
        res.status(409).json({ error: 'That public rabbitry URL slug is already taken' });
        return;
      }
    }

    const nextLocationLat =
      body.locationLat !== undefined
        ? body.locationLat === null || body.locationLat === ''
          ? null
          : Number.isFinite(Number(body.locationLat))
            ? Number(body.locationLat)
            : null
        : current.location_lat;
    const nextLocationLon =
      body.locationLon !== undefined
        ? body.locationLon === null || body.locationLon === ''
          ? null
          : Number.isFinite(Number(body.locationLon))
            ? Number(body.locationLon)
            : null
        : current.location_lon;
    const nextMaxRouteMeetMiles =
      body.maxRouteMeetMiles !== undefined && body.maxRouteMeetMiles !== null && body.maxRouteMeetMiles !== ''
        ? Math.max(0, Math.min(2000, Math.round(Number(body.maxRouteMeetMiles))))
        : current.max_route_meet_miles ?? 50;

    const nextSpeciesMode =
      body.speciesMode === 'rabbits' || body.speciesMode === 'cavies' || body.speciesMode === 'both'
        ? body.speciesMode
        : (current.species_mode || 'rabbits');

    if (body.certificateLayoutStyle !== undefined && !isPedigreeLayoutStyle(body.certificateLayoutStyle)) {
      res.status(400).json({ error: 'Choose a supported default certificate layout.' });
      return;
    }
    if (body.certificateThemeId !== undefined && !isPedigreeThemeId(body.certificateThemeId)) {
      res.status(400).json({ error: 'Choose a supported default certificate theme.' });
      return;
    }

    const nextTimeZone = body.timeZone === undefined ? current.time_zone : resolveTimeZone(body.timeZone);
    if (nextTimeZone === undefined && body.timeZone !== undefined) {
      res.status(400).json({ error: 'Enter a valid time zone such as America/Denver, or leave it blank to use your device.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE rabbitry_settings SET
        name = ?, slug = ?, species_mode = ?, prefix = ?, arba_number = ?, owner_name = ?,
        email = ?, phone = ?, location = ?, location_lat = ?, location_lon = ?,
        max_route_meet_miles = ?, website = ?, bio = ?,
        weight_unit = ?, currency = ?, time_zone = ?, public_profile_enabled = ?, updated_at = ?,
        certificate_layout_style = ?, certificate_theme_id = ?
      WHERE user_id = ?
    `).run(
      body.name ?? current.name,
      nextSlug,
      nextSpeciesMode,
      body.prefix ?? current.prefix,
      body.arbaNumber ?? current.arba_number,
      body.ownerName ?? current.owner_name,
      body.email ?? current.email,
      body.phone ?? current.phone,
      body.location ?? current.location,
      nextLocationLat,
      nextLocationLon,
      nextMaxRouteMeetMiles,
      body.website ?? current.website,
      body.bio ?? current.bio,
      body.weightUnit ?? current.weight_unit,
      body.currency ?? current.currency,
      nextTimeZone ?? null,
      body.publicProfileEnabled === undefined ? current.public_profile_enabled : body.publicProfileEnabled ? 1 : 0,
      now,
      body.certificateLayoutStyle ?? current.certificate_layout_style,
      body.certificateThemeId ?? current.certificate_theme_id,
      req.userId
    );

    // Ensure the ARBA Cavy Breed Chain template exists if user enables cavies
    if (nextSpeciesMode === 'cavies' || nextSpeciesMode === 'both') {
      const hasCavyChain = db
        .prepare("SELECT id FROM breed_chain_templates WHERE user_id = ? AND LOWER(name) LIKE '%cavy%' LIMIT 1")
        .get(req.userId);
      if (!hasCavyChain) {
        const cavyTemplate = DEFAULT_BREED_CHAINS.find((c) => c.name.toLowerCase().includes('cavy'));
        if (cavyTemplate) {
          db.prepare(
            `INSERT INTO breed_chain_templates (id, user_id, name, description, is_default, steps_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(
            newId('chn'),
            req.userId,
            cavyTemplate.name,
            cavyTemplate.description,
            nextSpeciesMode === 'cavies' ? 1 : 0,
            JSON.stringify(cavyTemplate.steps),
            now
          );
        }
      }
    }

    const updated = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId);
    res.json(mapSettings(updated));
  });

  router.get('/dashboard', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const rawDate = req.get('X-RabbitTree-Local-Date');
    const requestedDate = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? new Date(`${rawDate}T00:00:00Z`) : null;
    const workspace = db.prepare('SELECT time_zone FROM rabbitry_settings WHERE user_id = ?').get(uid) as { time_zone?: string } | undefined;
    const zone = resolveTimeZone(workspace?.time_zone);
    const clientDate = requestedDate && Number.isFinite(requestedDate.getTime()) && requestedDate.toISOString().slice(0, 10) === rawDate
      ? rawDate
      : new Date().toISOString().slice(0, 10);
    const today = zone ? localDateKey(new Date(), zone) : clientDate;
    res.vary('X-RabbitTree-Local-Date');
    const in14Days = addDays(today, 14);
    const monthStart = `${today.slice(0, 7)}-01`;

    const counts = db.prepare(`
      SELECT
        SUM(CASE WHEN origin != 'external' AND status IN ('active', 'junior', 'for_sale') THEN 1 ELSE 0 END) as activeRabbits,
        SUM(CASE WHEN origin != 'external' AND status IN ('active', 'junior', 'for_sale') AND sex = 'buck' THEN 1 ELSE 0 END) as activeBucks,
        SUM(CASE WHEN origin != 'external' AND status IN ('active', 'junior', 'for_sale') AND sex = 'doe' THEN 1 ELSE 0 END) as activeDoes,
        SUM(CASE WHEN status = 'for_sale' THEN 1 ELSE 0 END) as forSaleCount
      FROM rabbits WHERE user_id = ?
    `).get(uid) as any;

    const activeLittersCount = (db.prepare(`
      SELECT COUNT(*) as c FROM litters WHERE user_id = ? AND status IN ('bred', 'palpated', 'kindled')
    `).get(uid) as any).c;

    const growingKitsCount = (db.prepare(`
      SELECT COUNT(*) as c FROM kits WHERE user_id = ? AND status IN ('growing', 'for_sale')
    `).get(uid) as any).c;

    const overdueTasksCount = (db.prepare(`
      SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND status = 'pending' AND due_date < ?
    `).get(uid, today) as any).c;

    const dueTodayTasksCount = (db.prepare(`
      SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND status = 'pending' AND due_date = ?
    `).get(uid, today) as any).c;

    const financeTotals = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) as totalIncomeCents,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) as totalExpenseCents,
        COALESCE(SUM(CASE WHEN type = 'income' AND date >= ? THEN amount_cents ELSE 0 END), 0) as monthIncomeCents,
        COALESCE(SUM(CASE WHEN type = 'expense' AND date >= ? THEN amount_cents ELSE 0 END), 0) as monthExpenseCents
      FROM transactions WHERE user_id = ?
    `).get(monthStart, monthStart, uid) as any;

    const totalLegs = (db.prepare(`
      SELECT COUNT(*) as c FROM show_records WHERE user_id = ? AND won_leg = 1
    `).get(uid) as any).c;

    const lowStockCount = (db.prepare(`
      SELECT COUNT(*) as c FROM inventory_items WHERE user_id = ? AND quantity <= reorder_level
    `).get(uid) as any).c;

    const upcomingTasks = db.prepare(`
      SELECT t.*, r.name as rabbit_name, r.species as rabbit_species, l.code as litter_code, l.species as litter_species
      FROM tasks t
      LEFT JOIN rabbits r ON r.id = t.rabbit_id
      LEFT JOIN litters l ON l.id = t.litter_id
      WHERE t.user_id = ? AND t.status = 'pending' AND t.due_date <= ?
      ORDER BY t.due_date ASC, t.priority DESC
      LIMIT 12
    `).all(uid, in14Days).map(mapTask);

    const activeLitters = db.prepare(`
      SELECT l.*,
        (SELECT COUNT(*) FROM kits k WHERE k.litter_id = l.id) as kits_count,
        (SELECT COUNT(*) FROM kits k WHERE k.litter_id = l.id AND k.status != 'died') as alive_count
      FROM litters l
      WHERE l.user_id = ? AND l.status IN ('bred', 'palpated', 'kindled')
      ORDER BY COALESCE(l.expected_due_date, l.bred_date) ASC
      LIMIT 6
    `).all(uid).map(mapLitter);

    // Active meat withdrawal alerts
    const withdrawalAlerts = db.prepare(`
      SELECT h.*, r.name as rabbit_name, r.tattoo as rabbit_tattoo
      FROM health_records h
      JOIN rabbits r ON r.id = h.rabbit_id
      WHERE h.user_id = ? AND h.withdrawal_days IS NOT NULL AND h.withdrawal_days > 0
      ORDER BY h.date DESC
      LIMIT 20
    `).all(uid).filter((row: any) => addDays(row.date, row.withdrawal_days) >= today).map((row: any) => ({
      id: row.id,
      rabbitId: row.rabbit_id,
      rabbitName: row.rabbit_name,
      rabbitTattoo: row.rabbit_tattoo,
      medication: row.medication || row.title,
      clearDate: addDays(row.date, row.withdrawal_days),
    }));

    res.json({
      kpis: {
        activeRabbits: Number(counts.activeRabbits || 0),
        activeBucks: Number(counts.activeBucks || 0),
        activeDoes: Number(counts.activeDoes || 0),
        forSaleCount: Number(counts.forSaleCount || 0),
        activeLitters: Number(activeLittersCount || 0),
        growingKits: Number(growingKitsCount || 0),
        overdueTasks: Number(overdueTasksCount || 0),
        dueTodayTasks: Number(dueTodayTasksCount || 0),
        totalLegs: Number(totalLegs || 0),
        lowStockCount: Number(lowStockCount || 0),
        totalIncomeCents: Number(financeTotals.totalIncomeCents || 0),
        totalExpenseCents: Number(financeTotals.totalExpenseCents || 0),
        monthIncomeCents: Number(financeTotals.monthIncomeCents || 0),
        monthExpenseCents: Number(financeTotals.monthExpenseCents || 0),
      },
      upcomingTasks,
      activeLitters,
      withdrawalAlerts,
    });
  });

  // JSON records export; the portable variant additionally carries local image bytes.
  router.get('/export/json', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const portable = req.query.media === 'true';
    const backup = {
      format: portable ? 'rabbittree-backup-v2' : 'rabbittree-backup-v1',
      exportedAt: new Date().toISOString(),
      settings: db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(uid),
      rabbits: db.prepare('SELECT * FROM rabbits WHERE user_id = ?').all(uid),
      rabbitPhotos: db.prepare('SELECT p.* FROM rabbit_photos p JOIN rabbits r ON r.id = p.rabbit_id WHERE p.user_id = ? AND r.user_id = ?').all(uid, uid),
      weightLogs: db.prepare('SELECT w.* FROM weight_logs w JOIN rabbits r ON r.id = w.rabbit_id WHERE r.user_id = ?').all(uid),
      litters: db.prepare('SELECT * FROM litters WHERE user_id = ?').all(uid),
      kits: db.prepare('SELECT * FROM kits WHERE user_id = ?').all(uid),
      kitFosterMoves: db.prepare('SELECT * FROM kit_foster_moves WHERE user_id = ?').all(uid),
      kitWeightLogs: db.prepare('SELECT w.* FROM kit_weight_logs w JOIN kits k ON k.id = w.kit_id WHERE k.user_id = ?').all(uid),
      breedChainTemplates: db.prepare('SELECT * FROM breed_chain_templates WHERE user_id = ?').all(uid),
      tasks: db.prepare('SELECT * FROM tasks WHERE user_id = ?').all(uid),
      healthRecords: db.prepare('SELECT * FROM health_records WHERE user_id = ?').all(uid),
      showRecords: db.prepare('SELECT * FROM show_records WHERE user_id = ?').all(uid),
      contacts: db.prepare('SELECT * FROM contacts WHERE user_id = ?').all(uid),
      transactions: db.prepare('SELECT * FROM transactions WHERE user_id = ?').all(uid),
    };
    try {
      const media = portable ? exportBackupMedia(config.uploadsDir, mediaReferences(backup.settings, backup.rabbits, backup.rabbitPhotos)) : undefined;
      const data = JSON.stringify({ ...backup, media }, null, portable ? undefined : 2);
      if (Buffer.byteLength(data) > BACKUP_UPLOAD_LIMIT) throw new InvalidBackup('The backup is larger than the 50 MB restore limit.');
      const kind = portable ? 'portable' : 'records';
      res.setHeader('Cache-Control', 'no-store');
      res.type('application/json');
      res.setHeader('Content-Disposition', `attachment; filename="rabbittree-${kind}-${new Date().toISOString().slice(0, 10)}.json"`);
      res.send(data);
    } catch (error) {
      if (!(error instanceof InvalidBackup)) throw error;
      res.status(413).json({ error: error.message });
    }
  });

  // Multipart uploads bypass the ordinary 5 MB JSON body cap without changing other routes.
  const uploadBackup = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: BACKUP_UPLOAD_LIMIT, files: 1, fields: 0, parts: 2 },
  }).single('backup');
  const readBackup: RequestHandler = (req, res, next) => {
    if (!req.is('multipart/form-data')) { next(); return; }
    uploadBackup(req, res, (error) => {
      if (error) {
        res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: 'Upload a single JSON backup file up to 50 MB.' });
        return;
      }
      try {
        if (!req.file) throw new InvalidBackup('Choose a JSON backup file.');
        req.body = JSON.parse(req.file.buffer.toString('utf8'));
      } catch {
        res.status(400).json({ error: 'Choose a valid JSON backup file.' });
        return;
      }
      next();
    });
  };
  function handleBackup(previewOnly: boolean): RequestHandler {
    return (req: AuthRequest, res) => {
      const backup: unknown = req.body;
      const mode = previewOnly ? 'merge' : req.query.mode ?? 'legacy';
      if (!isBackupRow(backup) || (backup.format !== 'rabbittree-backup-v1' && backup.format !== 'rabbittree-backup-v2')
        || (backup.format === 'rabbittree-backup-v2' && backup.media === undefined)
        || (mode !== 'merge' && mode !== 'empty' && mode !== 'legacy')) {
        res.status(400).json({ error: 'Invalid RabbitTree JSON backup format or restore mode.' });
        return;
      }
      const revision = previewOnly ? undefined : req.query.previewRevision;
      if (revision !== undefined && (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision))) {
        res.status(400).json({ error: 'Refresh the backup preview before restoring.' });
        return;
      }
      try {
        const result = restoreBackup(db, req.userId!, backup, mode, previewOnly, revision);
        res.json(previewOnly ? result.preview : { ok: true, ...result });
      } catch (error) {
        if (error instanceof StaleBackupPreview || (revision && error instanceof Error && 'errcode' in error &&
            typeof error.errcode === 'number' && (error.errcode & 0xff) === 5)) {
          res.status(409).json({ error: new StaleBackupPreview().message, code: 'STALE_BACKUP_PREVIEW' });
        } else if (error instanceof RestoreConflict) {
          res.status(409).json({ error: error.message });
        } else if (error instanceof InvalidBackup || (error instanceof Error && 'errcode' in error && typeof error.errcode === 'number' && (error.errcode & 0xff) === 19)) {
          res.status(400).json({ error: error instanceof InvalidBackup ? error.message : 'The backup contains invalid records. Nothing was restored.' });
        } else {
          throw error;
        }
      }
    };
  }
  router.post('/import/json/preview', readBackup, handleBackup(true));
  router.post('/import/json', readBackup, handleBackup(false));

  // CSV exports for Rabbits, Litters, Transactions
  router.get('/export/csv/:entity', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const entity = req.params.entity;
    let headers: string[] = [];
    let rows: any[] = [];

    if (entity === 'rabbits') {
      rows = db.prepare('SELECT prefix, name, tattoo, registration_number, gc_number, sex, breed, variety, genotype, dob, weight_grams, cage, status, origin, price_cents, notes FROM rabbits WHERE user_id = ? ORDER BY name ASC').all(uid);
      headers = ['prefix', 'name', 'tattoo', 'registration_number', 'gc_number', 'sex', 'breed', 'variety', 'genotype', 'dob', 'weight_grams', 'cage', 'status', 'origin', 'price_cents', 'notes'];
    } else if (entity === 'litters') {
      rows = db.prepare('SELECT code, sire_name_snapshot, dam_name_snapshot, breed, bred_date, expected_due_date, kindle_date, wean_date, cage, born_alive, born_dead, status, notes FROM litters WHERE user_id = ? ORDER BY bred_date DESC').all(uid);
      headers = ['code', 'sire_name_snapshot', 'dam_name_snapshot', 'breed', 'bred_date', 'expected_due_date', 'kindle_date', 'wean_date', 'cage', 'born_alive', 'born_dead', 'status', 'notes'];
    } else if (entity === 'transactions') {
      rows = db.prepare('SELECT date, type, category, amount_cents, description FROM transactions WHERE user_id = ? ORDER BY date DESC').all(uid);
      headers = ['date', 'type', 'category', 'amount_cents', 'description'];
    } else {
      res.status(400).json({ error: 'Unsupported CSV export entity' });
      return;
    }

    const lines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(',')),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="rabbittree-${entity}.csv"`);
    res.send(lines.join('\n'));
  });

  return router;
}

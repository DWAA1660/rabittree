import { createHash } from 'node:crypto';
import { Router } from 'express';
import { addDays, checkLitterDates, LITTER_DATE_FIELDS, LITTER_DATE_LABELS, localDateKey, type LitterDates, type LitterLog, kitUpdateSchema, litterCreateSchema, litterUpdateSchema, lookupCavyVariety, lookupRabbitVariety, type BreedChainStep } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { newId, newToken, requireAuth, type AuthRequest } from '../auth.js';
import { mapKit, mapKitWeight, mapLitter, mapRabbit } from '../mappers.js';

function kitAgeDays(recordedAt: string, biologicalBirth: string | null | undefined): number | null {
  if (!biologicalBirth) return null;
  const elapsed = new Date(recordedAt).getTime() - new Date(biologicalBirth).getTime();
  return Number.isFinite(elapsed) ? Math.max(0, Math.round(elapsed / 86400000)) : null;
}

export function createLittersRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  // List all litters
  router.get('/litters', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const status = req.query.status ? String(req.query.status) : 'all';

    const where =
      status === 'palpated'
        ? "WHERE l.user_id = ? AND (l.status = 'palpated' OR l.palpation_result IN ('positive', 'negative'))"
        : status !== 'all'
          ? 'WHERE l.user_id = ? AND l.status = ?'
          : 'WHERE l.user_id = ?';
    const params = status !== 'all' && status !== 'palpated' ? [uid, status] : [uid];

    const rows = db.prepare(`
      SELECT l.*,
        (SELECT COUNT(*) FROM kits k WHERE k.litter_id = l.id) as kits_count,
        (SELECT COUNT(*) FROM kits k WHERE k.litter_id = l.id AND k.status != 'died') as alive_count
      FROM litters l
      ${where}
      ORDER BY l.bred_date DESC
    `).all(...params);

    res.json(rows.map(mapLitter));
  });

  // Create a new breeding / litter AND auto-generate Breed Chain tasks!
  router.post('/litters', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const parsed = litterCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid litter data', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const { invalid } = checkLitterDates(d);
    if (invalid.bredDate) {
      res.status(400).json({ error: invalid.bredDate });
      return;
    }
    const now = new Date().toISOString();
    const id = newId('lit');

    const sire = d.sireId ? (db.prepare('SELECT * FROM rabbits WHERE id = ? AND user_id = ?').get(d.sireId, uid) as any) : null;
    const dam = d.damId ? (db.prepare('SELECT * FROM rabbits WHERE id = ? AND user_id = ?').get(d.damId, uid) as any) : null;
    const userSettings = db.prepare('SELECT species_mode FROM rabbitry_settings WHERE user_id = ?').get(uid) as any;

    const species: 'rabbit' | 'cavy' =
      d.species ||
      (dam?.species === 'cavy' || sire?.species === 'cavy'
        ? 'cavy'
        : userSettings?.species_mode === 'cavies'
          ? 'cavy'
          : 'rabbit');

    const sireName = sire ? `${sire.prefix ? `${sire.prefix} ` : ''}${sire.name}` : d.sireNameSnapshot;
    const damName = dam ? `${dam.prefix ? `${dam.prefix} ` : ''}${dam.name}` : d.damNameSnapshot;
    const breed = d.breed || dam?.breed || sire?.breed || '';
    const cage = d.cage || dam?.cage || '';

    // Auto-generate litter code if blank (e.g. L-2026-03)
    let code = d.code.trim();
    if (!code) {
      const year = d.bredDate.slice(0, 4);
      const countRow = db.prepare('SELECT COUNT(*) as c FROM litters WHERE user_id = ?').get(uid) as { c: number };
      code = `L-${year}-${String(countRow.c + 1).padStart(2, '0')}`;
    }

    // Species-accurate gestation: Cavies = 68 days (check day 35), Rabbits = 31 days (palpate day 14)
    const gestationDays = species === 'cavy' ? 68 : 31;
    const checkDay = species === 'cavy' ? 35 : 14;
    const expectedDueDate = addDays(d.bredDate, gestationDays);
    const palpationDate = addDays(d.bredDate, checkDay);

    // Resolve Breed Chain template (auto-select Cavy chain for cavies when omitted!)
    let template: any = null;
    if (d.chainTemplateId && d.chainTemplateId !== 'none') {
      template = db
        .prepare('SELECT * FROM breed_chain_templates WHERE id = ? AND user_id = ?')
        .get(d.chainTemplateId, uid);
    } else if (d.chainTemplateId !== 'none') {
      if (species === 'cavy') {
        template = db
          .prepare("SELECT * FROM breed_chain_templates WHERE user_id = ? AND LOWER(name) LIKE '%cavy%' LIMIT 1")
          .get(uid);
      }
      if (!template) {
        template = db
          .prepare('SELECT * FROM breed_chain_templates WHERE user_id = ? AND is_default = 1 LIMIT 1')
          .get(uid);
      }
    }

    db.prepare(`
      INSERT INTO litters (
        id, user_id, code, species, sire_id, dam_id, sire_name_snapshot, dam_name_snapshot,
        breed, bred_date, fall_offs, palpation_date, palpation_result, expected_due_date,
        cage, status, chain_template_id, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, 'bred', ?, ?, ?, ?)
    `).run(
      id, uid, code, species, d.sireId || null, d.damId || null, sireName, damName,
      breed, d.bredDate, d.fallOffs, palpationDate, expectedDueDate,
      cage, template?.id || null, d.notes, now, now
    );

    const createdTasks: string[] = [];
    if (template) {
      const steps: BreedChainStep[] = JSON.parse(template.steps_json || '[]');
      const checkDup = db.prepare(
        'SELECT 1 FROM tasks WHERE user_id = ? AND litter_id = ? AND title = ? AND due_date = ? LIMIT 1'
      );
      const insertTask = db.prepare(`
        INSERT INTO tasks (
          id, user_id, title, category, due_date, status, priority, recurrence,
          rabbit_id, litter_id, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, 'pending', ?, 'none', ?, ?, ?, ?)
      `);

      for (const step of steps) {
        const dueDate = addDays(d.bredDate, step.dayOffset);
        const label = damName ? `${step.title} — ${damName} (${code})` : `${step.title} (${code})`;
        // Prevent duplicate breed chain tasks
        if (checkDup.get(uid, id, label, dueDate)) continue;
        const taskId = newId('tsk');
        const priority =
          step.dayOffset === 28 || step.dayOffset === 31 || step.dayOffset === 68 || step.dayOffset === 89
            ? 'high'
            : 'normal';
        insertTask.run(
          taskId, uid, label, step.category || 'breeding', dueDate, priority,
          d.damId || null, id, step.notes || '', now
        );
        createdTasks.push(taskId);
      }
    }

    const row = db.prepare('SELECT * FROM litters WHERE id = ?').get(id);
    res.status(201).json({ litter: mapLitter(row), generatedTasksCount: createdTasks.length });
  });

  // Get single litter with all kits & kit weights
  router.get('/litters/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const row = db.prepare('SELECT * FROM litters WHERE id = ? AND user_id = ?').get(req.params.id, uid);
    if (!row) {
      res.status(404).json({ error: 'Litter not found' });
      return;
    }

    const litter = mapLitter(row);
    const kitRows = db.prepare('SELECT * FROM kits WHERE litter_id = ? AND user_id = ? ORDER BY created_at ASC').all(litter.id, uid);
    const kits = kitRows.map((kr: any) => {
      const k = mapKit(kr);
      k.weights = db
        .prepare('SELECT * FROM kit_weight_logs WHERE kit_id = ? ORDER BY recorded_at ASC')
        .all(k.id)
        .map(mapKitWeight);
      return k;
    });

    const tasks = db.prepare('SELECT * FROM tasks WHERE litter_id = ? AND user_id = ? ORDER BY due_date ASC').all(litter.id, uid);
    const logs: LitterLog[] = db.prepare('SELECT * FROM litter_logs WHERE litter_id = ? AND user_id = ? ORDER BY event_date DESC, created_at DESC').all(litter.id, uid).map((r: any) => ({
      id: r.id,
      litterId: r.litter_id,
      userId: r.user_id,
      eventType: r.event_type,
      eventDate: r.event_date,
      title: r.title,
      notes: r.notes || '',
      createdAt: r.created_at,
    }));

    const fosterHistory = db.prepare(`
      SELECT * FROM kit_foster_moves
      WHERE user_id = ? AND (source_litter_id = ? OR destination_litter_id = ?)
    `).all(uid, litter.id, litter.id);
    for (const move of fosterHistory) {
      const outgoing = move.source_litter_id === litter.id;
      logs.push({
        id: move.id,
        litterId: litter.id,
        userId: uid,
        eventType: 'fostered',
        eventDate: move.fostered_on,
        title: outgoing ? `${move.kit_name} fostered to ${move.destination_code}` : `${move.kit_name} fostered from ${move.source_code}`,
        notes: move.notes,
        createdAt: move.created_at,
        fosterMove: {
          kitId: move.kit_id, sourceLitterId: move.source_litter_id, destinationLitterId: move.destination_litter_id,
          sourceCode: move.source_code, destinationCode: move.destination_code,
        },
      });
    }
    logs.sort((a, b) => b.eventDate.localeCompare(a.eventDate) || b.createdAt.localeCompare(a.createdAt));

    const financials = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) as incomeCents,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) as expenseCents
      FROM transactions WHERE user_id = ? AND litter_id = ?
    `).get(uid, litter.id) as any;

    // Computed Litter Performance Metrics
    const livingKits = kits.filter((k) => k.status !== 'died');
    const baselineCount = Math.max(litter.bornAlive + litter.fosteredIn - litter.fosteredOut, kits.length);
    const survivalPercent = baselineCount > 0 ? Math.round((livingKits.length / baselineCount) * 1000) / 10 : null;
    const weighedLiving = livingKits.filter((k) => k.currentWeightGrams && k.currentWeightGrams > 0);
    const totalLitterWeightGrams = weighedLiving.reduce((s, k) => s + (k.currentWeightGrams || 0), 0);
    const avgKitWeightGrams = weighedLiving.length > 0 ? Math.round(totalLitterWeightGrams / weighedLiving.length) : null;
    const butcheredWithWeights = kits.filter((k) => k.liveWeightGrams && k.dressedWeightGrams);
    const totalLiveGrams = butcheredWithWeights.reduce((s, k) => s + (k.liveWeightGrams || 0), 0);
    const totalDressedGrams = butcheredWithWeights.reduce((s, k) => s + (k.dressedWeightGrams || 0), 0);
    const avgDressOutPercent = totalLiveGrams > 0 ? Math.round((totalDressedGrams / totalLiveGrams) * 1000) / 10 : null;

    res.json({
      litter,
      kits,
      tasks,
      logs,
      stats: {
        livingCount: livingKits.length,
        survivalPercent,
        totalLitterWeightGrams: weighedLiving.length > 0 ? Math.round(totalLitterWeightGrams) : null,
        avgKitWeightGrams,
        butcheredCount: kits.filter((k) => k.status === 'butchered').length,
        totalDressedGrams: totalDressedGrams > 0 ? Math.round(totalDressedGrams) : null,
        avgDressOutPercent,
      },
      financials: {
        incomeCents: Number(financials.incomeCents || 0),
        expenseCents: Number(financials.expenseCents || 0),
        netCents: Number(financials.incomeCents || 0) - Number(financials.expenseCents || 0),
      },
    });
  });

  // Batch weigh multiple kits in a litter at once
  router.post('/litters/:id/batch-weights', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const litter = db.prepare('SELECT * FROM litters WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!litter) {
      res.status(404).json({ error: 'Litter not found' });
      return;
    }
    const recordedAt = String(req.body?.recordedAt || new Date().toISOString().slice(0, 10));
    const notes = String(req.body?.notes || 'Batch litter weigh-in').slice(0, 2000);
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (checkLitterDates({ bredDate: recordedAt }).invalid.bredDate || !entries.length || entries.length > 250) {
      res.status(400).json({ error: 'Enter a valid weigh-in date and between 1 and 250 kits.' });
      return;
    }

    const findKit = db.prepare(`
      SELECT k.id, birth.kindle_date FROM kits k JOIN litters birth ON birth.id = COALESCE(k.biological_litter_id, k.litter_id)
      WHERE k.id = ? AND k.litter_id = ? AND k.user_id = ? AND k.status != 'died'
    `);
    const batch: Array<{ id: string; grams: number; ageDays: number | null }> = [];
    const ids = new Set<string>();
    for (const item of entries) {
      const grams = item?.weightGrams;
      if (typeof item?.kitId !== 'string' || typeof grams !== 'number' || !Number.isFinite(grams) || grams <= 0 || ids.has(item.kitId)) {
        res.status(400).json({ error: 'Enter one positive weight for each selected kit.' });
        return;
      }
      const kit = findKit.get(item.kitId, litter.id, uid);
      if (!kit) {
        res.status(409).json({ error: 'One or more kits are no longer available in this litter. Nothing was recorded.' });
        return;
      }
      ids.add(kit.id);
      batch.push({ id: kit.id, grams, ageDays: kitAgeDays(recordedAt, kit.kindle_date) });
    }
    const insertWeight = db.prepare(
      'INSERT INTO kit_weight_logs (id, kit_id, weight_grams, age_days, recorded_at, notes) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const updateKitStmt = db.prepare('UPDATE kits SET current_weight_grams = ?, updated_at = ? WHERE id = ? AND litter_id = ? AND user_id = ?');
    const now = new Date().toISOString();
    db.transaction(() => {
      for (const kit of batch) {
        insertWeight.run(newId('kwg'), kit.id, kit.grams, kit.ageDays, recordedAt, notes);
        updateKitStmt.run(kit.grams, now, kit.id, litter.id, uid);
      }
    })();

    res.status(201).json({ loggedCount: batch.length, ageDays: kitAgeDays(recordedAt, litter.kindle_date) });
  });

  // Litter Milestone / Observation Journal CRUD
  router.post('/litters/:id/logs', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const litter = db.prepare('SELECT id FROM litters WHERE id = ? AND user_id = ?').get(req.params.id, uid);
    if (!litter) {
      res.status(404).json({ error: 'Litter not found' });
      return;
    }
    const b = req.body || {};
    if (!b.title) {
      res.status(400).json({ error: 'Title is required' });
      return;
    }
    const id = newId('llg');
    const now = new Date().toISOString();
    const eventDate = String(b.eventDate || now.slice(0, 10));
    db.prepare(`
      INSERT INTO litter_logs (id, litter_id, user_id, event_type, event_date, title, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.params.id, uid, b.eventType || 'note', eventDate, String(b.title).trim(), String(b.notes || ''), now);

    res.status(201).json({
      id,
      litterId: req.params.id,
      userId: uid,
      eventType: b.eventType || 'note',
      eventDate,
      title: String(b.title).trim(),
      notes: String(b.notes || ''),
      createdAt: now,
    });
  });

  router.put('/litter-logs/:logId', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM litter_logs WHERE id = ? AND user_id = ?').get(req.params.logId, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Litter log not found' });
      return;
    }
    const b = req.body || {};
    db.prepare('UPDATE litter_logs SET event_type = ?, event_date = ?, title = ?, notes = ? WHERE id = ? AND user_id = ?').run(
      b.eventType ?? existing.event_type,
      b.eventDate ?? existing.event_date,
      b.title ?? existing.title,
      b.notes ?? existing.notes,
      existing.id,
      uid
    );
    const updated = db.prepare('SELECT * FROM litter_logs WHERE id = ?').get(existing.id) as any;
    res.json({
      id: updated.id,
      litterId: updated.litter_id,
      userId: updated.user_id,
      eventType: updated.event_type,
      eventDate: updated.event_date,
      title: updated.title,
      notes: updated.notes || '',
      createdAt: updated.created_at,
    });
  });

  router.delete('/litter-logs/:logId', (req: AuthRequest, res) => {
    const info = db.prepare('DELETE FROM litter_logs WHERE id = ? AND user_id = ?').run(req.params.logId, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Litter log not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Update litter (record palpation, kindling, weaning, optionally auto-generate kits)
  router.put('/litters/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM litters WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Litter not found' });
      return;
    }

    const parsed = litterUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid litter update', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (d.fosteredIn !== undefined || d.fosteredOut !== undefined) {
      const recorded = db.prepare(`
        SELECT COUNT(CASE WHEN destination_litter_id = ? THEN 1 END) AS received,
               COUNT(CASE WHEN source_litter_id = ? THEN 1 END) AS sent
        FROM kit_foster_moves WHERE user_id = ? AND (source_litter_id = ? OR destination_litter_id = ?)
      `).get(existing.id, existing.id, uid, existing.id, existing.id);
      if ((d.fosteredIn !== undefined && d.fosteredIn < recorded.received) ||
          (d.fosteredOut !== undefined && d.fosteredOut < recorded.sent)) {
        res.status(400).json({ error: 'Foster counts cannot be less than the transfers recorded in the journal.' });
        return;
      }
    }
    const original: LitterDates = {
      bredDate: existing.bred_date, palpationDate: existing.palpation_date, expectedDueDate: existing.expected_due_date,
      kindleDate: existing.kindle_date, weanDate: existing.wean_date,
    };
    const next = { ...original };
    const changed = LITTER_DATE_FIELDS.filter((field) => d[field] !== undefined && (d[field] || null) !== (original[field] || null));
    for (const field of changed) next[field] = d[field];
    let overrideNotes: string | null = null;
    if (changed.length > 0) {
      const { invalid, contradictions } = checkLitterDates(next);
      const firstInvalid = Object.values(invalid)[0];
      const firstContradiction = Object.values(contradictions)[0];
      if (firstInvalid || (firstContradiction && !d.dateCorrectionReason)) {
        res.status(400).json({
          error: firstInvalid || `${firstContradiction} Use Edit Litter to document a historical correction if needed.`,
          fields: { ...contradictions, ...invalid },
        });
        return;
      }
      if (firstContradiction) {
        overrideNotes = [
          `Reason: ${d.dateCorrectionReason}`,
          ...changed.map((field) => `${LITTER_DATE_LABELS[field]}: ${original[field] || 'not recorded'} → ${next[field] || 'not recorded'}`),
          ...Object.values(contradictions),
        ].join('\n');
      }
    }
    const now = new Date().toISOString();

    const nextStatus =
      d.status ??
      (d.weanDate
        ? 'weaned'
        : d.kindleDate
          ? 'kindled'
          : d.palpationResult === 'negative'
            ? 'missed'
            : d.palpationResult === 'positive'
              ? 'palpated'
              : existing.status);

    // The offline acknowledgement layer may already be in a transaction.
    db.exec('SAVEPOINT litter_schedule_update');
    try {
      db.prepare(`
        UPDATE litters SET
          code = ?, sire_id = ?, dam_id = ?, breed = ?, bred_date = ?, fall_offs = ?,
          palpation_date = ?, palpation_result = ?, expected_due_date = ?, kindle_date = ?,
          wean_date = ?, cage = ?, born_alive = ?, born_dead = ?, fostered_in = ?,
          fostered_out = ?, status = ?, notes = ?, updated_at = ?
        WHERE id = ? AND user_id = ?
      `).run(
        d.code ?? existing.code,
        d.sireId !== undefined ? d.sireId : existing.sire_id,
        d.damId !== undefined ? d.damId : existing.dam_id,
        d.breed ?? existing.breed,
        d.bredDate ?? existing.bred_date,
        d.fallOffs ?? existing.fall_offs,
        d.palpationDate !== undefined ? d.palpationDate : existing.palpation_date,
        d.palpationResult ?? existing.palpation_result,
        d.expectedDueDate !== undefined ? d.expectedDueDate : existing.expected_due_date,
        d.kindleDate !== undefined ? d.kindleDate : existing.kindle_date,
        d.weanDate !== undefined ? d.weanDate : existing.wean_date,
        d.cage ?? existing.cage,
        d.bornAlive ?? existing.born_alive,
        d.bornDead ?? existing.born_dead,
        d.fosteredIn ?? existing.fostered_in,
        d.fosteredOut ?? existing.fostered_out,
        nextStatus,
        d.notes ?? existing.notes,
        now,
        existing.id,
        uid
      );

      // When archiving or marking a litter missed, cleanly clear any leftover pending breed-chain tasks
      if (nextStatus === 'archived' || nextStatus === 'missed') {
        db.prepare("UPDATE tasks SET status = 'skipped', completed_at = ? WHERE litter_id = ? AND user_id = ? AND status = 'pending'")
          .run(now, existing.id, uid);
      }

      // Auto-generate kit/pup rows if requested and none exist yet (or top up to bornAlive)
      const targetAlive = d.bornAlive ?? existing.born_alive;
      const offspringWord = existing.species === 'cavy' ? 'Pup' : 'Kit';
      if (d.autoGenerateKits && targetAlive > 0) {
        const currentKitsCount = (db.prepare('SELECT COUNT(*) as c FROM kits WHERE COALESCE(biological_litter_id, litter_id) = ?').get(existing.id) as { c: number }).c;
        if (currentKitsCount < targetAlive) {
          const insertKit = db.prepare(`
            INSERT INTO kits (id, litter_id, user_id, name, tattoo, sex, variety, genotype, status, notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, '', 'unknown', '', '', 'growing', '', ?, ?)
          `);
          for (let i = currentKitsCount + 1; i <= targetAlive; i++) {
            insertKit.run(newId('kit'), existing.id, uid, `${offspringWord} #${i}`, now, now);
          }
        }
      }

      if (overrideNotes) {
        const workspace = db.prepare('SELECT time_zone FROM rabbitry_settings WHERE user_id = ?').get(uid) as { time_zone?: string } | undefined;
        db.prepare(`
          INSERT INTO litter_logs (id, litter_id, user_id, event_type, event_date, title, notes, created_at)
          VALUES (?, ?, ?, 'note', ?, 'Historical date correction', ?, ?)
        `).run(newId('llg'), existing.id, uid, localDateKey(new Date(now), workspace?.time_zone || undefined), overrideNotes, now);
      }
      db.exec('RELEASE litter_schedule_update');
    } catch (error) {
      db.exec('ROLLBACK TO litter_schedule_update; RELEASE litter_schedule_update');
      throw error;
    }

    const updated = db.prepare('SELECT * FROM litters WHERE id = ?').get(existing.id);
    res.json(mapLitter(updated));
  });

  function litterDeletionImpact(id: string, uid: string) {
    const litter = db.prepare('SELECT code, updated_at FROM litters WHERE id = ? AND user_id = ?').get(id, uid) as
      { code: string; updated_at: string } | undefined;
    if (!litter) return null;
    const kits = db.prepare('SELECT id, name, tattoo, promoted_rabbit_id FROM kits WHERE litter_id = ? AND user_id = ? ORDER BY id').all(id, uid) as
      Array<{ id: string; name: string; tattoo: string; promoted_rabbit_id: string | null }>;
    const weights = db.prepare(`
      SELECT w.id, w.weight_grams, w.age_days, w.recorded_at, w.notes FROM kit_weight_logs w JOIN kits k ON k.id = w.kit_id
      WHERE k.litter_id = ? AND k.user_id = ? ORDER BY w.id
    `).all(id, uid);
    const logs = db.prepare('SELECT id, title, event_type, event_date, notes FROM litter_logs WHERE litter_id = ? AND user_id = ? ORDER BY id').all(id, uid) as Array<{ id: string; title: string }>;
    const tasks = db.prepare('SELECT id, title FROM tasks WHERE litter_id = ? AND user_id = ? ORDER BY id').all(id, uid) as Array<{ id: string; title: string }>;
    const ledgerEntries = db.prepare('SELECT id FROM transactions WHERE litter_id = ? AND user_id = ? ORDER BY id').all(id, uid);
    const fosterHistory = db.prepare(`
      SELECT id, kit_id, source_litter_id, destination_litter_id FROM kit_foster_moves
      WHERE user_id = ? AND (source_litter_id = ? OR destination_litter_id = ? OR kit_id IN (
        SELECT id FROM kits WHERE litter_id = ? AND user_id = ?
      )) ORDER BY id
    `).all(uid, id, id, id, uid);
    const promotedAnimals = db.prepare(`
      SELECT id, name, tattoo FROM rabbits WHERE user_id = ? AND (
        litter_id = ? OR id IN (SELECT promoted_rabbit_id FROM kits WHERE litter_id = ? AND user_id = ?)
      ) ORDER BY id
    `).all(uid, id, id, uid) as Array<{ id: string; name: string; tattoo: string }>;
    // Do not remove either biological ancestry or the current home of a fostered kit.
    const blocker = db.prepare(`
      SELECT id FROM kits WHERE user_id = ? AND biological_litter_id <> litter_id
        AND (biological_litter_id = ? OR litter_id = ?) LIMIT 1
    `).get(uid, id, id)
      ? 'This litter has a kit fostered across litters. Keep or archive the litter instead.' : null;
    const version = createHash('sha256')
      .update(JSON.stringify([id, litter, kits, weights, logs, tasks, ledgerEntries, fosterHistory, promotedAnimals, blocker]))
      .digest('hex');
    return {
      code: litter.code,
      removed: { kits: kits.length, kitWeights: weights.length, observationLogs: logs.length },
      retained: {
        tasks: tasks.length, promotedAnimals: promotedAnimals.length,
        ledgerEntries: ledgerEntries.length, fosterHistory: fosterHistory.length,
      },
      records: {
        kits: kits.map(({ name, tattoo }) => [name, tattoo].filter(Boolean).join(' · ') || 'Unnamed kit'),
        observations: logs.map(({ title }) => title),
        tasks: tasks.map(({ title }) => title),
        animals: promotedAnimals.map(({ name, tattoo }) => [name, tattoo].filter(Boolean).join(' · ') || 'Unnamed animal'),
      },
      blocker, version,
    };
  }

  router.get('/litters/:id/deletion-impact', (req: AuthRequest, res) => {
    const impact = litterDeletionImpact(String(req.params.id), req.userId!);
    if (!impact) {
      res.status(404).json({ error: 'Litter not found' });
      return;
    }
    res.set('Cache-Control', 'no-store').json(impact);
  });

  router.delete('/litters/:id', (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const uid = req.userId!;
    // Compare and delete within one transaction so another process cannot change the reviewed impact in between.
    const result = db.transaction(() => {
      const impact = litterDeletionImpact(id, uid);
      if (!impact) return { status: 404, error: 'Litter not found' };
      if (impact.blocker) return { status: 409, error: impact.blocker };
      // Older clients may not send a version. The current UI always supplies it from the preview.
      if (req.query.preview !== undefined && req.query.preview !== impact.version) {
        return { status: 409, error: 'The affected records changed. Review the updated deletion preview and try again.' };
      }
      db.prepare('DELETE FROM litters WHERE id = ? AND user_id = ?').run(id, uid);
      return { status: 200 };
    })();
    if (result.error) res.status(result.status).json({ error: result.error });
    else res.json({ ok: true });
  });

  // Physical placement changes; pedigree and kit ID do not.
  router.post('/litters/:id/foster', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const sourceId = String(req.params.id);
    const { kitId, destinationLitterId, operationId, fosteredOn, notes = '' } = req.body || {};
    if (typeof kitId !== 'string' || typeof destinationLitterId !== 'string' || destinationLitterId === sourceId ||
        typeof operationId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(operationId) ||
        typeof fosteredOn !== 'string' || checkLitterDates({ bredDate: fosteredOn }).invalid.bredDate ||
        typeof notes !== 'string' || notes.trim().length > 1000) {
      res.status(400).json({ error: 'Choose a kit, a different litter, and a valid foster date.' });
      return;
    }

    const lookup = db.prepare('SELECT * FROM kit_foster_moves WHERE user_id = ? AND operation_id = ?');
    const previous = lookup.get(uid, operationId);
    if (previous) {
      if (previous.kit_id !== kitId || previous.source_litter_id !== sourceId ||
          previous.destination_litter_id !== destinationLitterId ||
          previous.fostered_on !== fosteredOn || previous.notes !== notes.trim()) {
        res.status(409).json({ error: 'This foster request has already been used.' });
        return;
      }
      res.json({ moveId: previous.id, destinationLitterId });
      return;
    }

    const litterById = db.prepare('SELECT * FROM litters WHERE id = ? AND user_id = ?');
    const source = litterById.get(sourceId, uid);
    const destination = litterById.get(destinationLitterId, uid);
    const kit = db.prepare('SELECT * FROM kits WHERE id = ? AND user_id = ?').get(kitId, uid);
    if (!source || !destination || !kit) {
      res.status(404).json({ error: 'The kit or litter was not found.' });
      return;
    }
    if (kit.litter_id !== sourceId || kit.promoted_rabbit_id || !['growing', 'kept', 'for_sale', 'fostered'].includes(kit.status)) {
      res.status(409).json({ error: 'This kit is no longer available to foster from this litter.' });
      return;
    }
    const natal = kit.biological_litter_id ? litterById.get(kit.biological_litter_id, uid) : source;
    if (!natal || source.species !== destination.species || !['kindled', 'weaned'].includes(destination.status) ||
        !destination.kindle_date || !natal.kindle_date) {
      res.status(400).json({ error: 'Choose a litter of the same species with a recorded birth date. The kit also needs a recorded birth date.' });
      return;
    }
    if (fosteredOn < natal.kindle_date || fosteredOn < destination.kindle_date) {
      res.status(400).json({ error: 'The foster date cannot be before either recorded birth date.' });
      return;
    }

    const now = new Date().toISOString();
    const moveId = newId('fmove');
    db.transaction(() => {
      db.prepare(`
        UPDATE kits SET litter_id = ?, biological_litter_id = ?, status = ?, updated_at = ?
        WHERE id = ? AND litter_id = ? AND user_id = ?
      `).run(destination.id, natal.id, kit.status === 'fostered' ? 'growing' : kit.status, now, kit.id, source.id, uid);
      db.prepare('UPDATE litters SET fostered_out = fostered_out + 1, updated_at = ? WHERE id = ? AND user_id = ?')
        .run(now, source.id, uid);
      db.prepare('UPDATE litters SET fostered_in = fostered_in + 1, updated_at = ? WHERE id = ? AND user_id = ?')
        .run(now, destination.id, uid);
      db.prepare(`
        INSERT INTO kit_foster_moves (id, user_id, kit_id, source_litter_id, destination_litter_id, source_code,
          destination_code, kit_name, fostered_on, notes, operation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(moveId, uid, kit.id, source.id, destination.id, source.code, destination.code,
        kit.name || 'Kit', fosteredOn, notes.trim(), operationId, now);
    })();
    res.status(201).json({ moveId, destinationLitterId });
  });

  // Add individual kit to a litter
  router.post('/litters/:id/kits', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const litter = db.prepare('SELECT * FROM litters WHERE id = ? AND user_id = ?').get(req.params.id, uid);
    if (!litter) {
      res.status(404).json({ error: 'Litter not found' });
      return;
    }
    const now = new Date().toISOString();
    const id = newId('kit');
    const b = req.body || {};
    db.prepare(`
      INSERT INTO kits (
        id, litter_id, user_id, name, tattoo, sex, variety, genotype, status,
        current_weight_grams, sale_price_cents, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, req.params.id, uid,
      b.name || 'Kit',
      b.tattoo || '',
      b.sex || 'unknown',
      b.variety || '',
      b.genotype || '',
      b.status || 'growing',
      b.currentWeightGrams ?? null,
      b.salePriceCents ?? null,
      b.notes || '',
      now,
      now
    );

    const row = db.prepare('SELECT * FROM kits WHERE id = ?').get(id);
    res.status(201).json(mapKit(row));
  });

  // Update kit (status, sex, tattoo, harvest live/dressed weights, sale price, etc.)
  router.put('/kits/:kitId', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM kits WHERE id = ? AND user_id = ?').get(req.params.kitId, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Kit not found' });
      return;
    }
    const parsed = kitUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid kit update', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const now = new Date().toISOString();
    const parentLitter = db.prepare('SELECT species FROM litters WHERE id = ?').get(existing.litter_id) as any;
    const isCavyKit = parentLitter?.species === 'cavy';
    const nextVariety = d.variety ?? existing.variety ?? '';
    const rawGenotype = d.genotype !== undefined ? d.genotype : existing.genotype ?? '';
    const matchedKitVariety = nextVariety
      ? (isCavyKit ? lookupCavyVariety(nextVariety) : lookupRabbitVariety(nextVariety))
      : null;
    const nextGenotype = rawGenotype.trim() || matchedKitVariety?.genotype || '';
    db.prepare(`
      UPDATE kits SET
        name = ?, tattoo = ?, sex = ?, variety = ?, genotype = ?, status = ?,
        current_weight_grams = ?, live_weight_grams = ?, dressed_weight_grams = ?,
        sale_price_cents = ?, notes = ?, updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(
      d.name ?? existing.name,
      d.tattoo ?? existing.tattoo,
      d.sex ?? existing.sex,
      nextVariety,
      nextGenotype,
      d.status ?? existing.status,
      d.currentWeightGrams !== undefined ? d.currentWeightGrams : existing.current_weight_grams,
      d.liveWeightGrams !== undefined ? d.liveWeightGrams : existing.live_weight_grams,
      d.dressedWeightGrams !== undefined ? d.dressedWeightGrams : existing.dressed_weight_grams,
      d.salePriceCents !== undefined ? d.salePriceCents : existing.sale_price_cents,
      d.notes ?? existing.notes,
      now,
      existing.id,
      uid
    );

    const updated = db.prepare('SELECT * FROM kits WHERE id = ?').get(existing.id);
    res.json(mapKit(updated));
  });

  // Delete kit
  router.delete('/kits/:kitId', (req: AuthRequest, res) => {
    const info = db.prepare('DELETE FROM kits WHERE id = ? AND user_id = ?').run(req.params.kitId, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Kit not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Log kit weight (auto-calculates age in days from litter kindleDate)
  router.post('/kits/:kitId/weights', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const kit = db.prepare('SELECT * FROM kits WHERE id = ? AND user_id = ?').get(req.params.kitId, uid) as any;
    if (!kit) {
      res.status(404).json({ error: 'Kit not found' });
      return;
    }
    const weightGrams = Number(req.body?.weightGrams);
    if (!weightGrams || weightGrams <= 0) {
      res.status(400).json({ error: 'Valid weightGrams is required' });
      return;
    }
    const recordedAt = String(req.body?.recordedAt || new Date().toISOString().slice(0, 10));
    const litter = db.prepare('SELECT kindle_date FROM litters WHERE id = ?').get(kit.biological_litter_id || kit.litter_id) as any;

    const ageDays = kitAgeDays(recordedAt, litter?.kindle_date);

    const id = newId('kwg');
    db.prepare('INSERT INTO kit_weight_logs (id, kit_id, weight_grams, age_days, recorded_at, notes) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, kit.id, weightGrams, ageDays, recordedAt, String(req.body?.notes || ''));

    db.prepare('UPDATE kits SET current_weight_grams = ?, updated_at = ? WHERE id = ?')
      .run(weightGrams, new Date().toISOString(), kit.id);

    const row = db.prepare('SELECT * FROM kit_weight_logs WHERE id = ?').get(id);
    res.status(201).json(mapKitWeight(row));
  });

  // Promote a Kit directly into the Breeder/Rabbit herd with full Sire/Dam pedigree linkage!
  router.post('/kits/:kitId/promote', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const kit = db.prepare('SELECT * FROM kits WHERE id = ? AND user_id = ?').get(req.params.kitId, uid) as any;
    if (!kit) {
      res.status(404).json({ error: 'Kit not found' });
      return;
    }
    if (kit.promoted_rabbit_id) {
      const existingRabbit = db.prepare('SELECT * FROM rabbits WHERE id = ?').get(kit.promoted_rabbit_id);
      if (existingRabbit) {
        res.json({ rabbit: mapRabbit(existingRabbit), alreadyPromoted: true });
        return;
      }
    }

    const litter = db.prepare('SELECT * FROM litters WHERE id = ? AND user_id = ?').get(kit.biological_litter_id || kit.litter_id, uid);
    const home = kit.biological_litter_id ? db.prepare('SELECT cage FROM litters WHERE id = ? AND user_id = ?').get(kit.litter_id, uid) : litter;
    const settings = db.prepare('SELECT prefix FROM rabbitry_settings WHERE user_id = ?').get(uid) as any;
    const now = new Date().toISOString();
    const rabbitId = newId('rab');

    const name = String(req.body?.name || kit.name || `Kit ${kit.tattoo || ''}`).trim();
    const status = req.body?.status || 'junior';
    const cage = String(req.body?.cage || home?.cage || '');
    const species = litter?.species === 'cavy' ? 'cavy' : 'rabbit';
    const rawVariety = String(req.body?.variety ?? kit.variety ?? '').trim();
    const matchedVariety = rawVariety
      ? (species === 'cavy' ? lookupCavyVariety(rawVariety) : lookupRabbitVariety(rawVariety))
      : null;
    const finalVariety = matchedVariety ? matchedVariety.name : rawVariety;
    const finalGenotype = String(req.body?.genotype ?? kit.genotype ?? '').trim() || matchedVariety?.genotype || '';

    db.transaction(() => {
      db.prepare(`
        INSERT INTO rabbits (
          id, user_id, prefix, name, species, tattoo, sex, breed, variety, genotype,
          dob, acquired_date, weight_grams, cage, status, origin,
          sire_id, dam_id, litter_id, price_cents, notes, share_token, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'born_here', ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        rabbitId, uid, settings?.prefix || '', name, species, kit.tattoo || '',
        kit.sex || 'unknown', litter?.breed || '', finalVariety, finalGenotype,
        litter?.kindle_date || null, litter?.kindle_date || null, kit.current_weight_grams,
        cage, status, litter?.sire_id || null, litter?.dam_id || null, litter?.id || null,
        kit.sale_price_cents, kit.notes || '', newToken(), now, now
      );

      // Copy kit weight logs into rabbit weight logs
      const kitWeights = db.prepare('SELECT * FROM kit_weight_logs WHERE kit_id = ?').all(kit.id) as any[];
      const insertWeight = db.prepare('INSERT INTO weight_logs (id, rabbit_id, weight_grams, recorded_at, notes) VALUES (?, ?, ?, ?, ?)');
      for (const kw of kitWeights) {
        insertWeight.run(newId('wgt'), rabbitId, kw.weight_grams, kw.recorded_at, kw.notes || `Kit weight (day ${kw.age_days ?? '?'})`);
      }

      db.prepare("UPDATE kits SET status = 'kept', promoted_rabbit_id = ?, updated_at = ? WHERE id = ?")
        .run(rabbitId, now, kit.id);

    })();

    const rabbitRow = db.prepare('SELECT * FROM rabbits WHERE id = ?').get(rabbitId);
    res.status(201).json({ rabbit: mapRabbit(rabbitRow), alreadyPromoted: false });
  });

  return router;
}

import { Router } from 'express';
import { addDays, taskCreateSchema } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { newId, requireAuth, type AuthRequest } from '../auth.js';
import { mapBreedChain, mapTask } from '../mappers.js';

function nextRecurrenceDate(dueDate: string, recurrence: string): string | null {
  if (recurrence === 'daily') return addDays(dueDate, 1);
  if (recurrence === 'weekly') return addDays(dueDate, 7);
  if (recurrence === 'biweekly') return addDays(dueDate, 14);
  if (recurrence === 'monthly') return addDays(dueDate, 30);
  return null;
}

export function createTasksRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  // List tasks
  router.get('/tasks', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const status = req.query.status ? String(req.query.status) : 'all';

    const where = status !== 'all' ? 'WHERE t.user_id = ? AND t.status = ?' : 'WHERE t.user_id = ?';
    const params = status !== 'all' ? [uid, status] : [uid];

    const rows = db.prepare(`
      SELECT t.*, r.name as rabbit_name, r.species as rabbit_species, l.code as litter_code, l.species as litter_species
      FROM tasks t
      LEFT JOIN rabbits r ON r.id = t.rabbit_id
      LEFT JOIN litters l ON l.id = t.litter_id
      ${where}
      ORDER BY CASE t.status WHEN 'pending' THEN 0 ELSE 1 END, t.due_date ASC
    `).all(...params);

    res.json(rows.map(mapTask));
  });

  // Create task
  router.post('/tasks', (req: AuthRequest, res) => {
    const parsed = taskCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid task data', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const id = newId('tsk');
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO tasks (
        id, user_id, title, category, due_date, status, priority, recurrence,
        rabbit_id, litter_id, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)
    `).run(id, req.userId, d.title, d.category, d.dueDate, d.priority, d.recurrence, d.rabbitId, d.litterId, d.notes, now);

    const row = db.prepare(`
      SELECT t.*, r.name as rabbit_name, l.code as litter_code
      FROM tasks t
      LEFT JOIN rabbits r ON r.id = t.rabbit_id
      LEFT JOIN litters l ON l.id = t.litter_id
      WHERE t.id = ?
    `).get(id);
    res.status(201).json(mapTask(row));
  });

  // Toggle / update task (auto-spawns next occurrence when completing recurring tasks!)
  router.put('/tasks/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const b = req.body || {};
    const nextStatus = b.status ?? existing.status;
    const nowIso = new Date().toISOString();
    const todayIso = nowIso.slice(0, 10);
    const completedAt =
      nextStatus === 'completed'
        ? existing.completed_at || nowIso
        : nextStatus === 'pending'
          ? null
          : existing.completed_at;

    // Record structured completion data into the corresponding Breeding/Litter/Health/Weight table
    let recordedSummary = '';
    const cd = b.completionData as any;
    if (nextStatus === 'completed' && cd && typeof cd === 'object' && cd.action) {
      const actionDate = String(cd.date || todayIso).trim() || todayIso;
      const actionNotes = String(cd.notes || '').trim();

      if (cd.action === 'palpation' && existing.litter_id) {
        const result = cd.palpationResult === 'negative' ? 'negative' : 'positive';
        const nextLitterStatus = result === 'positive' ? 'palpated' : 'missed';
        db.prepare(`
          UPDATE litters SET palpation_result = ?, palpation_date = ?, status = ?, updated_at = ?
          WHERE id = ? AND user_id = ?
        `).run(result, actionDate, nextLitterStatus, nowIso, existing.litter_id, uid);
        db.prepare(`
          INSERT INTO litter_logs (id, litter_id, user_id, event_type, event_date, title, notes, created_at)
          VALUES (?, ?, ?, 'note', ?, ?, ?, ?)
        `).run(
          newId('llg'),
          existing.litter_id,
          uid,
          actionDate,
          `Palpation: ${result === 'positive' ? 'Positive (Pregnant)' : 'Negative (Open)'}`,
          actionNotes,
          nowIso
        );
        recordedSummary = `Palpation recorded as ${result.toUpperCase()} (${actionDate})`;
      } else if (cd.action === 'nest_box' && existing.litter_id) {
        db.prepare(`
          INSERT INTO litter_logs (id, litter_id, user_id, event_type, event_date, title, notes, created_at)
          VALUES (?, ?, ?, 'nest_box_in', ?, 'Nest Box Placed', ?, ?)
        `).run(newId('llg'), existing.litter_id, uid, actionDate, actionNotes, nowIso);
        recordedSummary = `Nest box logged in litter journal (${actionDate})`;
      } else if (cd.action === 'kindle' && existing.litter_id) {
        const litterRow = db
          .prepare('SELECT * FROM litters WHERE id = ? AND user_id = ?')
          .get(existing.litter_id, uid) as any;
        if (litterRow) {
          const isCavyLitter = litterRow.species === 'cavy';
          const bornAlive = Math.max(0, Number(cd.bornAlive ?? 0));
          const bornDead = Math.max(0, Number(cd.bornDead ?? 0));
          db.prepare(`
            UPDATE litters SET kindle_date = ?, born_alive = ?, born_dead = ?, status = 'kindled', updated_at = ?
            WHERE id = ? AND user_id = ?
          `).run(actionDate, bornAlive, bornDead, nowIso, existing.litter_id, uid);

          const existingKits = Number(
            (db.prepare('SELECT COUNT(*) as c FROM kits WHERE litter_id = ?').get(existing.litter_id) as any)?.c || 0
          );
          if (existingKits === 0 && bornAlive > 0) {
            const insertKit = db.prepare(`
              INSERT INTO kits (id, litter_id, user_id, name, tattoo, sex, variety, genotype, status, notes, created_at, updated_at)
              VALUES (?, ?, ?, ?, '', 'unknown', '', '', 'alive', '', ?, ?)
            `);
            for (let i = 1; i <= bornAlive; i += 1) {
              insertKit.run(
                newId('kit'),
                existing.litter_id,
                uid,
                `${isCavyLitter ? 'Pup' : 'Kit'} #${i}`,
                nowIso,
                nowIso
              );
            }
          }

          db.prepare(`
            INSERT INTO litter_logs (id, litter_id, user_id, event_type, event_date, title, notes, created_at)
            VALUES (?, ?, ?, 'kindled', ?, ?, ?, ?)
          `).run(
            newId('llg'),
            existing.litter_id,
            uid,
            actionDate,
            isCavyLitter
              ? `Pups Born (${bornAlive} alive, ${bornDead} stillborn)`
              : `Kindled (${bornAlive} alive, ${bornDead} stillborn)`,
            actionNotes,
            nowIso
          );
          recordedSummary = `${isCavyLitter ? 'Birth' : 'Kindling'} recorded: ${bornAlive} alive, ${bornDead} stillborn (${actionDate})`;
        }
      } else if (cd.action === 'wean' && existing.litter_id) {
        db.prepare(`
          UPDATE litters SET wean_date = ?, status = 'weaned', updated_at = ?
          WHERE id = ? AND user_id = ?
        `).run(actionDate, nowIso, existing.litter_id, uid);
        db.prepare(`
          INSERT INTO litter_logs (id, litter_id, user_id, event_type, event_date, title, notes, created_at)
          VALUES (?, ?, ?, 'weaned', ?, 'Litter Weaned', ?, ?)
        `).run(newId('llg'), existing.litter_id, uid, actionDate, actionNotes, nowIso);
        recordedSummary = `Litter marked weaned (${actionDate})`;
      } else if (cd.action === 'litter_log' && existing.litter_id) {
        db.prepare(`
          INSERT INTO litter_logs (id, litter_id, user_id, event_type, event_date, title, notes, created_at)
          VALUES (?, ?, ?, 'note', ?, ?, ?, ?)
        `).run(newId('llg'), existing.litter_id, uid, actionDate, existing.title, actionNotes, nowIso);
        // Optional weight check during mid-gestation cavy check
        if (existing.rabbit_id && Number(cd.weightGrams) > 0) {
          const wGrams = Number(cd.weightGrams);
          db.prepare(`
            INSERT INTO weight_logs (id, rabbit_id, weight_grams, recorded_at, notes)
            VALUES (?, ?, ?, ?, ?)
          `).run(newId('wgt'), existing.rabbit_id, wGrams, actionDate, actionNotes || existing.title);
          db.prepare('UPDATE rabbits SET weight_grams = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
            wGrams,
            nowIso,
            existing.rabbit_id,
            uid
          );
        }
        recordedSummary = `Logged in litter journal (${actionDate})`;
      } else if (cd.action === 'weight' && existing.rabbit_id && Number(cd.weightGrams) > 0) {
        const wGrams = Number(cd.weightGrams);
        db.prepare(`
          INSERT INTO weight_logs (id, rabbit_id, weight_grams, recorded_at, notes)
          VALUES (?, ?, ?, ?, ?)
        `).run(newId('wgt'), existing.rabbit_id, wGrams, actionDate, actionNotes || existing.title);
        db.prepare('UPDATE rabbits SET weight_grams = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
          wGrams,
          nowIso,
          existing.rabbit_id,
          uid
        );
        recordedSummary = `Weight logged to profile (${actionDate})`;
      } else if (cd.action === 'health' && existing.rabbit_id) {
        const recType = String(cd.recordType || 'treatment');
        const medication = String(cd.medication || '').trim();
        const dosage = String(cd.dosage || '').trim();
        const withdrawalDays = Math.max(0, Number(cd.withdrawalDays || 0));
        db.prepare(`
          INSERT INTO health_records (
            id, user_id, rabbit_id, record_type, title, date, medication, dosage,
            withdrawal_days, follow_up_date, cost_cents, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)
        `).run(
          newId('hlt'),
          uid,
          existing.rabbit_id,
          recType,
          existing.title,
          actionDate,
          medication,
          dosage,
          withdrawalDays,
          actionNotes,
          nowIso
        );
        recordedSummary = `Health record saved (${actionDate})`;
      }
    }

    const baseNotes = b.notes !== undefined ? String(b.notes) : String(existing.notes || '');
    const finalNotes =
      recordedSummary && !baseNotes.includes(recordedSummary)
        ? baseNotes
          ? `${baseNotes}\n✓ ${recordedSummary}`
          : `✓ ${recordedSummary}`
        : baseNotes;

    db.prepare(`
      UPDATE tasks SET
        title = ?, category = ?, due_date = ?, status = ?, priority = ?,
        recurrence = ?, notes = ?, completed_at = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.title ?? existing.title,
      b.category ?? existing.category,
      b.dueDate ?? existing.due_date,
      nextStatus,
      b.priority ?? existing.priority,
      b.recurrence ?? existing.recurrence,
      finalNotes,
      completedAt,
      existing.id,
      uid
    );

    // If newly completed and recurring, schedule next occurrence
    let spawnedTask = null;
    if (existing.status !== 'completed' && nextStatus === 'completed' && existing.recurrence && existing.recurrence !== 'none') {
      const nextDue = nextRecurrenceDate(existing.due_date, existing.recurrence);
      if (nextDue) {
        const nextId = newId('tsk');
        db.prepare(`
          INSERT INTO tasks (
            id, user_id, title, category, due_date, status, priority, recurrence,
            rabbit_id, litter_id, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)
        `).run(
          nextId, uid, existing.title, existing.category, nextDue, existing.priority,
          existing.recurrence, existing.rabbit_id, existing.litter_id, existing.notes,
          new Date().toISOString()
        );
        spawnedTask = mapTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(nextId));
      }
    }

    const updated = db.prepare(`
      SELECT t.*, r.name as rabbit_name, r.species as rabbit_species, l.code as litter_code, l.species as litter_species
      FROM tasks t
      LEFT JOIN rabbits r ON r.id = t.rabbit_id
      LEFT JOIN litters l ON l.id = t.litter_id
      WHERE t.id = ?
    `).get(existing.id);

    res.json({ task: mapTask(updated), spawnedTask, recordedSummary });
  });

  // Delete task
  router.delete('/tasks/:id', (req: AuthRequest, res) => {
    const info = db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Breed Chain Templates CRUD
  router.get('/breed-chains', (req: AuthRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM breed_chain_templates WHERE user_id = ? ORDER BY is_default DESC, created_at ASC')
      .all(req.userId);
    res.json(rows.map(mapBreedChain));
  });

  router.post('/breed-chains', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const { name, description, isDefault, steps } = req.body || {};
    if (!name || !Array.isArray(steps) || steps.length === 0) {
      res.status(400).json({ error: 'Chain name and at least one step are required' });
      return;
    }
    if (isDefault) {
      db.prepare('UPDATE breed_chain_templates SET is_default = 0 WHERE user_id = ?').run(uid);
    }
    const id = newId('chn');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO breed_chain_templates (id, user_id, name, description, is_default, steps_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, uid, String(name).trim(), String(description || ''), isDefault ? 1 : 0, JSON.stringify(steps), now);

    const row = db.prepare('SELECT * FROM breed_chain_templates WHERE id = ?').get(id);
    res.status(201).json(mapBreedChain(row));
  });

  router.put('/breed-chains/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM breed_chain_templates WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Breed chain template not found' });
      return;
    }
    const { name, description, isDefault, steps } = req.body || {};
    if (isDefault) {
      db.prepare('UPDATE breed_chain_templates SET is_default = 0 WHERE user_id = ?').run(uid);
    }
    db.prepare(`
      UPDATE breed_chain_templates SET name = ?, description = ?, is_default = ?, steps_json = ?
      WHERE id = ? AND user_id = ?
    `).run(
      name !== undefined ? String(name).trim() : existing.name,
      description !== undefined ? String(description) : existing.description,
      isDefault === undefined ? existing.is_default : isDefault ? 1 : 0,
      Array.isArray(steps) ? JSON.stringify(steps) : existing.steps_json,
      existing.id,
      uid
    );
    const updated = db.prepare('SELECT * FROM breed_chain_templates WHERE id = ?').get(existing.id);
    res.json(mapBreedChain(updated));
  });

  router.delete('/breed-chains/:id', (req: AuthRequest, res) => {
    const info = db.prepare('DELETE FROM breed_chain_templates WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Breed chain template not found' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}

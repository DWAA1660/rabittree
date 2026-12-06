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
      SELECT t.*, r.name as rabbit_name, l.code as litter_code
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
    const completedAt =
      nextStatus === 'completed'
        ? existing.completed_at || new Date().toISOString()
        : nextStatus === 'pending'
          ? null
          : existing.completed_at;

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
      b.notes ?? existing.notes,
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
      SELECT t.*, r.name as rabbit_name, l.code as litter_code
      FROM tasks t
      LEFT JOIN rabbits r ON r.id = t.rabbit_id
      LEFT JOIN litters l ON l.id = t.litter_id
      WHERE t.id = ?
    `).get(existing.id);

    res.json({ task: mapTask(updated), spawnedTask });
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

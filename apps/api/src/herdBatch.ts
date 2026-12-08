import type { Router, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { AuthRequest } from './auth.js';
import { config } from './config.js';
import type { DB } from './db.js';
import { duplicateActiveTattoos } from './tattooConflicts.js';

const MAX_BATCH_SIZE = 50;
const ids = z.array(z.string().min(1).max(100)).min(1).max(MAX_BATCH_SIZE).refine((values) => new Set(values).size === values.length);
const requestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('move'), ids, cage: z.string().trim().min(1).max(40) }),
  z.object({ action: z.literal('archive'), ids }),
  z.object({ action: z.literal('cards'), ids }),
]);
const stampSchema = z.object({ id: z.string(), revision: z.string(), cage: z.string(), status: z.string(), listed: z.boolean() });
type Stamp = z.infer<typeof stampSchema>;
const previewTokenSchema = z.object({ request: requestSchema, stamps: z.array(stampSchema).min(1).max(MAX_BATCH_SIZE), targets: ids });
const undoTokenSchema = z.object({ action: z.enum(['move', 'archive']), before: z.array(stampSchema).min(1).max(MAX_BATCH_SIZE), after: z.array(stampSchema).min(1).max(MAX_BATCH_SIZE) });
const active = new Set(['active', 'junior', 'for_sale', 'fostered']);
const printable = new Set(['active', 'junior', 'for_sale']);
const conflictError = { error: 'One or more animals changed. Review the herd and try again.' };
const noStore = (res: Response) => res.set('Cache-Control', 'no-store');

type Animal = {
  id: string; name: string; prefix: string; tattoo: string; species: string; origin: string;
  status: string; cage: string; is_public_for_sale: number; updated_at: string;
};

function stamp(animal: Animal): Stamp {
  return {
    id: animal.id, revision: animal.updated_at, status: animal.status, cage: animal.cage,
    listed: Boolean(animal.is_public_for_sale),
  };
}
function unchanged(animal: Animal, previous: Stamp) {
  const current = stamp(animal);
  return current.id === previous.id && current.revision === previous.revision && current.status === previous.status
    && current.cage === previous.cage && current.listed === previous.listed;
}
function nextRevision(previous: string) {
  return new Date(Math.max(Date.now(), (Date.parse(previous) || 0) + 1)).toISOString();
}
function rowsFor(db: DB, uid: string, animalIds: string[]): Animal[] | null {
  const lookup = db.prepare(`
    SELECT id, name, prefix, tattoo, species, origin, status, cage, is_public_for_sale, updated_at
    FROM rabbits WHERE user_id = ? AND id = ?
  `);
  const rows = animalIds.map((id) => lookup.get(uid, id) as Animal | undefined);
  return rows.every((row): row is Animal => Boolean(row)) ? rows : null;
}
type Purpose = 'herd-batch-preview' | 'herd-batch-undo';
function token(uid: string, purpose: Purpose, data: object, expiresIn: '5m' | '10m') {
  return jwt.sign(data, config.jwtSecret, { subject: uid, audience: purpose, expiresIn });
}
function readToken(req: AuthRequest, purpose: Purpose) {
  const supplied = req.body?.token;
  if (typeof supplied !== 'string' || supplied.length > 50_000) return null;
  try {
    return jwt.verify(supplied, config.jwtSecret, { subject: req.userId!, audience: purpose, algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

export function registerHerdBatchRoutes(router: Router, db: DB) {
  router.post('/herd/batch/preview', (req: AuthRequest, res) => {
    noStore(res);
    const uid = req.userId!;
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select 1–50 animals and enter a valid cage for a move.' });
      return;
    }
    const request = parsed.data;
    const rows = rowsFor(db, uid, request.ids);
    if (!rows) {
      res.status(404).json({ error: 'One or more selected animals are no longer available.' });
      return;
    }
    const items = rows.map((row) => {
      const supported = row.origin !== 'external' && (request.action === 'cards' ? printable : active).has(row.status);
      const sameCage = request.action === 'move' && row.cage === request.cage;
      const skipReason = !supported ? 'Not an eligible herd animal for this action.'
        : sameCage ? 'Already in this cage.' : null;
      return {
        id: row.id, name: [row.prefix, row.name].filter(Boolean).join(' '), tattoo: row.tattoo, species: row.species,
        cage: row.cage, status: row.status, listed: Boolean(row.is_public_for_sale),
        nextCage: request.action === 'move' ? request.cage : row.cage,
        nextStatus: request.action === 'archive' ? 'archived' : row.status,
        skipReason,
      };
    });
    const eligibleIds = new Set(items.filter((item) => !item.skipReason).map((item) => item.id));
    const targets = [...eligibleIds];
    const stamps = rows.map(stamp);
    res.json({
      action: request.action, items,
      token: request.action !== 'cards' && targets.length ? token(uid, 'herd-batch-preview', { request, stamps, targets }, '5m') : null,
    });
  });

  router.post('/herd/batch/apply', (req: AuthRequest, res) => {
    noStore(res);
    const uid = req.userId!;
    const parsed = previewTokenSchema.safeParse(readToken(req, 'herd-batch-preview'));
    if (!parsed.success || parsed.data.request.action === 'cards') {
      res.status(409).json({ error: 'This preview has expired. Review the selection again.' });
      return;
    }
    const { request, stamps, targets } = parsed.data;
    const result = db.transaction(() => {
      const animals = rowsFor(db, uid, stamps.map((row) => row.id));
      if (!animals || animals.some((animal, index) => !unchanged(animal, stamps[index]))) return null;
      const targetSet = new Set(targets);
      const changing = animals.filter((animal) => targetSet.has(animal.id));
      const before = changing.map(stamp);
      const after = changing.map((animal) => {
        const revision = nextRevision(animal.updated_at);
        if (request.action === 'move') {
          db.prepare('UPDATE rabbits SET cage = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(request.cage, revision, animal.id, uid);
          return { ...stamp(animal), cage: request.cage, revision };
        }
        db.prepare("UPDATE rabbits SET status = 'archived', is_public_for_sale = 0, updated_at = ? WHERE id = ? AND user_id = ?")
          .run(revision, animal.id, uid);
        return { ...stamp(animal), status: 'archived', listed: false, revision };
      });
      return { changedCount: after.length, undoToken: token(uid, 'herd-batch-undo', { action: request.action, before, after }, '10m') };
    })();
    if (!result) {
      res.status(409).json(conflictError);
      return;
    }
    res.json(result);
  });

  router.post('/herd/batch/undo', (req: AuthRequest, res) => {
    noStore(res);
    const uid = req.userId!;
    const parsed = undoTokenSchema.safeParse(readToken(req, 'herd-batch-undo'));
    if (!parsed.success) {
      res.status(409).json({ error: 'This undo has expired. Review the individual animals to make any further changes.' });
      return;
    }
    const { action, before, after } = parsed.data;
    const result = db.transaction(() => {
      const rows = rowsFor(db, uid, after.map((row) => row.id));
      if (!rows || rows.some((animal, index) => !unchanged(animal, after[index]))) return null;
      if (action === 'archive' && rows.some((row, index) =>
        duplicateActiveTattoos(db, uid, { ...row, status: before[index].status }).length > 0)) {
        return 'duplicate' as const;
      }
      for (const [index, row] of rows.entries()) {
        const snapshot = before[index];
        db.prepare('UPDATE rabbits SET cage = ?, status = ?, is_public_for_sale = ?, updated_at = ? WHERE id = ? AND user_id = ?')
          .run(snapshot.cage, snapshot.status, Number(snapshot.listed), nextRevision(row.updated_at), row.id, uid);
      }
      return rows.length;
    })();
    if (result === 'duplicate') {
      res.status(409).json({ error: 'Undo would reintroduce an active duplicate tattoo or ear tag. Review those animals individually.' });
    } else if (result === null) {
      res.status(409).json(conflictError);
    } else {
      res.json({ changedCount: result });
    }
  });
}

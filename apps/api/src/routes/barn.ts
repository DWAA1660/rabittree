import { createHash } from 'node:crypto';
import { Router } from 'express';
import { DEFAULT_SANITATION_INTERVAL_DAYS, isSanitationDate, isSanitationInterval, type BarnCage, type InventoryItem, type InventoryAdjustment } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { newId, requireAuth, type AuthRequest } from '../auth.js';

function mapCage(row: any): BarnCage {
  return {
    id: row.id,
    userId: row.user_id,
    code: row.code,
    section: row.section || 'Main Barn',
    cageType: row.cage_type,
    dimensions: row.dimensions || '',
    lastSanitizedAt: row.last_sanitized_at || null,
    sanitationIntervalDays: row.sanitation_interval_days ?? DEFAULT_SANITATION_INTERVAL_DAYS,
    status: row.status,
    notes: row.notes || '',
    createdAt: row.created_at,
  };
}

const INVENTORY_UNDO_MS = 30_000;

interface InventoryAdjustmentRow {
  id: string;
  item_id: string;
  quantity_before: number;
  quantity_after: number;
  unit: string;
  kind: 'use' | 'restock' | 'manual' | 'undo';
  reason: string;
  restocked_before: string | null;
  restocked_after: string | null;
  undo_of: string | null;
  created_at: string;
}

function adjustmentUndoDeadline(row: InventoryAdjustmentRow): number | null {
  return row.kind === 'restock' || row.kind === 'use' ? Date.parse(row.created_at) + INVENTORY_UNDO_MS : null;
}

function mapInventory(row: any, recent: InventoryAdjustmentRow[] = []): InventoryItem {
  const recentAdjustments: InventoryAdjustment[] = recent.map((event, index) => {
    const deadline = index === 0 && row.quantity === event.quantity_after && row.unit === event.unit
      ? adjustmentUndoDeadline(event) : null;
    return {
      id: event.id,
      quantityBefore: event.quantity_before,
      quantityAfter: event.quantity_after,
      delta: event.quantity_after - event.quantity_before,
      unit: event.unit,
      reason: event.reason,
      createdAt: event.created_at,
      undoOf: event.undo_of,
      undoUntil: deadline && deadline >= Date.now() ? new Date(deadline).toISOString() : null,
    };
  });
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    category: row.category,
    quantity: Number(row.quantity || 0),
    unit: row.unit || 'units',
    reorderLevel: Number(row.reorder_level || 0),
    unitCostCents: row.unit_cost_cents !== null && row.unit_cost_cents !== undefined ? Number(row.unit_cost_cents) : null,
    supplier: row.supplier || '',
    lastRestockedAt: row.last_restocked_at || null,
    archivedAt: row.archived_at || null,
    recentAdjustments,
    notes: row.notes || '',
    createdAt: row.created_at,
  };
}

export function createBarnRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  // --- BARN CAGES & OCCUPANCY MAP ---
  router.get('/barn/cages', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const rows = db.prepare('SELECT * FROM barn_cages WHERE user_id = ? ORDER BY section ASC, code ASC').all(uid);
    const activeRabbits = db.prepare(`
      SELECT id, name, tattoo, sex, breed, cage FROM rabbits
      WHERE user_id = ? AND origin != 'external' AND status IN ('active', 'junior', 'for_sale') AND cage != ''
    `).all(uid) as any[];

    const byCage = new Map<string, any[]>();
    for (const r of activeRabbits) {
      const key = String(r.cage).trim().toLowerCase();
      const list = byCage.get(key) ?? [];
      list.push({ id: r.id, name: r.name, tattoo: r.tattoo, sex: r.sex, breed: r.breed });
      byCage.set(key, list);
    }

    const cages = rows.map((row: any) => {
      const c = mapCage(row);
      c.occupants = byCage.get(c.code.trim().toLowerCase()) ?? [];
      return c;
    });
    res.json(cages);
  });

  router.post('/barn/cages/sanitize', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const { ids, date } = req.body || {};
    if (!Array.isArray(ids) || !ids.length || ids.length > 200 ||
        ids.some((id: unknown) => typeof id !== 'string' || !id || id.length > 100) ||
        new Set(ids).size !== ids.length || !isSanitationDate(date)) {
      res.status(400).json({ error: 'Select 1–200 distinct cages and provide a valid cleaning date.' });
      return;
    }
    const lookup = db.prepare('SELECT id FROM barn_cages WHERE id = ? AND user_id = ?');
    const mark = db.prepare(`UPDATE barn_cages SET last_sanitized_at = ?
      WHERE id = ? AND user_id = ? AND (last_sanitized_at IS NULL OR substr(last_sanitized_at, 1, 10) <= ?)`);
    const updated = db.transaction(() => {
      if (!ids.every((id) => lookup.get(id, uid))) return null;
      return ids.reduce((count, id) => count + Number(mark.run(date, id, uid, date).changes), 0);
    })();
    if (updated === null) {
      res.status(404).json({ error: 'A selected cage is no longer available. No dates changed.' });
      return;
    }
    res.json({ updated, date });
  });

  router.post('/barn/cages', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const b = req.body || {};
    if (!b.code) {
      res.status(400).json({ error: 'Cage code is required' });
      return;
    }
    if ((b.sanitationIntervalDays !== undefined && !isSanitationInterval(b.sanitationIntervalDays)) ||
        (b.lastSanitizedAt != null && !isSanitationDate(b.lastSanitizedAt))) {
      res.status(400).json({ error: 'Use a cleaning interval of 1–365 days and a valid last-cleaned date.' });
      return;
    }
    const id = newId('cge');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO barn_cages (id, user_id, code, section, cage_type, dimensions, last_sanitized_at, sanitation_interval_days, status, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      uid,
      String(b.code).trim(),
      String(b.section || 'Main Barn').trim(),
      b.cageType || 'breeder_doe',
      String(b.dimensions || '30" x 36"'),
      b.lastSanitizedAt || null,
      b.sanitationIntervalDays ?? DEFAULT_SANITATION_INTERVAL_DAYS,
      b.status || 'active',
      String(b.notes || ''),
      now
    );
    res.status(201).json(mapCage(db.prepare('SELECT * FROM barn_cages WHERE id = ?').get(id)));
  });

  router.put('/barn/cages/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM barn_cages WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Cage not found' });
      return;
    }
    const b = req.body || {};
    if ((b.sanitationIntervalDays !== undefined && !isSanitationInterval(b.sanitationIntervalDays)) ||
        (b.lastSanitizedAt != null && !isSanitationDate(b.lastSanitizedAt))) {
      res.status(400).json({ error: 'Use a cleaning interval of 1–365 days and a valid last-cleaned date.' });
      return;
    }
    db.prepare(`
      UPDATE barn_cages SET
        code = ?, section = ?, cage_type = ?, dimensions = ?, last_sanitized_at = ?, sanitation_interval_days = ?, status = ?, notes = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.code ?? existing.code,
      b.section ?? existing.section,
      b.cageType ?? existing.cage_type,
      b.dimensions ?? existing.dimensions,
      b.lastSanitizedAt !== undefined ? b.lastSanitizedAt : existing.last_sanitized_at,
      b.sanitationIntervalDays ?? existing.sanitation_interval_days,
      b.status ?? existing.status,
      b.notes ?? existing.notes,
      existing.id,
      uid
    );
    res.json(mapCage(db.prepare('SELECT * FROM barn_cages WHERE id = ?').get(existing.id)));
  });

  function cageDeletionImpact(uid: string, id: string) {
    const cage = db.prepare('SELECT id, code, section FROM barn_cages WHERE id = ? AND user_id = ?').get(id, uid) as
      { id: string; code: string; section: string } | undefined;
    if (!cage) return null;
    const normalize = (name: string) => name.trim().toLowerCase();
    const occupants = (db.prepare(`
      SELECT id, name, tattoo, status, cage FROM rabbits
      WHERE user_id = ? AND origin != 'external' AND cage != '' ORDER BY id
    `).all(uid) as Array<{ id: string; name: string; tattoo: string; status: string; cage: string }>)
      .filter((rabbit) => normalize(rabbit.cage) === normalize(cage.code));
    return {
      code: cage.code,
      section: cage.section,
      occupants: occupants.map(({ id, name, tattoo, status }) => ({ id, name, tattoo, status })),
      revision: createHash('sha256').update(JSON.stringify([cage, occupants])).digest('hex'),
    };
  }

  router.get('/barn/cages/:id/deletion-impact', (req: AuthRequest, res) => {
    const impact = cageDeletionImpact(req.userId!, String(req.params.id));
    if (!impact) { res.status(404).json({ error: 'Cage not found' }); return; }
    res.set('Cache-Control', 'no-store').json(impact);
  });

  router.delete('/barn/cages/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const id = String(req.params.id);
    const status = db.transaction(() => {
      const current = cageDeletionImpact(uid, id);
      if (!current) return 404;
      // Legacy clients may remove only an empty cage; any assignment must be reviewed.
      if (req.query.preview === undefined ? current.occupants.length > 0 : req.query.preview !== current.revision) {
        return 409;
      }
      db.prepare('DELETE FROM barn_cages WHERE id = ? AND user_id = ?').run(id, uid);
      return 200;
    })();
    if (status === 404) { res.status(404).json({ error: 'Cage not found' }); return; }
    if (status === 409) { res.status(409).json({ error: 'Cage assignments changed or were not reviewed. Refresh the deletion preview before trying again.' }); return; }
    res.json({ ok: true });
  });

  // --- FEED, HAY & SUPPLY INVENTORY ---
  function recentInventoryAdjustments(uid: string, itemId: string): InventoryAdjustmentRow[] {
    return db.prepare(`
      SELECT * FROM inventory_adjustments WHERE user_id = ? AND item_id = ?
      ORDER BY created_at DESC, rowid DESC LIMIT 8
    `).all(uid, itemId) as InventoryAdjustmentRow[];
  }

  function recordInventoryAdjustment(data: {
    item: { id: string; user_id: string; quantity: number; last_restocked_at: string | null };
    nextQty: number; unit: string; restockedAt: string | null; reason: string;
    kind: InventoryAdjustmentRow['kind']; undoOf?: string; now: string;
  }) {
    db.prepare(`
      INSERT INTO inventory_adjustments (
        id, item_id, user_id, quantity_before, quantity_after, unit,
        kind, reason, restocked_before, restocked_after, undo_of, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(newId('iad'), data.item.id, data.item.user_id, data.item.quantity, data.nextQty, data.unit,
      data.kind, data.reason, data.item.last_restocked_at, data.restockedAt, data.undoOf || null, data.now);
  }

  router.get('/barn/inventory', (req: AuthRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM inventory_items WHERE user_id = ? AND (? = 1 OR archived_at IS NULL) ORDER BY (quantity <= reorder_level) DESC, category ASC, name ASC')
      .all(req.userId, req.query.includeArchived === 'true' ? 1 : 0);
    const recent = db.prepare(`
      SELECT * FROM (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY item_id ORDER BY created_at DESC, rowid DESC) AS recency
        FROM inventory_adjustments WHERE user_id = ?
      ) WHERE recency <= 8 ORDER BY item_id, recency
    `).all(req.userId) as InventoryAdjustmentRow[];
    const byItem = new Map<string, InventoryAdjustmentRow[]>();
    for (const event of recent) {
      const entries = byItem.get(event.item_id) || [];
      entries.push(event);
      byItem.set(event.item_id, entries);
    }
    res.json(rows.map((row) => mapInventory(row, byItem.get(row.id))));
  });

  router.post('/barn/inventory', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const b = req.body || {};
    if (!b.name) {
      res.status(400).json({ error: 'Item name is required' });
      return;
    }
    const id = newId('inv');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO inventory_items (
        id, user_id, name, category, quantity, unit, reorder_level,
        unit_cost_cents, supplier, last_restocked_at, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      uid,
      String(b.name).trim(),
      b.category || 'feed',
      Number(b.quantity ?? 0),
      String(b.unit || 'bags'),
      Number(b.reorderLevel ?? 2),
      b.unitCostCents !== undefined && b.unitCostCents !== null ? Number(b.unitCostCents) : null,
      String(b.supplier || ''),
      b.lastRestockedAt || now.slice(0, 10),
      String(b.notes || ''),
      now
    );
    res.status(201).json(mapInventory(db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id)));
  });

  router.put('/barn/inventory/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Inventory item not found' });
      return;
    }
    if (existing.archived_at) {
      res.status(409).json({ error: 'Restore this archived item before adjusting its inventory.' });
      return;
    }
    const b = req.body || {};
    const now = new Date().toISOString();
    const respond = () => res.json(mapInventory(
      db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(existing.id),
      recentInventoryAdjustments(uid, existing.id),
    ));

    // The existing durable outbox may wrap this PUT in its own transaction.
    const withAdjustment = (write: () => void) => {
      db.exec('SAVEPOINT inventory_adjustment');
      try {
        write();
        db.exec('RELEASE inventory_adjustment');
      } catch (error) {
        db.exec('ROLLBACK TO inventory_adjustment; RELEASE inventory_adjustment');
        throw error;
      }
    };

    if (b.undoAdjustmentId !== undefined) {
      if (typeof b.undoAdjustmentId !== 'string' || Object.keys(b).length !== 1) {
        res.status(400).json({ error: 'Undo must identify one inventory adjustment.' });
        return;
      }
      const [latest] = recentInventoryAdjustments(uid, existing.id);
      const deadline = latest && adjustmentUndoDeadline(latest);
      if (!latest || latest.id !== b.undoAdjustmentId || !deadline || Date.now() > deadline ||
          existing.quantity !== latest.quantity_after || existing.unit !== latest.unit) {
        res.status(409).json({ error: 'This adjustment can no longer be undone. You can correct the quantity manually.' });
        return;
      }
      const restockedAt = existing.last_restocked_at === latest.restocked_after
        ? latest.restocked_before : existing.last_restocked_at;
      withAdjustment(() => {
        db.prepare('UPDATE inventory_items SET quantity = ?, last_restocked_at = ? WHERE id = ? AND user_id = ?')
          .run(latest.quantity_before, restockedAt, existing.id, uid);
        recordInventoryAdjustment({
          item: existing, nextQty: latest.quantity_before, unit: existing.unit, restockedAt,
          kind: 'undo', reason: `Undo: ${latest.reason}`, undoOf: latest.id, now,
        });
      });
      respond();
      return;
    }

    if ((b.delta !== undefined && (typeof b.delta !== 'number' || !Number.isFinite(b.delta))) ||
        (b.quantity !== undefined && (typeof b.quantity !== 'number' || !Number.isFinite(b.quantity))) ||
        (b.delta !== undefined && b.quantity !== undefined)) {
      res.status(400).json({ error: 'Enter a valid inventory quantity or adjustment.' });
      return;
    }
    if (b.adjustmentReason !== undefined && (typeof b.adjustmentReason !== 'string' || b.adjustmentReason.trim().length > 100)) {
      res.status(400).json({ error: 'Inventory adjustment reasons are limited to 100 characters.' });
      return;
    }
    const nextQty = b.delta !== undefined ? Math.max(0, existing.quantity + b.delta)
      : b.quantity !== undefined ? Math.max(0, b.quantity) : existing.quantity;
    if (!Number.isFinite(nextQty)) {
      res.status(400).json({ error: 'The resulting quantity is too large.' });
      return;
    }
    const restockedAt = b.lastRestockedAt !== undefined ? b.lastRestockedAt
      : nextQty > existing.quantity ? now.slice(0, 10) : existing.last_restocked_at;
    const unit = b.unit ?? existing.unit;
    const isQuickTap = (b.delta === 1 || b.delta === -1) &&
      Object.keys(b).every((key) => key === 'delta' || key === 'adjustmentReason');
    const kind = isQuickTap ? (b.delta > 0 ? 'restock' : 'use') : 'manual';
    const reason = b.adjustmentReason?.trim() ||
      (kind === 'restock' ? 'Restocked' : kind === 'use' ? 'Used supplies' : 'Manual quantity correction');

    withAdjustment(() => {
      db.prepare(`
        UPDATE inventory_items SET
          name = ?, category = ?, quantity = ?, unit = ?, reorder_level = ?,
          unit_cost_cents = ?, supplier = ?, last_restocked_at = ?, notes = ?
        WHERE id = ? AND user_id = ?
      `).run(
        b.name ?? existing.name,
        b.category ?? existing.category,
        nextQty,
        unit,
        b.reorderLevel !== undefined ? Number(b.reorderLevel) : existing.reorder_level,
        b.unitCostCents !== undefined ? b.unitCostCents : existing.unit_cost_cents,
        b.supplier ?? existing.supplier,
        restockedAt,
        b.notes ?? existing.notes,
        existing.id,
        uid
      );
      if (nextQty !== existing.quantity) recordInventoryAdjustment({
        item: existing, nextQty, unit, restockedAt, reason, kind, now,
      });
    });
    respond();
  });

  router.post('/barn/inventory/:id/archive', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const id = String(req.params.id);
    const archived = req.body?.archived;
    if (typeof archived !== 'boolean') {
      res.status(400).json({ error: 'Choose whether to archive or restore the item.' });
      return;
    }
    const row = db.prepare(`
      UPDATE inventory_items SET archived_at = CASE WHEN ? = 1 THEN COALESCE(archived_at, ?) ELSE NULL END
      WHERE id = ? AND user_id = ? RETURNING *
    `).get(archived ? 1 : 0, new Date().toISOString(), id, uid);
    if (!row) { res.status(404).json({ error: 'Inventory item not found' }); return; }
    res.json(mapInventory(row, recentInventoryAdjustments(uid, id)));
  });

  router.delete('/barn/inventory/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const id = String(req.params.id);
    // Guard in the deletion statement itself: even an older client cannot cascade away history.
    const info = db.prepare(`
      DELETE FROM inventory_items WHERE id = ? AND user_id = ?
        AND NOT EXISTS (SELECT 1 FROM inventory_adjustments a WHERE a.item_id = inventory_items.id)
    `).run(id, uid);
    if (info.changes === 0) {
      if (!db.prepare('SELECT 1 FROM inventory_items WHERE id = ? AND user_id = ?').get(id, uid)) {
        res.status(404).json({ error: 'Inventory item not found' });
      } else {
        res.status(409).json({ error: 'This item has quantity history. Archive it to preserve those records.' });
      }
      return;
    }
    res.json({ ok: true });
  });

  // --- PRODUCTION & HARVEST ANALYTICS REPORTS ---
  router.get('/reports/production', (req: AuthRequest, res) => {
    const uid = req.userId!;

    const parseDate = (value: unknown) => {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
      const date = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
    };
    const start = parseDate(req.query.start);
    const end = parseDate(req.query.end);
    if ((req.query.start !== undefined && !start) || (req.query.end !== undefined && !end) || (start && end && start > end)) {
      res.status(400).json({ error: 'Enter a valid reporting date range (YYYY-MM-DD).' });
      return;
    }
    const inPeriod = (date: string) => (!start || date >= start) && (!end || date <= end);

    const breeders = db.prepare(`
      SELECT id, prefix, name, tattoo, sex, breed, variety, status
      FROM rabbits
      WHERE user_id = ? AND origin != 'external'
      ORDER BY name ASC
    `).all(uid) as any[];

    const litters = db.prepare('SELECT * FROM litters WHERE user_id = ?').all(uid)
      .filter((l) => inPeriod(l.kindle_date || l.bred_date));
    const litterIds = new Set(litters.map((l) => l.id));
    const kits = db.prepare('SELECT * FROM kits WHERE user_id = ?').all(uid)
      .filter((k) => litterIds.has(k.litter_id));
    const txs = db.prepare('SELECT * FROM transactions WHERE user_id = ?').all(uid).filter((tx) => inPeriod(tx.date));

    const kitsByLitter = new Map<string, any[]>();
    for (const k of kits) {
      const list = kitsByLitter.get(k.litter_id) ?? [];
      list.push(k);
      kitsByLitter.set(k.litter_id, list);
    }

    const breederStats = breeders
      .map((b) => {
        const bLitters = litters.filter((l) => l.sire_id === b.id || l.dam_id === b.id);
        const kindledLitters = bLitters.filter((l) => l.kindle_date || l.born_alive > 0);
        const totalBornAlive = kindledLitters.reduce((s, l) => s + Number(l.born_alive || 0), 0);
        const totalBornDead = kindledLitters.reduce((s, l) => s + Number(l.born_dead || 0), 0);

        const allKits = bLitters.flatMap((l) => kitsByLitter.get(l.id) ?? []);
        const livingKits = allKits.filter((k) => k.status !== 'died');
        const survivalDenom = Math.max(totalBornAlive, allKits.length);
        const survivalPercent = survivalDenom > 0 ? Math.round((livingKits.length / survivalDenom) * 1000) / 10 : null;
        const avgBornAlive = kindledLitters.length > 0 ? Math.round((totalBornAlive / kindledLitters.length) * 10) / 10 : 0;

        const weighed = livingKits.filter((k) => k.current_weight_grams > 0);
        const avgKitWeightGrams =
          weighed.length > 0
            ? Math.round(weighed.reduce((s, k) => s + Number(k.current_weight_grams), 0) / weighed.length)
            : null;

        const bTxs = txs.filter((t) => t.rabbit_id === b.id);
        const incomeCents = bTxs.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount_cents), 0);
        const expenseCents = bTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount_cents), 0);

        return {
          rabbitId: b.id,
          name: `${b.prefix ? `${b.prefix} ` : ''}${b.name}`,
          tattoo: b.tattoo,
          sex: b.sex,
          breed: b.breed,
          status: b.status,
          totalLitters: bLitters.length,
          kindledLitters: kindledLitters.length,
          totalBornAlive,
          totalBornDead,
          avgBornAlive,
          survivalPercent,
          avgKitWeightGrams,
          netCents: incomeCents - expenseCents,
        };
      })
      .filter((s) => s.totalLitters > 0 || s.netCents !== 0)
      .sort((a, b) => b.totalBornAlive - a.totalBornAlive || b.netCents - a.netCents);

    // Harvest & Meat Yield Summary
    const butcheredKits = kits.filter((k) => k.status === 'butchered');
    const harvestedWithWeights = butcheredKits.filter((k) => k.live_weight_grams > 0 && k.dressed_weight_grams > 0);
    const totalLiveGrams = harvestedWithWeights.reduce((s, k) => s + Number(k.live_weight_grams), 0);
    const totalDressedGrams = harvestedWithWeights.reduce((s, k) => s + Number(k.dressed_weight_grams), 0);
    const avgDressOutPercent = totalLiveGrams > 0 ? Math.round((totalDressedGrams / totalLiveGrams) * 1000) / 10 : null;

    // Herd breakdown by Breed
    const breedMap = new Map<string, { breed: string; active: number; bucks: number; does: number; forSale: number }>();
    for (const r of breeders) {
      if (!['active', 'junior', 'for_sale'].includes(r.status)) continue;
      const key = r.breed || 'Unspecified';
      const entry = breedMap.get(key) ?? { breed: key, active: 0, bucks: 0, does: 0, forSale: 0 };
      entry.active += 1;
      if (r.sex === 'buck') entry.bucks += 1;
      if (r.sex === 'doe') entry.does += 1;
      if (r.status === 'for_sale') entry.forSale += 1;
      breedMap.set(key, entry);
    }

    const totalLittersCount = litters.length;
    const totalKitsBornAlive = litters.reduce((s, l) => s + Number(l.born_alive || 0), 0);
    const totalKitsBornDead = litters.reduce((s, l) => s + Number(l.born_dead || 0), 0);

    res.json({
      period: { start, end },
      overview: {
        totalLitters: totalLittersCount,
        totalKitsBornAlive,
        totalKitsBornDead,
        avgLitterSize:
          totalLittersCount > 0 ? Math.round((totalKitsBornAlive / totalLittersCount) * 10) / 10 : 0,
      },
      breederLeaderboard: breederStats,
      harvest: {
        butcheredCount: butcheredKits.length,
        weighedHarvestCount: harvestedWithWeights.length,
        totalLiveGrams: Math.round(totalLiveGrams),
        totalDressedGrams: Math.round(totalDressedGrams),
        avgDressOutPercent,
      },
      herdByBreed: Array.from(breedMap.values()).sort((a, b) => b.active - a.active),
    });
  });

  return router;
}

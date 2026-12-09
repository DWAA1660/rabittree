import { Router } from 'express';
import {
  analyzePedigree,
  buildPedigreeTree,
  localDateKey,
  type PedigreeAnalysis,
  type PedigreeNode,
  type PedigreeTransfer,
  type Rabbit,
} from '@rabbittree/shared';
import type { DB } from '../db.js';
import { config } from '../config.js';
import { newId, newToken, requireAuth, verifySessionToken, type AuthRequest } from '../auth.js';
import { mapRabbit } from '../mappers.js';

interface SnapshotPhoto {
  photoUrl: string;
  takenDate: string;
  ageLabel: string;
  tag: string;
  caption: string;
}

interface TransferSnapshot {
  tree: PedigreeNode;
  analysis: PedigreeAnalysis;
  rootPhotoUrl: string | null;
  rootNotes: string;
  photos: SnapshotPhoto[];
  capturedAt: string;
}

function countUniqueAncestors(node: PedigreeNode | null, seen = new Set<string>(), isRoot = true): number {
  if (!node) return 0;
  if (!isRoot && node.id) {
    seen.add(node.id);
  }
  countUniqueAncestors(node.sire, seen, false);
  countUniqueAncestors(node.dam, seen, false);
  return seen.size;
}

function mapTransferRow(row: any): PedigreeTransfer {
  return {
    id: row.id,
    transferToken: row.transfer_token,
    sellerUserId: row.seller_user_id,
    sellerRabbitryName: row.seller_rabbitry_name || 'RabbitTree Breeder',
    sellerSlug: row.seller_slug || '',
    sellerOwnerName: row.seller_owner_name || '',
    sellerLocation: row.seller_location || '',
    sellerAvatarUrl: row.seller_avatar_url || null,
    recipientUserId: row.recipient_user_id || null,
    recipientRabbitryName: row.recipient_rabbitry_name || null,
    recipientSlug: row.recipient_slug || null,
    buyerName: row.buyer_name || '',
    buyerEmail: row.buyer_email || '',
    sourceRabbitId: row.source_rabbit_id || null,
    importedRabbitId: row.imported_rabbit_id || null,
    rabbitName: row.rabbit_name,
    rabbitPrefix: row.rabbit_prefix || '',
    rabbitBreed: row.rabbit_breed || '',
    rabbitVariety: row.rabbit_variety || '',
    rabbitTattoo: row.rabbit_tattoo || '',
    rabbitSex: row.rabbit_sex || 'unknown',
    rabbitPhotoUrl: row.rabbit_photo_url || null,
    salePriceCents: row.sale_price_cents !== null && row.sale_price_cents !== undefined ? Number(row.sale_price_cents) : null,
    notes: row.notes || '',
    status: row.status,
    ancestorsCount: Number(row.ancestors_count || 0),
    photosCount: Number(row.photos_count || 0),
    createdAt: row.created_at,
    acceptedAt: row.accepted_at || null,
  };
}

const TRANSFER_SELECT = `
  SELECT t.*,
    ss.name as seller_rabbitry_name, ss.slug as seller_slug, ss.owner_name as seller_owner_name,
    ss.location as seller_location, ss.avatar_url as seller_avatar_url,
    rs.name as recipient_rabbitry_name, rs.slug as recipient_slug
  FROM pedigree_transfers t
  LEFT JOIN rabbitry_settings ss ON ss.user_id = t.seller_user_id
  LEFT JOIN rabbitry_settings rs ON rs.user_id = t.recipient_user_id
`;

export function createPedigreeTransferRecord(
  db: DB,
  sellerUserId: string,
  opts: {
    rabbitId: string;
    recipientUserId?: string | null;
    buyerName?: string;
    buyerEmail?: string;
    salePriceCents?: number | null;
    markSold?: boolean;
    recordSaleTransaction?: boolean;
    includePhotoLog?: boolean;
    notes?: string;
  }
): PedigreeTransfer {
  const rabbitRow = db
    .prepare('SELECT * FROM rabbits WHERE id = ? AND user_id = ?')
    .get(opts.rabbitId, sellerUserId) as any;
  if (!rabbitRow) {
    throw new Error('Rabbit not found');
  }

  // Load seller's full rabbit map to capture an immutable 8-generation pedigree snapshot
  const allRows = db.prepare(`
    SELECT r.*,
      (SELECT COUNT(*) FROM show_records sr WHERE sr.rabbit_id = r.id AND sr.won_leg = 1) as legs_count
    FROM rabbits r
    WHERE r.user_id = ?
  `).all(sellerUserId);

  const map = new Map<string, Rabbit>(allRows.map((r: any) => [r.id, mapRabbit(r)]));
  const root = map.get(rabbitRow.id)!;
  const tree = buildPedigreeTree(root.id, map, 8)!;
  const analysis = analyzePedigree(root.sireId, root.damId, map, 6);
  const ancestorsCount = countUniqueAncestors(tree);

  const buyerEmail = String(opts.buyerEmail || '').trim();
  let recipientUserId: string | null = opts.recipientUserId ? String(opts.recipientUserId).trim() : null;

  // Auto-link recipient if buyer email belongs to an existing RabbitTree account (other than seller)
  if (!recipientUserId && buyerEmail) {
    const matched = db
      .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)')
      .get(buyerEmail) as any;
    if (matched && matched.id !== sellerUserId) {
      recipientUserId = matched.id;
    }
  }
  if (recipientUserId === sellerUserId) {
    throw new Error('Cannot transfer a pedigree to your own rabbitry');
  }

  let buyerName = String(opts.buyerName || '').trim();
  if (!buyerName && recipientUserId) {
    const recSettings = db
      .prepare('SELECT name, owner_name FROM rabbitry_settings WHERE user_id = ?')
      .get(recipientUserId) as any;
    if (recSettings) {
      buyerName = recSettings.name || recSettings.owner_name || '';
    }
  }

  const salePriceCents =
    opts.salePriceCents !== undefined && opts.salePriceCents !== null && Number.isFinite(Number(opts.salePriceCents))
      ? Math.max(0, Math.round(Number(opts.salePriceCents)))
      : root.priceCents;

  const includePhotoLog = opts.includePhotoLog !== false;
  const photoRows = includePhotoLog
    ? (db
        .prepare('SELECT * FROM rabbit_photos WHERE rabbit_id = ? AND user_id = ? ORDER BY taken_date ASC, created_at ASC')
        .all(root.id, sellerUserId) as any[])
    : [];

  const photos: SnapshotPhoto[] = photoRows.map((p) => ({
    photoUrl: p.photo_url,
    takenDate: p.taken_date,
    ageLabel: p.age_label || '',
    tag: p.tag || 'general',
    caption: p.caption || '',
  }));

  const id = newId('xfr');
  const token = newToken();
  const now = new Date().toISOString();
  const snapshot: TransferSnapshot = {
    tree,
    analysis,
    rootPhotoUrl: root.photoUrl,
    rootNotes: root.notes,
    photos,
    capturedAt: now,
  };

  db.prepare(`
    INSERT INTO pedigree_transfers (
      id, transfer_token, seller_user_id, recipient_user_id,
      buyer_name, buyer_email, source_rabbit_id,
      rabbit_name, rabbit_prefix, rabbit_breed, rabbit_variety, rabbit_tattoo, rabbit_sex, rabbit_photo_url,
      sale_price_cents, notes, snapshot_json, ancestors_count, photos_count, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
  `).run(
    id,
    token,
    sellerUserId,
    recipientUserId,
    buyerName.slice(0, 120),
    buyerEmail.slice(0, 160),
    root.id,
    root.name,
    root.prefix,
    root.breed,
    root.variety,
    root.tattoo,
    root.sex,
    root.photoUrl,
    salePriceCents,
    String(opts.notes || '').slice(0, 1000),
    JSON.stringify(snapshot),
    ancestorsCount,
    photos.length,
    now
  );

  // Mark seller's rabbit as sold (preserving their historical breeding & litter records!)
  if (opts.markSold !== false) {
    db.prepare(`
      UPDATE rabbits
      SET status = 'sold', is_public_for_sale = 0, price_cents = COALESCE(?, price_cents), updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(salePriceCents, now, root.id, sellerUserId);
  }

  // Optionally log the sale income in the seller's ledger
  if (opts.recordSaleTransaction && salePriceCents && salePriceCents > 0) {
    db.prepare(`
      INSERT INTO transactions (id, user_id, type, category, amount_cents, date, rabbit_id, description, created_at)
      VALUES (?, ?, 'income', 'Rabbit Sale', ?, ?, ?, ?, ?)
    `).run(
      newId('tx'),
      sellerUserId,
      salePriceCents,
      now.slice(0, 10),
      root.id,
      `Sold & transferred ${root.prefix ? `${root.prefix} ` : ''}${root.name}${buyerName ? ` to ${buyerName}` : ''}`,
      now
    );
  }

  const created = db.prepare(`${TRANSFER_SELECT} WHERE t.id = ?`).get(id);
  return mapTransferRow(created);
}

function buyerPurchaseLedgerPreview(db: DB, buyerId: string, amountCents: number, at = new Date()) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
  const prefs = db.prepare('SELECT currency, time_zone FROM rabbitry_settings WHERE user_id = ?').get(buyerId) as
    { currency?: string | null; time_zone?: string | null } | undefined;
  const configuredCurrency = prefs?.currency?.toUpperCase() ?? '';
  const currency = /^[A-Z]{3}$/.test(configuredCurrency) ? configuredCurrency : 'USD';
  let date = localDateKey(at, 'UTC');
  if (prefs?.time_zone) {
    try { date = localDateKey(at, prefs.time_zone); }
    catch { /* Legacy invalid zones use UTC. */ }
  }
  return { amountCents, currency, date };
}

export function createTransfersRouter(db: DB): Router {
  const router = Router();

  // PUBLIC (optional auth): Preview a pedigree transfer & full 8-gen tree by claim token
  router.get('/public/transfers/:token', (req, res) => {
    const row = db
      .prepare(`${TRANSFER_SELECT} WHERE t.transfer_token = ?`)
      .get(req.params.token) as any;
    if (!row) {
      res.status(404).json({ error: 'Pedigree transfer link not found' });
      return;
    }

    let viewerId: string | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const payload = verifySessionToken(authHeader.slice(7), db);
        viewerId = payload.sub;
      } catch {
        viewerId = null;
      }
    }

    let snapshot: TransferSnapshot | null = null;
    try {
      snapshot = JSON.parse(row.snapshot_json);
    } catch {
      snapshot = null;
    }

    const transfer = mapTransferRow(row);
    const canAccept =
      transfer.status === 'pending' &&
      viewerId !== null &&
      viewerId !== transfer.sellerUserId &&
      (!transfer.recipientUserId || transfer.recipientUserId === viewerId);

    res.set('Cache-Control', 'private, no-store');
    res.vary('Authorization');
    res.json({
      transfer,
      tree: snapshot?.tree || null,
      analysis: snapshot?.analysis || null,
      photos: snapshot?.photos || [],
      isSeller: viewerId === transfer.sellerUserId,
      canAccept,
      purchaseLedgerPreview: canAccept && viewerId
        ? buyerPurchaseLedgerPreview(db, viewerId, Number(transfer.salePriceCents ?? 0))
        : null,
    });
  });

  // List incoming & sent pedigree transfers
  router.get('/transfers', requireAuth, (req: AuthRequest, res) => {
    const uid = req.userId!;
    const userRow = db.prepare('SELECT email FROM users WHERE id = ?').get(uid) as any;
    const myEmail = String(userRow?.email || '').toLowerCase();

    const sentRows = db
      .prepare(`${TRANSFER_SELECT} WHERE t.seller_user_id = ? ORDER BY t.created_at DESC LIMIT 100`)
      .all(uid);

    const incomingRows = db
      .prepare(`
        ${TRANSFER_SELECT}
        WHERE t.seller_user_id != ?
          AND (t.recipient_user_id = ? OR (t.buyer_email != '' AND LOWER(t.buyer_email) = ?))
        ORDER BY CASE t.status WHEN 'pending' THEN 0 ELSE 1 END, t.created_at DESC
        LIMIT 100
      `)
      .all(uid, uid, myEmail);

    res.json({
      incoming: incomingRows.map(mapTransferRow),
      sent: sentRows.map(mapTransferRow),
    });
  });

  // Create a new pedigree transfer (Sell & Transfer Pedigree)
  router.post('/transfers', requireAuth, (req: AuthRequest, res) => {
    const uid = req.userId!;
    const b = req.body || {};
    if (!b.rabbitId) {
      res.status(400).json({ error: 'rabbitId is required' });
      return;
    }
    try {
      const transfer = createPedigreeTransferRecord(db, uid, {
        rabbitId: String(b.rabbitId),
        recipientUserId: b.recipientUserId || null,
        buyerName: b.buyerName || '',
        buyerEmail: b.buyerEmail || '',
        salePriceCents: b.salePriceCents !== undefined && b.salePriceCents !== null ? Number(b.salePriceCents) : null,
        markSold: b.markSold !== false,
        recordSaleTransaction: Boolean(b.recordSaleTransaction),
        includePhotoLog: b.includePhotoLog !== false,
        notes: b.notes || '',
      });
      res.status(201).json(transfer);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Could not create pedigree transfer' });
    }
  });

  // Accept a pending transfer & deep-clone the rabbit + full 8-gen pedigree into buyer's barn
  router.post('/transfers/:token/accept', requireAuth, (req: AuthRequest, res) => {
    const uid = req.userId!;
    const row = db
      .prepare(`${TRANSFER_SELECT} WHERE t.transfer_token = ?`)
      .get(req.params.token) as any;

    if (!row) {
      res.status(404).json({ error: 'Pedigree transfer not found' });
      return;
    }
    if (row.status !== 'pending') {
      res.status(400).json({ error: `This transfer has already been ${row.status}` });
      return;
    }
    if (row.seller_user_id === uid) {
      res.status(400).json({ error: 'You cannot accept your own outgoing transfer' });
      return;
    }
    if (row.recipient_user_id && row.recipient_user_id !== uid) {
      res.status(403).json({ error: 'This pedigree transfer was addressed to a different RabbitTree account' });
      return;
    }

    let snapshot: TransferSnapshot;
    try {
      snapshot = JSON.parse(row.snapshot_json);
      if (!snapshot?.tree) throw new Error('Invalid snapshot');
    } catch {
      res.status(500).json({ error: 'Pedigree snapshot data is corrupted' });
      return;
    }

    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    const sellerName = row.seller_rabbitry_name || 'Seller Rabbitry';
    const buyerStatus = req.body?.status === 'junior' ? 'junior' : 'active';
    const buyerCage = String(req.body?.cage || '').trim();
    const recordPurchaseExpense = Boolean(req.body?.recordPurchaseExpense);
    const purchaseLedger = recordPurchaseExpense
      ? buyerPurchaseLedgerPreview(db, uid, Number(row.sale_price_cents ?? 0), new Date(now))
      : null;
    const expectedLedger = req.body?.expectedPurchaseLedger;
    // Older clients omit the preview. New clients confirm the current server values before importing.
    if (recordPurchaseExpense && expectedLedger !== undefined && (
      !purchaseLedger || !expectedLedger || expectedLedger.amountCents !== purchaseLedger.amountCents ||
      expectedLedger.currency !== purchaseLedger.currency || expectedLedger.date !== purchaseLedger.date
    )) {
      res.status(409).json({
        code: 'purchase_ledger_preview_changed',
        error: 'The purchase ledger preview changed. Review the new amount, currency and date before importing.',
      });
      return;
    }

    const insertRabbitStmt = db.prepare(`
      INSERT INTO rabbits (
        id, user_id, prefix, name, breeder_name, tattoo, registration_number, gc_number,
        sex, breed, variety, genotype, dob, acquired_date, weight_grams, cage,
        status, origin, sire_id, dam_id, price_cents, is_public_for_sale, is_pedigree_public,
        photo_url, notes, share_token, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const findExistingExternalStmt = db.prepare(`
      SELECT id FROM rabbits
      WHERE user_id = ? AND origin = 'external'
        AND LOWER(name) = LOWER(?) AND LOWER(tattoo) = LOWER(?) AND LOWER(breed) = LOWER(?)
      LIMIT 1
    `);

    // Memoize cloned nodes within this transfer so linebred shared ancestors stay linked
    const clonedBySourceId = new Map<string, string>();
    let importedAncestorsCount = 0;

    function cloneNode(node: PedigreeNode | null, isRoot: boolean): string | null {
      if (!node) return null;

      if (!isRoot && node.id && clonedBySourceId.has(node.id)) {
        return clonedBySourceId.get(node.id)!;
      }

      const sireId = cloneNode(node.sire, false);
      const damId = cloneNode(node.dam, false);

      // Deduplicate external ancestors when tattoo is present so siblings share pedigree nodes
      if (!isRoot && node.tattoo && node.tattoo.trim()) {
        const existing = findExistingExternalStmt.get(uid, node.name, node.tattoo, node.breed) as any;
        if (existing) {
          if (node.id) clonedBySourceId.set(node.id, existing.id);
          return existing.id;
        }
      }

      const newRabbitId = newId('rab');
      const rootNotes = isRoot
        ? [snapshot.rootNotes, `Transferred from ${sellerName} on ${today}${row.notes ? ` — ${row.notes}` : ''}`]
            .filter(Boolean)
            .join('\n')
        : '';

      insertRabbitStmt.run(
        newRabbitId,
        uid,
        node.prefix || '',
        node.name,
        node.breederName || (isRoot ? sellerName : ''),
        node.tattoo || '',
        node.registrationNumber || '',
        node.gcNumber || '',
        node.sex || 'unknown',
        node.breed || '',
        node.variety || '',
        node.genotype || '',
        node.dob || null,
        isRoot ? today : null,
        node.weightGrams ?? null,
        isRoot ? buyerCage : '',
        isRoot ? buyerStatus : 'archived',
        isRoot ? 'purchased' : 'external',
        sireId,
        damId,
        null,
        0,
        1,
        isRoot ? snapshot.rootPhotoUrl || row.rabbit_photo_url || null : null,
        rootNotes,
        newToken(),
        now,
        now
      );

      if (node.id) clonedBySourceId.set(node.id, newRabbitId);
      if (!isRoot) importedAncestorsCount += 1;
      return newRabbitId;
    }

    const importedRabbitId = cloneNode(snapshot.tree, true)!;

    // Clone all transferred photo log entries into the buyer's barn
    let importedPhotosCount = 0;
    const snapshotPhotos = Array.isArray(snapshot.photos) ? snapshot.photos : [];
    if (snapshotPhotos.length > 0) {
      const insertPhotoStmt = db.prepare(`
        INSERT INTO rabbit_photos (id, rabbit_id, user_id, photo_url, taken_date, age_label, tag, caption, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const p of snapshotPhotos) {
        if (!p.photoUrl) continue;
        insertPhotoStmt.run(
          newId('pho'),
          importedRabbitId,
          uid,
          p.photoUrl,
          p.takenDate || today,
          p.ageLabel || '',
          p.tag || 'general',
          p.caption || '',
          now
        );
        importedPhotosCount += 1;
      }
    }

    // Optional purchase expense in buyer's ledger
    if (purchaseLedger) {
      db.prepare(`
        INSERT INTO transactions (id, user_id, type, category, amount_cents, date, rabbit_id, description, created_at)
        VALUES (?, ?, 'expense', 'Rabbit Purchase', ?, ?, ?, ?, ?)
      `).run(
        newId('tx'),
        uid,
        purchaseLedger.amountCents,
        purchaseLedger.date,
        importedRabbitId,
        `Purchased ${row.rabbit_prefix ? `${row.rabbit_prefix} ` : ''}${row.rabbit_name} from ${sellerName}`,
        now
      );
    }

    db.prepare(`
      UPDATE pedigree_transfers
      SET status = 'accepted', recipient_user_id = ?, imported_rabbit_id = ?, accepted_at = ?
      WHERE id = ?
    `).run(uid, importedRabbitId, now, row.id);

    const updated = db.prepare(`${TRANSFER_SELECT} WHERE t.id = ?`).get(row.id);
    res.json({
      ok: true,
      transfer: mapTransferRow(updated),
      importedRabbitId,
      importedAncestorsCount,
      importedPhotosCount,
    });
  });

  // Decline an incoming pending transfer
  router.post('/transfers/:id/decline', requireAuth, (req: AuthRequest, res) => {
    const uid = req.userId!;
    const userRow = db.prepare('SELECT email FROM users WHERE id = ?').get(uid) as any;
    const myEmail = String(userRow?.email || '').toLowerCase();

    const row = db.prepare('SELECT * FROM pedigree_transfers WHERE id = ?').get(req.params.id) as any;
    if (!row || row.status !== 'pending') {
      res.status(404).json({ error: 'Pending transfer not found' });
      return;
    }
    const isRecipient =
      row.recipient_user_id === uid ||
      (row.buyer_email && String(row.buyer_email).toLowerCase() === myEmail);
    if (!isRecipient) {
      res.status(403).json({ error: 'Not authorized to decline this transfer' });
      return;
    }

    db.prepare("UPDATE pedigree_transfers SET status = 'declined' WHERE id = ?").run(row.id);
    res.json({ ok: true });
  });

  // Cancel / revoke an outgoing pending transfer
  router.post('/transfers/:id/cancel', requireAuth, (req: AuthRequest, res) => {
    const uid = req.userId!;
    const info = db
      .prepare("UPDATE pedigree_transfers SET status = 'cancelled' WHERE id = ? AND seller_user_id = ? AND status = 'pending'")
      .run(req.params.id, uid);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Pending outgoing transfer not found' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}

import fs from 'node:fs';
import path from 'node:path';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Router, type Response } from 'express';
import multer from 'multer';
import {
  analyzePedigree,
  buildPedigreeTree,
  buildVirtualOffspringPedigree,
  parseOcrPedigree,
  predictCavyOffspringColors,
  predictOffspringColors,
  rabbitCreateSchema,
  rabbitRoutePinSchema,
  rabbitUpdateSchema,
  type Rabbit,
  type RabbitRoutePin,
} from '@rabbittree/shared';
import type { DB } from '../db.js';
import { config } from '../config.js';
import { newId, newToken, requireAuth, type AuthRequest } from '../auth.js';
import { mapHealth, mapLitter, mapPelletLog, mapRabbit, mapShow, mapWeightLog } from '../mappers.js';
import { hydrateRouteRow } from '../routeMatching.js';
import { registerHerdBatchRoutes } from '../herdBatch.js';
import { duplicateActiveTattoos, type TattooCandidate } from '../tattooConflicts.js';

function tattooConflict(db: DB, req: AuthRequest, res: Response, candidate: TattooCandidate, previous?: TattooCandidate) {
  if (req.body?.allowDuplicateTattoo === true) return false;
  const matches = duplicateActiveTattoos(db, req.userId!, candidate, previous);
  if (!matches.length) return false;
  res.status(409).json({
    code: 'duplicate_active_tattoo',
    error: 'This tattoo or ear tag is already used by an active animal.',
    tattoo: candidate.tattoo,
    species: candidate.species,
    matches: matches.slice(0, 12),
    matchCount: matches.length,
  });
  return true;
}

function tattooCandidate(row: any): TattooCandidate {
  return { id: row.id, species: row.species || 'rabbit', tattoo: row.tattoo, status: row.status, origin: row.origin };
}

function loadUserRabbitMap(db: DB, userId: string): Map<string, Rabbit> {
  const rows = db.prepare(`
    SELECT r.*,
      (SELECT COUNT(*) FROM show_records sr WHERE sr.rabbit_id = r.id AND sr.won_leg = 1) as legs_count
    FROM rabbits r
    WHERE r.user_id = ?
  `).all(userId);
  return new Map(rows.map((row: any) => [row.id, mapRabbit(row)]));
}

export function createRabbitsRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);
  registerHerdBatchRoutes(router, db);

  fs.mkdirSync(config.uploadsDir, { recursive: true });
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, config.uploadsDir),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
        cb(null, `${newId('img')}${ext}`);
      },
    }),
    limits: { fileSize: 8 * 1024 * 1024 },
  });

  // List rabbits with optional filters
  router.get('/rabbits', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const { status, sex, breed, species, q, includeExternal } = req.query;

    const conditions = ['r.user_id = ?'];
    const params: any[] = [uid];

    if (includeExternal !== 'true') {
      conditions.push("r.origin != 'external'");
    }
    if (species && species !== 'all' && (species === 'rabbit' || species === 'cavy')) {
      conditions.push('r.species = ?');
      params.push(String(species));
    }
    if (status && status !== 'all') {
      conditions.push('r.status = ?');
      params.push(String(status));
    }
    if (sex && sex !== 'all') {
      conditions.push('r.sex = ?');
      params.push(String(sex));
    }
    if (breed && breed !== 'all') {
      conditions.push('r.breed = ?');
      params.push(String(breed));
    }
    if (q) {
      const like = `%${String(q).trim()}%`;
      conditions.push('(r.name LIKE ? OR r.prefix LIKE ? OR r.tattoo LIKE ? OR r.breed LIKE ? OR r.variety LIKE ? OR r.cage LIKE ?)');
      params.push(like, like, like, like, like, like);
    }

    const rows = db.prepare(`
      SELECT r.*,
        s.name as sire_name,
        d.name as dam_name,
        (SELECT COUNT(*) FROM show_records sr WHERE sr.rabbit_id = r.id AND sr.won_leg = 1) as legs_count
      FROM rabbits r
      LEFT JOIN rabbits s ON s.id = r.sire_id
      LEFT JOIN rabbits d ON d.id = r.dam_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY
        CASE r.status WHEN 'active' THEN 0 WHEN 'junior' THEN 1 WHEN 'for_sale' THEN 2 ELSE 3 END,
        r.name ASC
    `).all(...params);

    res.json(rows.map(mapRabbit));
  });

  // Paging is opt-in; older clients and unrelated tools keep the existing list contract.
  // Encode decimal runs by significant length, then digits, so TAG2 sorts before TAG10.
  db.registerTextFunction('herd_natural_key', (value) =>
    (value ?? '').trim().normalize('NFKC').toLowerCase().replace(/[0-9]+/g, (run) => {
      const digits = run.replace(/^0+(?=\d)/, '');
      return `0${String(digits.length).padStart(6, '0')}:${digits}`;
    }));
  db.registerTextFunction('herd_search_fold', (value) =>
    (value ?? '').normalize('NFKC').toLowerCase());

  router.get('/rabbits/herd-page', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const { status, sex, species, q, includeExternal, sort, scope } = req.query;
    const conditions = ['r.user_id = ?'];
    const params: string[] = [uid];
    const activeHerd = scope === 'active-herd';
    if (activeHerd || includeExternal !== 'true') conditions.push("r.origin != 'external'");
    if (activeHerd) conditions.push("r.status IN ('active', 'junior', 'for_sale')");
    if (species === 'rabbit' || species === 'cavy') {
      conditions.push('r.species = ?');
      params.push(species);
    }
    if (sex === 'buck' || sex === 'doe') {
      conditions.push('r.sex = ?');
      params.push(sex);
    }
    if (typeof status === 'string' && ['active', 'junior', 'for_sale', 'sold', 'butchered', 'archived'].includes(status)) {
      conditions.push('r.status = ?');
      params.push(status);
    }
    if (typeof q === 'string' && q.trim()) {
      const needle = q.slice(0, 120).trim().normalize('NFKC').toLowerCase();
      const columns = ['name', 'prefix', 'tattoo', 'breed', 'variety', 'cage'];
      conditions.push(`(${columns.map((key) => `instr(herd_search_fold(r.${key}), ?) > 0`).join(' OR ')})`);
      params.push(...columns.map(() => needle));
    }
    const where = conditions.join(' AND ');
    const pageSize = 48;
    const { total } = db.prepare(`SELECT COUNT(*) AS total FROM rabbits r WHERE ${where}`).get(...params) as { total: number };
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const requested = typeof req.query.page === 'string' && /^\d+$/.test(req.query.page) ? Number(req.query.page) : 1;
    const page = Math.max(1, Math.min(pages, Number.isSafeInteger(requested) ? requested : 1));
    const byName = "herd_natural_key(trim(coalesce(r.prefix, '') || ' ' || coalesce(r.name, '')))";
    const sortable = sort === 'tattoo' ? 'r.tattoo' : sort === 'cage' ? 'r.cage' : sort === 'age' ? 'r.dob' : undefined;
    const order = sortable ? `NULLIF(trim(${sortable}), '') IS NULL, herd_natural_key(${sortable}), ` : '';
    const rows = db.prepare(`
      SELECT r.*,
        s.name AS sire_name, d.name AS dam_name,
        (SELECT COUNT(*) FROM show_records sr WHERE sr.rabbit_id = r.id AND sr.won_leg = 1) AS legs_count
      FROM rabbits r
      LEFT JOIN rabbits s ON s.id = r.sire_id
      LEFT JOIN rabbits d ON d.id = r.dam_id
      WHERE ${where}
      ORDER BY ${order}${byName}, r.id
      LIMIT ? OFFSET ?
    `).all(...params, pageSize, (page - 1) * pageSize);
    const hasCavies = Boolean(db.prepare("SELECT 1 FROM rabbits WHERE user_id = ? AND species = 'cavy' LIMIT 1").get(uid));
    res.json({ items: rows.map(mapRabbit), page, pages, total, hasCavies });
  });

  router.get('/rabbits/herd-parent-choices', (req: AuthRequest, res) => {
    const choices = db.prepare(`
      SELECT id, name, prefix, tattoo, status, sex, species FROM rabbits
      WHERE user_id = ? AND sex IN ('buck', 'doe') ORDER BY id
    `).all(req.userId!);
    res.json(choices);
  });

  // Lookup rabbit by QR code / tattoo / id
  router.get('/rabbits/lookup', (req: AuthRequest, res) => {
    const code = String(req.query.code || '').trim();
    if (!code) {
      res.status(400).json({ error: 'Code is required' });
      return;
    }
    // Extract id if a full URL was scanned (e.g. https://.../rabbits/rab_xxx)
    const idMatch = code.match(/rabbits\/(rab_[a-zA-Z0-9]+)/);
    const lookupKey = idMatch ? idMatch[1] : code;
    const select = `
      SELECT r.*, s.name as sire_name, d.name as dam_name
      FROM rabbits r
      LEFT JOIN rabbits s ON s.id = r.sire_id
      LEFT JOIN rabbits d ON d.id = r.dam_id
      WHERE r.user_id = ? AND
    `;
    const exact = db.prepare(`${select} (r.id = ? OR r.share_token = ?)
      ORDER BY CASE WHEN r.id = ? THEN 0 ELSE 1 END LIMIT 1`)
      .get(req.userId, lookupKey, lookupKey, lookupKey);
    if (exact) {
      res.json(mapRabbit(exact));
      return;
    }
    const rows = idMatch ? [] : db.prepare(`${select} LOWER(TRIM(r.tattoo)) = LOWER(?)
      ORDER BY r.species, r.name, r.id`).all(req.userId, lookupKey);
    if (rows.length > 1) {
      const matches = rows.map(mapRabbit).map(({ id, name, prefix, species, cage, status, tattoo }) => ({
        id, name, prefix, species, cage, status, tattoo,
      }));
      res.status(409).json({ error: 'More than one animal has that tattoo', code: 'AMBIGUOUS_TATTOO', matches });
      return;
    }
    if (!rows.length) {
      res.status(404).json({ error: 'No rabbit matched that QR code or tattoo' });
      return;
    }
    res.json(mapRabbit(rows[0]));
  });

  // Test-Mating simulator (projected pedigree, Wright COI %, Punnett color predictions)
  router.get('/pedigrees/test-mate', (req: AuthRequest, res) => {
    const sireId = String(req.query.sireId || '');
    const damId = String(req.query.damId || '');
    if (!sireId || !damId) {
      res.status(400).json({ error: 'sireId and damId are required' });
      return;
    }

    const map = loadUserRabbitMap(db, req.userId!);
    const sire = map.get(sireId);
    const dam = map.get(damId);
    if (!sire || !dam) {
      res.status(404).json({ error: 'Sire or dam not found' });
      return;
    }

    const pedigree = buildVirtualOffspringPedigree(sireId, damId, map, 4);
    const analysis = analyzePedigree(sireId, damId, map, 6);
    const isCavy = sire.species === 'cavy' || dam.species === 'cavy';
    const predictedColors = isCavy
      ? predictCavyOffspringColors(sire.genotype, dam.genotype)
      : predictOffspringColors(sire.genotype, dam.genotype);

    res.json({
      sire,
      dam,
      pedigree,
      analysis,
      predictedColors,
    });
  });

  // Parse OCR text / bounding boxes (or optional Vision AI if GEMINI_API_KEY / OPENAI_API_KEY is set)
  router.post('/pedigrees/ocr-parse', async (req: AuthRequest, res) => {
    const { rawText = '', lines, imageSize, imageDataUrl, cells } = req.body || {};

    // Optional server-side Vision AI enhancement when user configures GEMINI_API_KEY on their VPS
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey && typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/')) {
      try {
        const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (match) {
          const mimeType = match[1];
          const base64Data = match[2];
          const prompt = `Extract this rabbit pedigree or cage card photo into strict JSON matching:
{
  "pedigree": {
    "prefix": "", "name": "", "tattoo": "", "registrationNumber": "", "gcNumber": "",
    "sex": "buck"|"doe"|"unknown", "breed": "", "variety": "", "genotype": "",
    "dob": "YYYY-MM-DD"|null, "weightGrams": number|null, "cage": "", "notes": "",
    "sire": { ...same recursive shape or null... },
    "dam": { ...same recursive shape or null... }
  }
}
Return ONLY raw JSON without markdown fences. Convert weights (lbs/oz) into grams. Extract up to 4 generations if visible.`;

          const apiResp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      { text: prompt },
                      { inline_data: { mime_type: mimeType, data: base64Data } },
                    ],
                  },
                ],
                generationConfig: { responseMimeType: 'application/json' },
              }),
            }
          );

          if (apiResp.ok) {
            const payload = (await apiResp.json()) as any;
            const textOut = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (textOut) {
              const parsedAi = JSON.parse(textOut);
              if (parsedAi?.pedigree) {
                res.json({
                  pedigree: parsedAi.pedigree,
                  detectedMode: 'vision_ai',
                  ancestorsFound: 0,
                  warnings: [],
                  engine: 'vision-ai',
                });
                return;
              }
            }
          }
        }
      } catch {
        // Gracefully fall back to local Tesseract OCR parser below
      }
    }

    const result = parseOcrPedigree({
      rawText: String(rawText || ''),
      lines: Array.isArray(lines) ? lines : undefined,
      imageSize: imageSize && typeof imageSize.width === 'number' ? imageSize : undefined,
      cells: Array.isArray(cells) ? cells.slice(0, 15) : undefined,
    });
    res.json({ ...result, engine: 'local-ocr' });
  });

  // Import a pedigree JSON tree (from another RabbitTree user / OCR photo scan)
  router.post('/pedigrees/import', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const rootNode = req.body?.pedigree;
    const targetRabbitId = req.body?.targetRabbitId ? String(req.body.targetRabbitId) : null;
    if (!rootNode || (!targetRabbitId && !rootNode.name)) {
      res.status(400).json({ error: 'Valid pedigree payload with a rabbit name is required' });
      return;
    }

    const existing = targetRabbitId
      ? db.prepare('SELECT * FROM rabbits WHERE id = ? AND user_id = ?').get(targetRabbitId, uid)
      : null;
    if (targetRabbitId && !existing) {
      res.status(404).json({ error: 'Target rabbit not found' });
      return;
    }
    const preferredSpecies = db.prepare('SELECT species_mode FROM rabbitry_settings WHERE user_id = ?').get(uid)?.species_mode;
    const species = existing?.species || (req.body.species === 'rabbit' || req.body.species === 'cavy' ? req.body.species
      : rootNode.species === 'rabbit' || rootNode.species === 'cavy' ? rootNode.species
        : preferredSpecies === 'cavies' ? 'cavy' : 'rabbit');
    const importedTattoo = String(rootNode.tattoo || '').trim();
    const previous = existing ? tattooCandidate(existing) : undefined;
    const candidate = previous
      ? { ...previous, tattoo: existing.tattoo || importedTattoo }
      : { species, tattoo: importedTattoo, status: rootNode.status || 'active', origin: 'purchased' };
    if (tattooConflict(db, req, res, candidate, previous)) return;

    const now = new Date().toISOString();
    const insertStmt = db.prepare(`
      INSERT INTO rabbits (
        id, user_id, prefix, name, species, breeder_name, tattoo, registration_number, gc_number,
        sex, breed, variety, genotype, dob, weight_grams, cage, status, origin,
        sire_id, dam_id, notes, share_token, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertWeight = db.prepare(
      'INSERT INTO weight_logs (id, rabbit_id, weight_grams, recorded_at, notes) VALUES (?, ?, ?, ?, ?)'
    );

    let ancestorsImported = 0;

    const tx = db.transaction(() => {
      function importNode(node: any, isRoot: boolean): string | null {
        if (!node || !String(node.name || '').trim()) return null;
        const sireId = node.sire ? importNode(node.sire, false) : null;
        const damId = node.dam ? importNode(node.dam, false) : null;
        const id = newId('rab');
        const weightGrams = node.weightGrams ? Number(node.weightGrams) : null;

        insertStmt.run(
          id,
          uid,
          String(node.prefix || '').trim(),
          String(node.name).trim(),
          species,
          String(node.breederName || '').trim(),
          String(node.tattoo || '').trim(),
          String(node.registrationNumber || '').trim(),
          String(node.gcNumber || '').trim(),
          node.sex || 'unknown',
          String(node.breed || '').trim(),
          String(node.variety || '').trim(),
          String(node.genotype || '').trim(),
          node.dob || null,
          weightGrams,
          isRoot ? String(node.cage || '').trim() : '',
          isRoot ? (node.status || 'active') : 'archived',
          isRoot ? 'purchased' : 'external',
          sireId,
          damId,
          String(node.notes || (isRoot ? 'Imported via pedigree / OCR scan' : 'Imported ancestor')),
          newToken(),
          now,
          now
        );

        if (isRoot && weightGrams && weightGrams > 0) {
          insertWeight.run(newId('wgt'), id, weightGrams, now.slice(0, 10), 'Imported weight');
        }
        if (!isRoot) ancestorsImported += 1;
        return id;
      }

      if (targetRabbitId && existing) {
        const sireId = rootNode.sire ? importNode(rootNode.sire, false) : existing.sire_id;
        const damId = rootNode.dam ? importNode(rootNode.dam, false) : existing.dam_id;

        db.prepare(`
          UPDATE rabbits SET
            sire_id = ?, dam_id = ?,
            breeder_name = CASE WHEN breeder_name = '' THEN ? ELSE breeder_name END,
            tattoo = CASE WHEN tattoo = '' THEN ? ELSE tattoo END,
            registration_number = CASE WHEN registration_number = '' THEN ? ELSE registration_number END,
            gc_number = CASE WHEN gc_number = '' THEN ? ELSE gc_number END,
            variety = CASE WHEN variety = '' THEN ? ELSE variety END,
            genotype = CASE WHEN genotype = '' THEN ? ELSE genotype END,
            dob = COALESCE(dob, ?),
            updated_at = ?
          WHERE id = ? AND user_id = ?
        `).run(
          sireId,
          damId,
          String(rootNode.breederName || '').trim(),
          String(rootNode.tattoo || '').trim(),
          String(rootNode.registrationNumber || '').trim(),
          String(rootNode.gcNumber || '').trim(),
          String(rootNode.variety || '').trim(),
          String(rootNode.genotype || '').trim(),
          rootNode.dob || null,
          now,
          targetRabbitId,
          uid
        );
        return targetRabbitId;
      }

      return importNode(rootNode, true);
    });

    const createdId = tx();
    const row = db.prepare('SELECT * FROM rabbits WHERE id = ?').get(createdId);
    res.status(201).json({ ...mapRabbit(row), ancestorsImported });
  });

  // Create rabbit
  router.post('/rabbits', (req: AuthRequest, res) => {
    const parsed = rabbitCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid rabbit data', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (tattooConflict(db, req, res, d)) return;
    const id = newId('rab');
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO rabbits (
        id, user_id, prefix, name, species, breeder_name, tattoo, registration_number, gc_number,
        sex, breed, variety, genotype, dob, acquired_date, weight_grams,
        cage, status, origin, sire_id, dam_id, litter_id, price_cents,
        is_public_for_sale, is_pedigree_public, route_meet_miles, notes, share_token, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, req.userId, d.prefix, d.name, d.species || 'rabbit', d.breederName, d.tattoo, d.registrationNumber, d.gcNumber,
      d.sex, d.breed, d.variety, d.genotype, d.dob, d.acquiredDate, d.weightGrams,
      d.cage, d.status, d.origin, d.sireId, d.damId, d.litterId, d.priceCents,
      d.isPublicForSale ? 1 : 0, d.isPedigreePublic === false ? 0 : 1,
      d.routeMeetMiles !== undefined ? d.routeMeetMiles : null,
      d.notes, newToken(), now, now
    );

    if (d.weightGrams && d.weightGrams > 0) {
      db.prepare('INSERT INTO weight_logs (id, rabbit_id, weight_grams, recorded_at, notes) VALUES (?, ?, ?, ?, ?)')
        .run(newId('wgt'), id, d.weightGrams, now.slice(0, 10), 'Initial recorded weight');
    }

    const row = db.prepare('SELECT * FROM rabbits WHERE id = ?').get(id);
    res.status(201).json(mapRabbit(row));
  });

  // Get single rabbit with full related details (weights, litters, health, shows, financials)
  router.get('/rabbits/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const row = db.prepare(`
      SELECT r.*, s.name as sire_name, d.name as dam_name,
        (SELECT COUNT(*) FROM show_records sr WHERE sr.rabbit_id = r.id AND sr.won_leg = 1) as legs_count
      FROM rabbits r
      LEFT JOIN rabbits s ON s.id = r.sire_id
      LEFT JOIN rabbits d ON d.id = r.dam_id
      WHERE r.id = ? AND r.user_id = ?
    `).get(req.params.id, uid);

    if (!row) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }

    const rabbit = mapRabbit(row);
    const weights = db.prepare('SELECT * FROM weight_logs WHERE rabbit_id = ? ORDER BY recorded_at ASC').all(rabbit.id).map(mapWeightLog);
    const pelletLogs = db
      .prepare('SELECT * FROM pellet_logs WHERE rabbit_id = ? AND user_id = ? ORDER BY recorded_at ASC, created_at ASC')
      .all(rabbit.id, uid)
      .map(mapPelletLog);
    const litters = db.prepare(`
      SELECT l.*,
        (SELECT COUNT(*) FROM kits k WHERE k.litter_id = l.id) as kits_count
      FROM litters l
      WHERE l.user_id = ? AND (l.sire_id = ? OR l.dam_id = ?)
      ORDER BY l.bred_date DESC
    `).all(uid, rabbit.id, rabbit.id).map(mapLitter);
    const health = db.prepare('SELECT * FROM health_records WHERE rabbit_id = ? AND user_id = ? ORDER BY date DESC').all(rabbit.id, uid).map(mapHealth);
    const shows = db.prepare('SELECT * FROM show_records WHERE rabbit_id = ? AND user_id = ? ORDER BY show_date DESC').all(rabbit.id, uid).map(mapShow);
    const financials = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) as incomeCents,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) as expenseCents
      FROM transactions WHERE user_id = ? AND rabbit_id = ?
    `).get(uid, rabbit.id) as any;

    const offspring = db.prepare(`
      SELECT * FROM rabbits WHERE user_id = ? AND (sire_id = ? OR dam_id = ?) ORDER BY dob DESC
    `).all(uid, rabbit.id, rabbit.id).map(mapRabbit);

    const photos = db.prepare(`
      SELECT * FROM rabbit_photos WHERE rabbit_id = ? AND user_id = ?
      ORDER BY taken_date DESC, created_at DESC
    `).all(rabbit.id, uid).map((p: any) => ({
      id: p.id,
      rabbitId: p.rabbit_id,
      userId: p.user_id,
      photoUrl: p.photo_url,
      takenDate: p.taken_date,
      ageLabel: p.age_label || '',
      tag: p.tag || 'general',
      caption: p.caption || '',
      isProfilePhoto: rabbit.photoUrl === p.photo_url,
      createdAt: p.created_at,
    }));

    res.json({
      rabbit,
      weights,
      pelletLogs,
      litters,
      health,
      shows,
      offspring,
      photos,
      financials: {
        incomeCents: Number(financials.incomeCents || 0),
        expenseCents: Number(financials.expenseCents || 0),
        netCents: Number(financials.incomeCents || 0) - Number(financials.expenseCents || 0),
      },
    });
  });

  // Update rabbit
  router.put('/rabbits/:id', (req: AuthRequest, res) => {
    const existing = db.prepare('SELECT * FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }

    const parsed = rabbitUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const previous = tattooCandidate(existing);
    const next = {
      ...previous,
      species: d.species ?? previous.species,
      tattoo: d.tattoo ?? previous.tattoo,
      status: d.status ?? previous.status,
      origin: d.origin ?? previous.origin,
    };
    if (tattooConflict(db, req, res, next, previous)) return;
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE rabbits SET
        prefix = ?, name = ?, species = ?, breeder_name = ?, tattoo = ?, registration_number = ?, gc_number = ?,
        sex = ?, breed = ?, variety = ?, genotype = ?, dob = ?, acquired_date = ?,
        weight_grams = ?, cage = ?, status = ?, origin = ?, sire_id = ?, dam_id = ?,
        price_cents = ?, is_public_for_sale = ?, is_pedigree_public = ?, route_meet_miles = ?, daily_pellet_oz = ?, notes = ?, updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(
      d.prefix ?? existing.prefix,
      d.name ?? existing.name,
      d.species ?? (existing.species || 'rabbit'),
      d.breederName !== undefined ? d.breederName : (existing.breeder_name || ''),
      d.tattoo ?? existing.tattoo,
      d.registrationNumber ?? existing.registration_number,
      d.gcNumber ?? existing.gc_number,
      d.sex ?? existing.sex,
      d.breed ?? existing.breed,
      d.variety ?? existing.variety,
      d.genotype ?? existing.genotype,
      d.dob !== undefined ? d.dob : existing.dob,
      d.acquiredDate !== undefined ? d.acquiredDate : existing.acquired_date,
      d.weightGrams !== undefined ? d.weightGrams : existing.weight_grams,
      d.cage ?? existing.cage,
      d.status ?? existing.status,
      d.origin ?? existing.origin,
      d.sireId !== undefined ? d.sireId : existing.sire_id,
      d.damId !== undefined ? d.damId : existing.dam_id,
      d.priceCents !== undefined ? d.priceCents : existing.price_cents,
      d.isPublicForSale === undefined ? existing.is_public_for_sale : d.isPublicForSale ? 1 : 0,
      d.isPedigreePublic === undefined ? (existing.is_pedigree_public ?? 1) : d.isPedigreePublic ? 1 : 0,
      d.routeMeetMiles !== undefined ? d.routeMeetMiles : existing.route_meet_miles,
      d.dailyPelletOz !== undefined ? d.dailyPelletOz : existing.daily_pellet_oz,
      d.notes ?? existing.notes,
      now,
      req.params.id,
      req.userId
    );

    const updated = db.prepare('SELECT * FROM rabbits WHERE id = ?').get(req.params.id);
    res.json(mapRabbit(updated));
  });

  // Delete rabbit
  router.delete('/rabbits/:id', (req: AuthRequest, res) => {
    const info = db.prepare('DELETE FROM rabbits WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Upload primary profile photo (also records into the rabbit's Photo Log so old looks are preserved!)
  router.post('/rabbits/:id/photo', upload.single('photo'), (req: AuthRequest, res) => {
    const existing = db.prepare('SELECT * FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Photo file is required' });
      return;
    }
    const currentCount = Number(
      (db.prepare('SELECT COUNT(*) as c FROM rabbit_photos WHERE rabbit_id = ? AND user_id = ?').get(req.params.id, req.userId) as any)?.c || 0
    );
    if (currentCount >= 10) {
      res.status(400).json({ error: 'Maximum of 10 photos per animal reached. Delete a photo before adding another.' });
      return;
    }
    const now = new Date().toISOString();
    const photoUrl = `/uploads/${req.file.filename}`;
    db.prepare('UPDATE rabbits SET photo_url = ?, updated_at = ? WHERE id = ?')
      .run(photoUrl, now, req.params.id);
    db.prepare(`
      INSERT INTO rabbit_photos (id, rabbit_id, user_id, photo_url, taken_date, age_label, tag, caption, created_at)
      VALUES (?, ?, ?, ?, ?, '', 'general', 'Profile photo', ?)
    `).run(newId('pho'), req.params.id, req.userId, photoUrl, now.slice(0, 10), now);
    res.json({ photoUrl });
  });

  // Photo Log: List all photos for a rabbit
  router.get('/rabbits/:id/photos', (req: AuthRequest, res) => {
    const rab = db.prepare('SELECT id, photo_url FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId) as any;
    if (!rab) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    const rows = db.prepare(`
      SELECT * FROM rabbit_photos WHERE rabbit_id = ? AND user_id = ?
      ORDER BY taken_date DESC, created_at DESC
    `).all(rab.id, req.userId);
    res.json(
      rows.map((p: any) => ({
        id: p.id,
        rabbitId: p.rabbit_id,
        userId: p.user_id,
        photoUrl: p.photo_url,
        takenDate: p.taken_date,
        ageLabel: p.age_label || '',
        tag: p.tag || 'general',
        caption: p.caption || '',
        isProfilePhoto: rab.photo_url === p.photo_url,
        createdAt: p.created_at,
      }))
    );
  });

  // Photo Log: Upload a new photo with date, age label, tag, and caption
  router.post('/rabbits/:id/photos', upload.single('photo'), (req: AuthRequest, res) => {
    const rab = db.prepare('SELECT * FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId) as any;
    if (!rab) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Photo file is required' });
      return;
    }
    const currentCount = Number(
      (db.prepare('SELECT COUNT(*) as c FROM rabbit_photos WHERE rabbit_id = ? AND user_id = ?').get(req.params.id, req.userId) as any)?.c || 0
    );
    if (currentCount >= 10) {
      res.status(400).json({ error: 'Maximum of 10 photos per animal reached. Delete a photo before adding another.' });
      return;
    }
    const id = newId('pho');
    const now = new Date().toISOString();
    const photoUrl = `/uploads/${req.file.filename}`;
    const takenDate = String(req.body?.takenDate || now.slice(0, 10)).slice(0, 10);
    const ageLabel = String(req.body?.ageLabel || '').trim().slice(0, 40);
    const tag = String(req.body?.tag || 'general').trim().slice(0, 30);
    const caption = String(req.body?.caption || '').trim().slice(0, 500);
    const setAsProfile = req.body?.setAsProfile === 'true' || req.body?.setAsProfile === true || !rab.photo_url;

    db.prepare(`
      INSERT INTO rabbit_photos (id, rabbit_id, user_id, photo_url, taken_date, age_label, tag, caption, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, rab.id, req.userId, photoUrl, takenDate, ageLabel, tag, caption, now);

    if (setAsProfile) {
      db.prepare('UPDATE rabbits SET photo_url = ?, updated_at = ? WHERE id = ? AND user_id = ?')
        .run(photoUrl, now, rab.id, req.userId);
    }

    res.status(201).json({
      id,
      rabbitId: rab.id,
      userId: req.userId,
      photoUrl,
      takenDate,
      ageLabel,
      tag,
      caption,
      isProfilePhoto: setAsProfile,
      createdAt: now,
    });
  });

  // Photo Log: Edit caption/date/age/tag or set as primary profile photo
  router.put('/rabbits/:id/photos/:photoId', (req: AuthRequest, res) => {
    const rab = db.prepare('SELECT id, photo_url FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId) as any;
    if (!rab) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    const existing = db
      .prepare('SELECT * FROM rabbit_photos WHERE id = ? AND rabbit_id = ? AND user_id = ?')
      .get(req.params.photoId, rab.id, req.userId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Photo log entry not found' });
      return;
    }

    const b = req.body || {};
    const takenDate = b.takenDate !== undefined ? String(b.takenDate).slice(0, 10) : existing.taken_date;
    const ageLabel = b.ageLabel !== undefined ? String(b.ageLabel).trim().slice(0, 40) : existing.age_label;
    const tag = b.tag !== undefined ? String(b.tag).trim().slice(0, 30) : existing.tag;
    const caption = b.caption !== undefined ? String(b.caption).trim().slice(0, 500) : existing.caption;

    db.prepare(`
      UPDATE rabbit_photos SET taken_date = ?, age_label = ?, tag = ?, caption = ?
      WHERE id = ? AND user_id = ?
    `).run(takenDate, ageLabel, tag, caption, existing.id, req.userId);

    let isProfilePhoto = rab.photo_url === existing.photo_url;
    if (b.setAsProfile) {
      db.prepare('UPDATE rabbits SET photo_url = ?, updated_at = ? WHERE id = ? AND user_id = ?')
        .run(existing.photo_url, new Date().toISOString(), rab.id, req.userId);
      isProfilePhoto = true;
    }

    res.json({
      id: existing.id,
      rabbitId: existing.rabbit_id,
      userId: existing.user_id,
      photoUrl: existing.photo_url,
      takenDate,
      ageLabel,
      tag,
      caption,
      isProfilePhoto,
      createdAt: existing.created_at,
    });
  });

  // Photo Log: Delete a logged photo
  router.delete('/rabbits/:id/photos/:photoId', (req: AuthRequest, res) => {
    const rab = db.prepare('SELECT id, photo_url FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId) as any;
    if (!rab) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    const existing = db
      .prepare('SELECT * FROM rabbit_photos WHERE id = ? AND rabbit_id = ? AND user_id = ?')
      .get(req.params.photoId, rab.id, req.userId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Photo log entry not found' });
      return;
    }

    db.prepare('DELETE FROM rabbit_photos WHERE id = ? AND user_id = ?').run(existing.id, req.userId);

    // If deleted photo was the profile photo, fall back to the next most recent logged photo
    if (rab.photo_url === existing.photo_url) {
      const nextPhoto = db
        .prepare('SELECT photo_url FROM rabbit_photos WHERE rabbit_id = ? AND user_id = ? ORDER BY taken_date DESC, created_at DESC LIMIT 1')
        .get(rab.id, req.userId) as any;
      db.prepare('UPDATE rabbits SET photo_url = ?, updated_at = ? WHERE id = ? AND user_id = ?')
        .run(nextPhoto ? nextPhoto.photo_url : null, new Date().toISOString(), rab.id, req.userId);
    }

    res.json({ ok: true });
  });

  // Log weight
  router.post('/rabbits/:id/weights', (req: AuthRequest, res) => {
    const existing = db.prepare('SELECT * FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId);
    if (!existing) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    const weightGrams = Number(req.body?.weightGrams);
    if (!weightGrams || weightGrams <= 0) {
      res.status(400).json({ error: 'Valid weightGrams is required' });
      return;
    }
    const recordedAt = String(req.body?.recordedAt || new Date().toISOString().slice(0, 10));
    const notes = String(req.body?.notes || '');
    const id = newId('wgt');

    db.prepare('INSERT INTO weight_logs (id, rabbit_id, weight_grams, recorded_at, notes) VALUES (?, ?, ?, ?, ?)')
      .run(id, req.params.id, weightGrams, recordedAt, notes);

    // Keep rabbit's current weight synced to latest log
    db.prepare('UPDATE rabbits SET weight_grams = ?, updated_at = ? WHERE id = ?')
      .run(weightGrams, new Date().toISOString(), req.params.id);

    const row = db.prepare('SELECT * FROM weight_logs WHERE id = ?').get(id);
    res.status(201).json(mapWeightLog(row));
  });

  // Update weight log
  router.put('/rabbits/:id/weights/:weightId', (req: AuthRequest, res) => {
    const rab = db.prepare('SELECT id FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId);
    if (!rab) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    const existing = db.prepare('SELECT * FROM weight_logs WHERE id = ? AND rabbit_id = ?').get(req.params.weightId, req.params.id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Weight log not found' });
      return;
    }
    const b = req.body || {};
    db.prepare('UPDATE weight_logs SET weight_grams = ?, recorded_at = ?, notes = ? WHERE id = ?').run(
      b.weightGrams !== undefined ? Number(b.weightGrams) : existing.weight_grams,
      b.recordedAt ?? existing.recorded_at,
      b.notes ?? existing.notes,
      existing.id
    );
    const latest = db.prepare('SELECT weight_grams FROM weight_logs WHERE rabbit_id = ? ORDER BY recorded_at DESC LIMIT 1').get(req.params.id) as any;
    if (latest) {
      db.prepare('UPDATE rabbits SET weight_grams = ?, updated_at = ? WHERE id = ?')
        .run(latest.weight_grams, new Date().toISOString(), req.params.id);
    }
    res.json(mapWeightLog(db.prepare('SELECT * FROM weight_logs WHERE id = ?').get(existing.id)));
  });

  // Delete weight log
  router.delete('/rabbits/:id/weights/:weightId', (req: AuthRequest, res) => {
    const rab = db.prepare('SELECT id FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId);
    if (!rab) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    db.prepare('DELETE FROM weight_logs WHERE id = ? AND rabbit_id = ?').run(req.params.weightId, req.params.id);
    res.json({ ok: true });
  });

  // Add pellet intake log
  router.post('/rabbits/:id/pellets', (req: AuthRequest, res) => {
    const rab = db.prepare('SELECT id FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId);
    if (!rab) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 5000) {
      res.status(400).json({ error: 'amount must be a positive number' });
      return;
    }
    const unit = req.body?.unit === 'cups' || req.body?.unit === 'g' ? req.body.unit : 'oz';
    // Convert to oz for unified daily average comparison (1 cup rabbit pellets ≈ 4.5 oz; 1 oz = 28.3495 g)
    const amountOz =
      unit === 'cups'
        ? Number((amount * 4.5).toFixed(2))
        : unit === 'g'
          ? Number((amount / 28.349523125).toFixed(2))
          : Number(amount.toFixed(2));
    const recordedAt = String(req.body?.recordedAt || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const notes = String(req.body?.notes || '').trim().slice(0, 300);
    const id = newId('plt');
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO pellet_logs (id, rabbit_id, user_id, amount, unit, amount_oz, recorded_at, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.params.id, req.userId, amount, unit, amountOz, recordedAt, notes, now);

    const row = db.prepare('SELECT * FROM pellet_logs WHERE id = ?').get(id);
    res.status(201).json(mapPelletLog(row));
  });

  // Delete pellet intake log
  router.delete('/rabbits/:id/pellets/:pelletId', (req: AuthRequest, res) => {
    const rab = db.prepare('SELECT id FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId);
    if (!rab) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    db.prepare('DELETE FROM pellet_logs WHERE id = ? AND rabbit_id = ? AND user_id = ?').run(
      req.params.pelletId,
      req.params.id,
      req.userId
    );
    res.json({ ok: true });
  });

  // Get multi-generation pedigree + COI analysis (up to 8 generations)
  router.get('/rabbits/:id/pedigree', (req: AuthRequest, res) => {
    const generations = Math.min(8, Math.max(2, Number(req.query.generations || 4)));
    const map = loadUserRabbitMap(db, req.userId!);
    const root = map.get(String(req.params.id));
    if (!root) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }
    const tree = buildPedigreeTree(root.id, map, generations);
    const analysis = analyzePedigree(root.sireId, root.damId, map, 6);
    res.json({ tree, analysis, shareToken: root.shareToken });
  });

  // Quick-add or link an ancestor directly from an empty pedigree slot
  router.post('/rabbits/:id/parent', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const child = db.prepare('SELECT * FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!child) {
      res.status(404).json({ error: 'Target rabbit not found' });
      return;
    }

    const role = req.body?.role;
    if (role !== 'sire' && role !== 'dam') {
      res.status(400).json({ error: 'role must be "sire" or "dam"' });
      return;
    }

    let parentId = req.body?.existingParentId as string | undefined;
    if (!parentId) {
      const name = String(req.body?.name || '').trim();
      if (!name) {
        res.status(400).json({ error: 'Ancestor name is required' });
        return;
      }
      parentId = newId('rab');
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO rabbits (
          id, user_id, prefix, name, breeder_name, tattoo, registration_number, gc_number,
          sex, breed, variety, genotype, dob, weight_grams, status, origin,
          notes, share_token, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        parentId, uid,
        String(req.body?.prefix || ''),
        name,
        String(req.body?.breederName || ''),
        String(req.body?.tattoo || ''),
        String(req.body?.registrationNumber || ''),
        String(req.body?.gcNumber || ''),
        role === 'sire' ? 'buck' : 'doe',
        String(req.body?.breed || child.breed || ''),
        String(req.body?.variety || ''),
        String(req.body?.genotype || ''),
        req.body?.dob || null,
        req.body?.weightGrams ? Number(req.body.weightGrams) : null,
        'archived',
        'external',
        'Added directly on pedigree tree',
        newToken(),
        now,
        now
      );
    }

    const col = role === 'sire' ? 'sire_id' : 'dam_id';
    db.prepare(`UPDATE rabbits SET ${col} = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
      .run(parentId, new Date().toISOString(), child.id, uid);

    const parent = db.prepare('SELECT * FROM rabbits WHERE id = ?').get(parentId);
    res.status(201).json(mapRabbit(parent));
  });

  // Per-rabbit extra pinned delivery routes (with required boarding stop)
  router.get('/rabbits/:id/route-pins', (req: AuthRequest, res) => {
    const rab = db.prepare('SELECT id FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, req.userId) as any;
    if (!rab) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }

    const rows = db.prepare(`
      SELECT p.*,
        r.title as route_title,
        r.departure_date as route_departure_date,
        r.return_date as route_return_date,
        r.origin as route_origin,
        r.destination as route_destination,
        r.fee_per_hole_cents as route_fee_per_hole_cents,
        (r.total_spots - r.booked_spots) as route_open_spots,
        s.name as driver_rabbitry_name
      FROM rabbit_route_pins p
      JOIN delivery_routes r ON r.id = p.route_id
      JOIN rabbitry_settings s ON s.user_id = r.user_id
      WHERE p.rabbit_id = ? AND p.user_id = ?
      ORDER BY r.departure_date ASC
    `).all(rab.id, req.userId) as any[];

    const pins: RabbitRoutePin[] = rows.map((row) => ({
      id: row.id,
      rabbitId: row.rabbit_id,
      routeId: row.route_id,
      boardingStopIndex: Number(row.boarding_stop_index || 0),
      boardingStopCity: row.boarding_stop_city || '',
      boardingStopSpot: row.boarding_stop_spot || '',
      createdAt: row.created_at,
      routeTitle: row.route_title || '',
      routeDepartureDate: row.route_departure_date || '',
      routeReturnDate: row.route_return_date || null,
      routeOrigin: row.route_origin || '',
      routeDestination: row.route_destination || '',
      driverRabbitryName: row.driver_rabbitry_name || '',
      feePerHoleCents:
        row.route_fee_per_hole_cents !== null && row.route_fee_per_hole_cents !== undefined
          ? Number(row.route_fee_per_hole_cents)
          : null,
      openSpots: Math.max(0, Number(row.route_open_spots || 0)),
    }));
    res.json(pins);
  });

  router.post('/rabbits/:id/route-pins', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const rab = db.prepare('SELECT id FROM rabbits WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!rab) {
      res.status(404).json({ error: 'Rabbit not found' });
      return;
    }

    const parsed = rabbitRoutePinSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select a delivery route and boarding stop', details: parsed.error.flatten() });
      return;
    }

    const routeRow = db.prepare(`
      SELECT r.*, s.name as driver_rabbitry_name, s.slug as driver_slug, s.owner_name as driver_owner_name, s.location as driver_location, s.currency as driver_currency
      FROM delivery_routes r
      JOIN rabbitry_settings s ON s.user_id = r.user_id
      WHERE r.id = ? AND (r.is_public = 1 OR r.user_id = ?) AND r.status IN ('open', 'planned', 'in_transit')
    `).get(parsed.data.routeId, uid) as any;

    if (!routeRow) {
      res.status(404).json({ error: 'Open public delivery route not found' });
      return;
    }

    const hydrated = hydrateRouteRow(routeRow);
    const chosenWp = hydrated.waypoints[parsed.data.boardingStopIndex];
    if (!chosenWp) {
      res.status(400).json({ error: 'Invalid boarding stop selected for this route' });
      return;
    }

    const now = new Date().toISOString();
    const existing = db
      .prepare('SELECT id FROM rabbit_route_pins WHERE rabbit_id = ? AND route_id = ?')
      .get(rab.id, routeRow.id) as any;

    const pinId = existing ? existing.id : newId('rpin');
    const stopCity = chosenWp.city || parsed.data.boardingStopCity;
    const stopSpot = chosenWp.meetingSpot || parsed.data.boardingStopSpot || '';

    if (existing) {
      db.prepare(`
        UPDATE rabbit_route_pins
        SET boarding_stop_index = ?, boarding_stop_city = ?, boarding_stop_spot = ?
        WHERE id = ?
      `).run(chosenWp.index, stopCity, stopSpot, pinId);
    } else {
      db.prepare(`
        INSERT INTO rabbit_route_pins (id, rabbit_id, route_id, user_id, boarding_stop_index, boarding_stop_city, boarding_stop_spot, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(pinId, rab.id, routeRow.id, uid, chosenWp.index, stopCity, stopSpot, now);
    }

    const pin: RabbitRoutePin = {
      id: pinId,
      rabbitId: rab.id,
      routeId: routeRow.id,
      boardingStopIndex: chosenWp.index,
      boardingStopCity: stopCity,
      boardingStopSpot: stopSpot,
      createdAt: now,
      routeTitle: hydrated.title,
      routeDepartureDate: hydrated.departureDate,
      routeReturnDate: hydrated.returnDate,
      routeOrigin: hydrated.origin,
      routeDestination: hydrated.destination,
      driverRabbitryName: hydrated.driverRabbitryName,
      feePerHoleCents: hydrated.feePerHoleCents,
      openSpots: hydrated.openSpots,
    };
    res.status(201).json(pin);
  });

  router.delete('/rabbits/:id/route-pins/:routeId', (req: AuthRequest, res) => {
    const info = db
      .prepare('DELETE FROM rabbit_route_pins WHERE rabbit_id = ? AND route_id = ? AND user_id = ?')
      .run(req.params.id, req.params.routeId, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Pinned route not found' });
      return;
    }
    res.json({ ok: true });
  });

  function marketplaceListingState(id: string, uid: string) {
    const row = db.prepare('SELECT * FROM rabbits WHERE id = ? AND user_id = ?').get(id, uid) as
      (Record<string, unknown> & { id: string; name: string; status: Rabbit['status']; is_public_for_sale: number }) | undefined;
    if (!row) return null;
    const photos = db.prepare('SELECT * FROM rabbit_photos WHERE rabbit_id = ? ORDER BY id').all(id);
    const pins = db.prepare('SELECT * FROM rabbit_route_pins WHERE rabbit_id = ? ORDER BY id').all(id);
    return {
      row, version: createHash('sha256').update(JSON.stringify([row, photos, pins])).digest('hex'),
      discoverable: (Boolean(row.is_public_for_sale) || row.status === 'for_sale') &&
        !['sold', 'butchered', 'deceased', 'archived'].includes(row.status) && row.origin !== 'external',
    };
  }

  type ListingUndo = { id: string; uid: string; version: string; result: 'sold' | 'unlist'; status: Rabbit['status']; isPublic: boolean; expires: number };
  function listingUndoSignature(body: string) {
    return createHmac('sha256', config.jwtSecret).update('marketplace-listing-undo:' + body).digest();
  }
  function encodeListingUndo(value: ListingUndo) {
    const body = Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${body}.${listingUndoSignature(body).toString('base64url')}`;
  }
  function readListingUndo(value: unknown): ListingUndo | null {
    if (typeof value !== 'string' || value.length > 1500) return null;
    const [body, signature, ...rest] = value.split('.');
    if (!body || !signature || rest.length) return null;
    const actual = Buffer.from(signature, 'base64url');
    const expected = listingUndoSignature(body);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as ListingUndo; } catch { return null; }
  }

  router.get('/rabbits/:id/listing-status', (req: AuthRequest, res) => {
    const state = marketplaceListingState(String(req.params.id), req.userId!);
    if (!state) { res.status(404).json({ error: 'Listing not found' }); return; }
    res.set('Cache-Control', 'private, no-store').json({
      version: state.version, status: state.row.status, discoverable: state.discoverable,
    });
  });

  router.post('/rabbits/:id/listing-status', (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const uid = req.userId!;
    const action: unknown = req.body?.action;
    if (action !== 'sold' && action !== 'unlist' && action !== 'undo') {
      res.status(400).json({ error: 'Choose sold, unlist, or undo.' }); return;
    }
    const outcome = db.transaction(() => {
      const state = marketplaceListingState(id, uid);
      if (!state) return { code: 404, error: 'Listing not found' };
      if (action === 'undo') {
        const previous = readListingUndo(req.body?.undo);
        if (!previous || previous.uid !== uid || previous.id !== id || previous.expires < Date.now() ||
            previous.version !== state.version) {
          return { code: 409, error: 'Undo expired or this listing changed. Review the current herd record before editing.' };
        }
        db.prepare('UPDATE rabbits SET status = ?, is_public_for_sale = ?, updated_at = ? WHERE id = ? AND user_id = ?')
          .run(previous.status, Number(previous.isPublic), new Date().toISOString(), id, uid);
        return { code: 200, result: { status: previous.status, discoverable: Boolean(previous.isPublic || previous.status === 'for_sale') } };
      }
      if (!state.discoverable || req.body?.version !== state.version) {
        return { code: 409, error: 'This listing changed. Review the latest status before trying again.' };
      }
      const nextStatus = action === 'sold' ? 'sold' : state.row.status === 'for_sale' ? 'active' : state.row.status;
      db.prepare('UPDATE rabbits SET status = ?, is_public_for_sale = 0, updated_at = ? WHERE id = ? AND user_id = ?')
        .run(nextStatus, new Date().toISOString(), id, uid);
      const next = marketplaceListingState(id, uid)!;
      const undo = encodeListingUndo({
        id, uid, version: next.version, result: action, status: state.row.status,
        isPublic: Boolean(state.row.is_public_for_sale), expires: Date.now() + 5 * 60_000,
      });
      return { code: 200, result: { status: nextStatus, discoverable: next.discoverable, undo } };
    })();
    if (outcome.error) res.status(outcome.code).json({ error: outcome.error });
    else res.json(outcome.result);
  });

  return router;
}

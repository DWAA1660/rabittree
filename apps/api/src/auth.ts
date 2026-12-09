import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { DEFAULT_BREED_CHAINS } from '@rabbittree/shared';
import { config } from './config.js';
import type { DB } from './db.js';

export interface AuthRequest extends Request {
  userId?: string;
  userEmail?: string;
  authVersion?: number;
}

export function newId(prefix = ''): string {
  const raw = crypto.randomUUID().replace(/-/g, '');
  return prefix ? `${prefix}_${raw.slice(0, 16)}` : raw.slice(0, 16);
}

export function newToken(): string {
  return crypto.randomBytes(18).toString('base64url');
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || `rabbitry-${crypto.randomBytes(3).toString('hex')}`;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function generateRabbitreeNumber(db: DB): string {
  const check = db.prepare('SELECT 1 FROM rabbitry_settings WHERE rabbitree_number = ?');
  for (let i = 0; i < 30; i++) {
    const candidate = `RT-${100000 + crypto.randomInt(900000)}`;
    if (!check.get(candidate)) return candidate;
  }
  return `RT-${Date.now().toString().slice(-6)}`;
}

export function getAuthVersion(db: DB, userId: string): number {
  return db.prepare('SELECT version FROM auth_session_versions WHERE user_id = ?').get(userId)?.version ?? 0;
}

export function verifySessionToken(token: string, db?: DB): { sub: string; email: string; authVersion: number } {
  const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  if (typeof payload !== 'object' || typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
    throw new Error('Invalid session');
  }
  const authVersion = payload.authVersion ?? 0;
  if (db && getAuthVersion(db, payload.sub) !== authVersion) throw new Error('Session revoked');
  return { sub: payload.sub, email: payload.email, authVersion };
}

export function signJwt(userId: string, email: string, authVersion = 0): string {
  // Long-lived 180-day rolling session so breeders aren't randomly logged out in the barn
  return jwt.sign({ sub: userId, email, authVersion }, config.jwtSecret, { expiresIn: '180d' });
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice(7);
  try {
    const payload = verifySessionToken(token, req.app.locals.authDb);
    req.userId = payload.sub;
    req.userEmail = payload.email;
    req.authVersion = payload.authVersion;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

function availableRabbitrySlug(db: DB, name: string): string {
  const base = slugify(name);
  const occupied = db.prepare('SELECT 1 FROM rabbitry_settings WHERE slug = ?');
  if (!occupied.get(base)) return base;
  const withSuffix = (suffix: string) => `${base.slice(0, 39 - suffix.length).replace(/-+$/, '')}-${suffix}`;

  // Prefer short readable alternatives. Bound both the search and the slug length.
  for (let index = 2; index <= 16; index += 1) {
    const candidate = withSuffix(String(index));
    if (!occupied.get(candidate)) return candidate;
  }
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = withSuffix(crypto.randomBytes(6).toString('hex'));
    if (!occupied.get(candidate)) return candidate;
  }
  throw new Error('Could not allocate an available rabbitry slug');
}

export function initializeUserWorkspace(
  db: DB,
  params: {
    userId: string;
    email: string;
    ownerName: string;
    rabbitryName: string;
    prefix?: string;
    speciesMode?: 'rabbits' | 'cavies' | 'both';
  }
): void {
  const now = new Date().toISOString();
  const speciesMode = params.speciesMode || 'rabbits';
  const defaultWeightUnit = speciesMode === 'cavies' ? 'oz' : 'lbs_oz';
  const rabbitreeNumber = generateRabbitreeNumber(db);
  const slug = availableRabbitrySlug(db, params.rabbitryName);

  db.prepare(
    `INSERT INTO rabbitry_settings
      (id, user_id, name, slug, rabbitree_number, species_mode, prefix, owner_name, email, weight_unit, calendar_token, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId('set'),
    params.userId,
    params.rabbitryName,
    slug,
    rabbitreeNumber,
    speciesMode,
    params.prefix || '',
    params.ownerName,
    params.email,
    defaultWeightUnit,
    newToken(),
    now,
    now
  );

  const insertChain = db.prepare(
    `INSERT INTO breed_chain_templates (id, user_id, name, description, is_default, steps_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  for (const chain of DEFAULT_BREED_CHAINS) {
    const isCavyChain = chain.name.toLowerCase().includes('cavy');
    const isDefault = speciesMode === 'cavies' ? isCavyChain : chain.isDefault;
    insertChain.run(
      newId('chn'),
      params.userId,
      chain.name,
      chain.description,
      isDefault ? 1 : 0,
      JSON.stringify(chain.steps),
      now
    );
  }
}

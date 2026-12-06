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

export function signJwt(userId: string, email: string): string {
  return jwt.sign({ sub: userId, email }, config.jwtSecret, { expiresIn: '30d' });
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, config.jwtSecret) as { sub: string; email: string };
    req.userId = payload.sub;
    req.userEmail = payload.email;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

export function initializeUserWorkspace(
  db: DB,
  params: { userId: string; email: string; ownerName: string; rabbitryName: string; prefix?: string }
): void {
  const now = new Date().toISOString();
  let slug = slugify(params.rabbitryName);
  const existingSlug = db.prepare('SELECT id FROM rabbitry_settings WHERE slug = ?').get(slug);
  if (existingSlug) {
    slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
  }

  db.prepare(
    `INSERT INTO rabbitry_settings
      (id, user_id, name, slug, prefix, owner_name, email, calendar_token, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId('set'),
    params.userId,
    params.rabbitryName,
    slug,
    params.prefix || '',
    params.ownerName,
    params.email,
    newToken(),
    now,
    now
  );

  const insertChain = db.prepare(
    `INSERT INTO breed_chain_templates (id, user_id, name, description, is_default, steps_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  for (const chain of DEFAULT_BREED_CHAINS) {
    insertChain.run(
      newId('chn'),
      params.userId,
      chain.name,
      chain.description,
      chain.isDefault ? 1 : 0,
      JSON.stringify(chain.steps),
      now
    );
  }
}

import { Router } from 'express';
import { loginSchema, registerSchema } from '@rabbittree/shared';
import type { DB } from '../db.js';
import {
  hashPassword,
  initializeUserWorkspace,
  newId,
  requireAuth,
  signJwt,
  verifyPassword,
  type AuthRequest,
} from '../auth.js';
import { seedDemoRabbitry } from '../seed.js';
import { mapSettings } from '../mappers.js';

export function createAuthRouter(db: DB): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const userId = newId('usr');
    const passwordHash = await hashPassword(parsed.data.password);
    const now = new Date().toISOString();

    db.prepare('INSERT INTO users (id, email, password_hash, owner_name, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(userId, email, passwordHash, parsed.data.ownerName.trim(), now);

    initializeUserWorkspace(db, {
      userId,
      email,
      ownerName: parsed.data.ownerName.trim(),
      rabbitryName: parsed.data.rabbitryName.trim(),
      prefix: parsed.data.prefix?.trim() || '',
      speciesMode: parsed.data.speciesMode || 'rabbits',
    });

    if (parsed.data.seedDemo) {
      seedDemoRabbitry(db, userId);
    }

    const settingsRow = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(userId);
    const token = signJwt(userId, email);

    res.status(201).json({
      token,
      user: { id: userId, email, ownerName: parsed.data.ownerName.trim() },
      settings: mapSettings(settingsRow),
    });
  });

  router.post('/login', async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid email or password' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as any;
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const valid = await verifyPassword(parsed.data.password, user.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const settingsRow = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(user.id);
    const token = signJwt(user.id, user.email);

    res.json({
      token,
      user: { id: user.id, email: user.email, ownerName: user.owner_name },
      settings: settingsRow ? mapSettings(settingsRow) : null,
    });
  });

  router.get('/me', requireAuth, (req: AuthRequest, res) => {
    const user = db.prepare('SELECT id, email, owner_name, created_at FROM users WHERE id = ?').get(req.userId) as any;
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const settingsRow = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(req.userId);
    // Rolling session renewal so active breeders are never unexpectedly signed out
    const refreshedToken = signJwt(user.id, user.email);
    res.json({
      refreshedToken,
      user: { id: user.id, email: user.email, ownerName: user.owner_name, createdAt: user.created_at },
      settings: settingsRow ? mapSettings(settingsRow) : null,
    });
  });

  router.post('/seed-demo', requireAuth, (req: AuthRequest, res) => {
    seedDemoRabbitry(db, req.userId!);
    res.json({ ok: true });
  });

  return router;
}

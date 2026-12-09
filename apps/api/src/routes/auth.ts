import { Router } from 'express';
import { loginSchema, registerSchema } from '@rabbittree/shared';
import type { DB } from '../db.js';
import {
  getAuthVersion,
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

import {
  configuredResetDelivery,
  createResetToken,
  digestResetToken,
  passwordResetLimiter,
  RESET_COOLDOWN_MS,
  RESET_LIFETIME_MS,
  resetPasswordSchema,
  resetRequestSchema,
  type PasswordResetDelivery,
} from '../passwordReset.js';

export interface AuthRouterOptions {
  resetDelivery?: PasswordResetDelivery;
  now?: () => number;
}

export function createAuthRouter(db: DB, options: AuthRouterOptions = {}): Router {
  const router = Router();
  const delivery = options.resetDelivery ?? configuredResetDelivery();
  const now = options.now ?? Date.now;
  const limitByIp = passwordResetLimiter();
  const limitByEmail = passwordResetLimiter();

  router.post('/password-reset/request', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!delivery) {
      res.status(503).json({ error: 'Password reset by email is not available right now. Contact RabbitTree support for help.' });
      return;
    }

    const parsed = resetRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }

    const time = now();
    const withinLimit = limitByIp(`request:${req.ip}`, 30, time) &&
      limitByEmail(digestResetToken(parsed.data.email), 3, time);
    // Identical responses for existing, unknown, and throttled accounts. Do not wait on the mail provider.
    res.status(202).json({ ok: true });
    if (!withinLimit) return;

    setImmediate(async () => {
      try {
        const user = db.prepare('SELECT id, email FROM users WHERE email = ?').get(parsed.data.email);
        if (!user) return;
        const token = createResetToken();
        const digest = digestResetToken(token);
        const issued = db.prepare(`
          INSERT INTO password_reset_tokens (user_id, token_digest, issued_at, expires_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            token_digest = excluded.token_digest, issued_at = excluded.issued_at, expires_at = excluded.expires_at
          WHERE password_reset_tokens.issued_at <= ?
        `).run(user.id, digest, time, time + RESET_LIFETIME_MS, time - RESET_COOLDOWN_MS);
        if (!issued.changes) return;
        const link = new URL('/auth?mode=reset', delivery.publicUrl);
        // The fragment is not included in HTTP requests, proxy logs, or referrers.
        link.hash = new URLSearchParams({ token }).toString();
        try {
          await delivery.send({ to: user.email, link: link.href });
        } catch {
          db.prepare('DELETE FROM password_reset_tokens WHERE token_digest = ?').run(digest);
          console.error('Password reset email delivery failed.');
        }
      } catch {
        console.error('Password reset request could not be processed.');
      }
    });
  });

  router.post('/password-reset/complete', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!limitByIp(`complete:${req.ip}`, 40, now())) {
      res.set('Retry-After', '900').status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
      return;
    }
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Use a valid reset link and a password of at least 8 characters and no more than 72 bytes.' });
      return;
    }
    const digest = digestResetToken(parsed.data.token);
    const invalid = { error: 'This reset link has expired or was already used. Request a new one.' };
    if (!db.prepare('SELECT 1 FROM password_reset_tokens WHERE token_digest = ? AND expires_at > ?').get(digest, now())) {
      res.status(400).json(invalid);
      return;
    }
    const passwordHash = await hashPassword(parsed.data.password);
    const changed = db.transaction(() => {
      const record = db.prepare('DELETE FROM password_reset_tokens WHERE token_digest = ? AND expires_at > ? RETURNING user_id').get(digest, now());
      if (!record) return false;
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, record.user_id);
      db.prepare(`
        INSERT INTO auth_session_versions (user_id, version) VALUES (?, 1)
        ON CONFLICT(user_id) DO UPDATE SET version = version + 1
      `).run(record.user_id);
      return true;
    })();
    if (!changed) {
      res.status(400).json(invalid);
      return;
    }
    res.json({ ok: true });
  });

  router.post('/register', async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const ownerName = parsed.data.ownerName.trim();
    const duplicate = { error: 'An account with this email already exists' };
    try {
      const existing = db.prepare('SELECT id FROM users WHERE email = ?');
      if (existing.get(email)) {
        res.status(409).json(duplicate);
        return;
      }

      const userId = newId('usr');
      const passwordHash = await hashPassword(parsed.data.password);
      const now = new Date().toISOString();
      const result = db.transaction(() => {
        // A second registration could have finished while hashing this password.
        if (existing.get(email)) return null;
        db.prepare('INSERT INTO users (id, email, password_hash, owner_name, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(userId, email, passwordHash, ownerName, now);

        initializeUserWorkspace(db, {
          userId,
          email,
          ownerName,
          rabbitryName: parsed.data.rabbitryName.trim(),
          prefix: parsed.data.prefix?.trim() || '',
          speciesMode: parsed.data.speciesMode || 'rabbits',
        });
        if (parsed.data.seedDemo) seedDemoRabbitry(db, userId);

        const row = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(userId);
        return {
          token: signJwt(userId, email),
          user: { id: userId, email, ownerName },
          settings: mapSettings(row),
        };
      })();
      if (!result) {
        res.status(409).json(duplicate);
        return;
      }
      res.status(201).json(result);
    } catch {
      console.error('Registration could not initialize a workspace.');
      res.status(500).json({ error: 'Could not create your account. Please try again.' });
    }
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

    const authVersion = getAuthVersion(db, user.id);
    const valid = await verifyPassword(parsed.data.password, user.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const settingsRow = db.prepare('SELECT * FROM rabbitry_settings WHERE user_id = ?').get(user.id);
    const token = signJwt(user.id, user.email, authVersion);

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
    const refreshedToken = signJwt(user.id, user.email, req.authVersion);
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

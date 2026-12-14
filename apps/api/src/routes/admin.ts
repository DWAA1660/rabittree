import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { Router } from 'express';
import { requireAuth, type AuthRequest } from '../auth.js';
import type { DB } from '../db.js';

const execFileAsync = promisify(execFile);

function getRepoRoot(): string {
  return path.resolve(process.cwd());
}

function getAdminEmails(): string[] {
  return (process.env.ADMIN_EMAIL || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function hasLunesConfig(): boolean {
  return Boolean(
    (process.env.LUNES_PANEL_URL || '').trim() &&
      (process.env.LUNES_SERVER_ID || '').trim() &&
      (process.env.LUNES_API_KEY || '').trim()
  );
}

function isUserServerAdmin(db: DB, userId: string): boolean {
  const admins = getAdminEmails();
  const user = db.prepare('SELECT id, email FROM users WHERE id = ?').get(userId) as { id: string; email?: string } | undefined;
  const email = (user?.email || '').trim().toLowerCase();
  if (!email) return false;
  if (admins.length > 0) {
    return admins.includes(email);
  }
  // Zero-config fallback: the first real account created on this server is the owner/admin
  const firstOwner = db
    .prepare("SELECT id FROM users WHERE email NOT LIKE '%@example.com' ORDER BY created_at ASC LIMIT 1")
    .get() as { id: string } | undefined;
  if (firstOwner && firstOwner.id === userId) return true;
  return process.env.NODE_ENV !== 'production';
}

async function getGitCommit(args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd: getRepoRoot(),
      timeout: 5000,
    });
    return stdout.trim().slice(0, 7) || null;
  } catch {
    return null;
  }
}

async function getRemoteMainCommit(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('git', ['ls-remote', 'origin', 'refs/heads/main'], {
      cwd: getRepoRoot(),
      timeout: 6000,
    });
    const sha = stdout.trim().split(/\s+/)[0];
    return sha ? sha.slice(0, 7) : null;
  } catch {
    return null;
  }
}

export function createAdminRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  let updateInProgress = false;

  router.get('/admin/update-status', async (req: AuthRequest, res) => {
    const allowed = isUserServerAdmin(db, req.userId!);
    if (!allowed) {
      res.json({ allowed: false });
      return;
    }

    const [currentCommit, remoteCommit] = await Promise.all([
      getGitCommit(['rev-parse', '--short', 'HEAD']),
      getRemoteMainCommit(),
    ]);
    const lunesConfigured = hasLunesConfig();

    res.json({
      allowed: true,
      currentCommit,
      remoteCommit,
      updateAvailable: Boolean(currentCommit && remoteCommit && currentCommit !== remoteCommit),
      lunesConfigured,
      updateInProgress,
      mode: lunesConfigured ? 'lunes_api' : 'auto_restart',
    });
  });

  router.post('/admin/update-restart', async (req: AuthRequest, res) => {
    if (!isUserServerAdmin(db, req.userId!)) {
      res.status(403).json({ error: 'Only the server owner can trigger a server update and restart.' });
      return;
    }
    if (updateInProgress) {
      res.status(409).json({ error: 'An update is already in progress. Please wait a moment.' });
      return;
    }

    updateInProgress = true;
    try {
      // Optional Path A: Lunes / Pterodactyl Client API if configured
      if (hasLunesConfig()) {
        const baseUrl = (process.env.LUNES_PANEL_URL || '').trim().replace(/\/+$/, '');
        const serverId = (process.env.LUNES_SERVER_ID || '').trim();
        const apiKey = (process.env.LUNES_API_KEY || '').trim();

        const resp = await fetch(`${baseUrl}/api/client/servers/${encodeURIComponent(serverId)}/power`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ signal: 'restart' }),
          signal: AbortSignal.timeout(10000),
        });

        if (resp.ok) {
          res.json({
            ok: true,
            mode: 'lunes_api',
            message:
              'Restart signal sent to Lunes! Your server is pulling the latest update and restarting — this page will reload automatically once it is back online.',
          });
          setTimeout(() => {
            updateInProgress = false;
          }, 15000);
          return;
        }
      }

      // Zero-Config Path B: Trigger Pterodactyl / Lunes auto-restart immediately by exiting with non-zero code
      // (Lunes's container supervisor detects the exit and automatically restarts + pulls latest main!)
      res.json({
        ok: true,
        mode: 'auto_restart',
        message:
          'Restarting server now so Lunes auto-restart pulls & builds the latest update! This page will reload automatically once it is back online.',
      });

      setTimeout(() => {
        console.log('🔄 Admin requested update & restart — exiting with code 1 to trigger Lunes/Pterodactyl auto-restart.');
        process.exit(1);
      }, 500);
    } catch (err) {
      updateInProgress = false;
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Server restart failed.',
      });
    }
  });

  return router;
}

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

function isSelfUpdateAllowed(): boolean {
  return String(process.env.ALLOW_SELF_UPDATE || '').toLowerCase() === 'true';
}

function isUserServerAdmin(db: DB, userId: string): boolean {
  const admins = getAdminEmails();
  const user = db.prepare('SELECT email FROM users WHERE id = ?').get(userId) as { email?: string } | undefined;
  const email = (user?.email || '').trim().toLowerCase();
  if (!email) return false;
  if (admins.length > 0) {
    return admins.includes(email);
  }
  // In local development without ADMIN_EMAIL, allow checking status for testing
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
    const selfUpdateAllowed = isSelfUpdateAllowed();

    res.json({
      allowed: true,
      currentCommit,
      remoteCommit,
      updateAvailable: Boolean(currentCommit && remoteCommit && currentCommit !== remoteCommit),
      lunesConfigured,
      selfUpdateAllowed,
      updateInProgress,
      mode: lunesConfigured ? 'lunes_api' : selfUpdateAllowed ? 'self_update' : 'unconfigured',
    });
  });

  router.post('/admin/update-restart', async (req: AuthRequest, res) => {
    if (!isUserServerAdmin(db, req.userId!)) {
      res.status(403).json({ error: 'Only the server administrator can trigger a server update and restart.' });
      return;
    }
    if (updateInProgress) {
      res.status(409).json({ error: 'An update is already in progress. Please wait a moment.' });
      return;
    }

    const lunesConfigured = hasLunesConfig();
    const selfUpdateAllowed = isSelfUpdateAllowed();

    if (!lunesConfigured && !selfUpdateAllowed) {
      res.status(400).json({
        error:
          'Lunes restart is not configured yet. Set LUNES_PANEL_URL, LUNES_SERVER_ID, and LUNES_API_KEY (or ALLOW_SELF_UPDATE=true) in your Lunes environment variables.',
      });
      return;
    }

    updateInProgress = true;
    try {
      // Path A: Official Lunes / Pterodactyl Client API restart signal
      if (lunesConfigured) {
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

        if (!resp.ok) {
          const text = await resp.text().catch(() => '');
          updateInProgress = false;
          res.status(502).json({
            error: `Lunes panel returned HTTP ${resp.status}. ${text.slice(0, 180)}`.trim(),
          });
          return;
        }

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

      // Path B: In-container self-update (git pull + npm install + npm run build, then exit 0 for Pterodactyl auto-restart)
      const root = getRepoRoot();
      await execFileAsync('git', ['pull', '--ff-only', 'origin', 'main'], { cwd: root, timeout: 60000 });
      await execFileAsync('npm', ['install', '--no-audit', '--no-fund'], { cwd: root, timeout: 180000 });
      await execFileAsync('npm', ['run', 'build'], { cwd: root, timeout: 180000 });

      res.json({
        ok: true,
        mode: 'self_update',
        message: 'Updated and rebuilt successfully! Restarting server now — this page will reload automatically.',
      });

      setTimeout(() => {
        process.exit(0);
      }, 600);
    } catch (err) {
      updateInProgress = false;
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Server update failed.',
      });
    }
  });

  return router;
}

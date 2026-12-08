import type { Router } from 'express';
import { newId, type AuthRequest } from './auth.js';
import type { DB } from './db.js';

export function installCommunityModeration(router: Router, db: DB) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_safety_preferences (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      muted INTEGER NOT NULL DEFAULT 0,
      blocked INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, target_user_id)
    );
    CREATE INDEX IF NOT EXISTS community_safety_target_block
      ON community_safety_preferences(target_user_id, blocked);
    CREATE TABLE IF NOT EXISTS community_reports (
      id TEXT PRIMARY KEY,
      reporter_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_kind TEXT NOT NULL CHECK (target_kind IN ('post', 'conversation')),
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT NOT NULL,
      evidence TEXT NOT NULL,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS community_open_report
      ON community_reports(reporter_user_id, target_kind, target_id) WHERE reviewed_at IS NULL;
  `);

  const moderators = new Set((process.env.COMMUNITY_MODERATOR_USER_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean));
  const isModerator = (user: string) => moderators.has(user);
  const relation = db.prepare('SELECT muted, blocked FROM community_safety_preferences WHERE user_id = ? AND target_user_id = ?');
  const blockedPairs = db.prepare(`
    SELECT target_user_id AS id FROM community_safety_preferences WHERE user_id = ? AND blocked = 1
    UNION SELECT user_id AS id FROM community_safety_preferences WHERE target_user_id = ? AND blocked = 1
  `);
  const blocks = (a: string, b: string) => Boolean(relation.get(a, b)?.blocked || relation.get(b, a)?.blocked);
  const hiddenUsers = (viewer: string): Set<string> => new Set([
    ...blockedPairs.all(viewer, viewer).map((row) => String(row.id)),
    ...db.prepare('SELECT target_user_id FROM community_safety_preferences WHERE user_id = ? AND muted = 1').all(viewer)
      .map((row) => String(row.target_user_id)),
  ]);

  router.get('/community/moderation', (req: AuthRequest, res) => {
    const uid = req.userId!;
    res.set('Cache-Control', 'private, no-store');
    const people = db.prepare(`
      SELECT p.target_user_id AS userId, COALESCE(s.name, 'Rabbitry') AS name, p.muted, p.blocked
      FROM community_safety_preferences p LEFT JOIN rabbitry_settings s ON s.user_id = p.target_user_id
      WHERE p.user_id = ? ORDER BY name
    `).all(uid).map((p) => ({ ...p, muted: Boolean(p.muted), blocked: Boolean(p.blocked) }));
    res.json({ people, canReviewReports: isModerator(uid) });
  });

  router.put('/community/moderation/people/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const target = String(req.params.id);
    if (target === uid || !db.prepare('SELECT 1 FROM rabbitry_settings WHERE user_id = ?').get(target)) {
      res.status(404).json({ error: 'Rabbitry not found.' });
      return;
    }
    const { muted, blocked } = req.body ?? {};
    if (typeof muted !== 'boolean' || typeof blocked !== 'boolean') {
      res.status(400).json({ error: 'Choose whether to mute and block this rabbitry.' });
      return;
    }
    db.transaction(() => {
      if (!muted && !blocked) {
        db.prepare('DELETE FROM community_safety_preferences WHERE user_id = ? AND target_user_id = ?').run(uid, target);
      } else {
        db.prepare(`
          INSERT INTO community_safety_preferences (user_id, target_user_id, muted, blocked) VALUES (?, ?, ?, ?)
          ON CONFLICT (user_id, target_user_id) DO UPDATE SET muted = excluded.muted, blocked = excluded.blocked
        `).run(uid, target, muted, blocked);
      }
      if (blocked) db.prepare(`
        DELETE FROM rabbitry_connections
        WHERE (follower_user_id = ? AND following_user_id = ?) OR (follower_user_id = ? AND following_user_id = ?)
      `).run(uid, target, target, uid);
    })();
    res.json({ ok: true });
  });

  router.post('/community/reports', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const { kind, targetId, reason, details = '' } = req.body ?? {};
    if ((kind !== 'post' && kind !== 'conversation') || typeof targetId !== 'string' || targetId.length > 100 ||
      !['harassment', 'spam', 'inappropriate', 'other'].includes(reason) ||
      typeof details !== 'string' || details.length > 1500) {
      res.status(400).json({ error: 'Choose a report reason and keep details under 1,500 characters.' });
      return;
    }
    const post = kind === 'post' ? db.prepare('SELECT user_id, title, body FROM community_posts WHERE id = ?').get(targetId) : null;
    const conversation = kind === 'conversation' && db.prepare(`
      SELECT 1 FROM direct_messages WHERE (sender_user_id = ? AND recipient_user_id = ?)
        OR (sender_user_id = ? AND recipient_user_id = ?) LIMIT 1
    `).get(uid, targetId, targetId, uid);
    const subject = post?.user_id ?? (conversation ? targetId : null);
    if (!subject || subject === uid) {
      res.status(404).json({ error: 'Nothing to report at this location.' });
      return;
    }
    // Do not copy a private conversation into the queue. User-entered details are optional.
    const evidence = post ? [post.title, post.body].filter(Boolean).join('\n\n').slice(0, 2000) : '';
    db.prepare(`
      INSERT OR IGNORE INTO community_reports
        (id, reporter_user_id, subject_user_id, target_kind, target_id, reason, details, evidence, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(newId('rpt'), uid, subject, kind, targetId, reason, details.trim(), evidence, new Date().toISOString());
    res.status(202).json({ ok: true });
  });

  router.get('/community/moderation/reports', (req: AuthRequest, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!isModerator(req.userId!)) {
      res.status(403).json({ error: 'Moderator access required.' });
      return;
    }
    const reports = db.prepare(`
      SELECT r.id, r.target_kind AS kind, r.reason, r.details, r.evidence,
             r.created_at AS createdAt, COALESCE(s.name, 'Rabbitry') AS subject
      FROM community_reports r LEFT JOIN rabbitry_settings s ON s.user_id = r.subject_user_id
      WHERE r.reviewed_at IS NULL ORDER BY r.created_at ASC LIMIT 100
    `).all();
    res.json(reports);
  });

  router.put('/community/moderation/reports/:id', (req: AuthRequest, res) => {
    if (!isModerator(req.userId!)) {
      res.status(403).json({ error: 'Moderator access required.' });
      return;
    }
    const result = db.prepare('UPDATE community_reports SET reviewed_at = ? WHERE id = ? AND reviewed_at IS NULL')
      .run(new Date().toISOString(), String(req.params.id));
    if (!result.changes) {
      res.status(404).json({ error: 'Open report not found.' });
      return;
    }
    res.json({ ok: true });
  });

  return { blocks, hiddenUsers, blockedPairs };
}

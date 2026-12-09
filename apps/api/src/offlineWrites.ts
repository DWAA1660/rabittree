import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';
import { offlineWriteLabel } from '@rabbittree/shared';
import { requireAuth, type AuthRequest } from './auth.js';
import type { DB } from './db.js';

// Built atop savepoints so existing transactions in synchronous handlers can nest.
export function createOfflineWrites(db: DB): { db: DB; middleware: RequestHandler } {
  db.exec(`
    CREATE TABLE IF NOT EXISTS offline_write_receipts (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      operation_id TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      status INTEGER NOT NULL,
      content_type TEXT,
      response TEXT,
      PRIMARY KEY (user_id, operation_id)
    )
  `);
  const lookup = db.prepare('SELECT * FROM offline_write_receipts WHERE user_id = ? AND operation_id = ?');
  const insert = db.prepare(
    'INSERT INTO offline_write_receipts (user_id, operation_id, fingerprint, status, content_type, response) VALUES (?, ?, ?, ?, ?, ?)',
  );
  let txIndex = 0;
  function transaction<T>(fn: () => T): () => T {
    return () => {
      const name = `outbox_${++txIndex}`;
      db.exec(`SAVEPOINT ${name}`);
      try {
        const result = fn();
        db.exec(`RELEASE ${name}`);
        return result;
      } catch (error) {
        db.exec(`ROLLBACK TO ${name}; RELEASE ${name}`);
        throw error;
      }
    };
  }

  const middleware: RequestHandler = (req: AuthRequest, res, next) => {
    const operationId = req.get('Idempotency-Key');
    // Broadcasts are online-only: accept explicit retry keys, but never add them
    // to the shared list that would let the client enqueue an offline message.
    const onlineAnnouncement = req.method === 'POST' && /^\/deliveries\/routes\/[a-z0-9_-]+\/announcements$/i.test(req.path);
    if (!operationId || (!offlineWriteLabel(req.method, req.path) && !onlineAnnouncement)) return next();
    if (!/^[a-f0-9-]{36}$/i.test(operationId)) {
      res.status(400).json({ error: 'Invalid offline operation identifier' });
      return;
    }
    requireAuth(req, res, () => {
      const uid = req.userId!;
      const fingerprint = createHash('sha256')
        .update(JSON.stringify([req.method, req.originalUrl, req.body ?? null])).digest('hex');
      const send = res.send.bind(res);
      let captured: { status: number; contentType: string | null; body: string | null } | undefined;
      const rollback = Symbol();
      try {
        transaction(() => {
          const prior = lookup.get(uid, operationId);
          if (prior) {
            if (prior.fingerprint === fingerprint) {
              captured = { status: prior.status, contentType: prior.content_type, body: prior.response };
            } else {
              captured = { status: 409, contentType: 'application/json', body: '{"error":"Offline operation identifier already used"}' };
            }
            return;
          }
          res.send = (body?: string) => {
            captured = { status: res.statusCode, contentType: res.get('Content-Type') ?? null, body: body ?? null };
            return res;
          };
          next();
          if (!captured) throw new Error('An offline operation must acknowledge synchronously');
          if (captured.status >= 400) throw rollback;
          insert.run(uid, operationId, fingerprint, captured.status, captured.contentType, captured.body);
        })();
      } catch (error) {
        if (error !== rollback) {
          res.send = send;
          next(error);
          return;
        }
      } finally {
        res.send = send;
      }
      if (captured) {
        if (captured.contentType) res.set('Content-Type', captured.contentType);
        res.set('Idempotency-Key', operationId);
        send.call(res.status(captured.status), captured.body ?? undefined);
      }
    });
  };
  return { db: { ...db, transaction }, middleware };
}

import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { config } from './config.js';

export const RESET_LIFETIME_MS = 30 * 60 * 1000;
export const RESET_COOLDOWN_MS = 5 * 60 * 1000;

export const resetRequestSchema = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
});
export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[a-zA-Z0-9_-]{43}$/),
  password: z.string().min(8).refine((value) => Buffer.byteLength(value, 'utf8') <= 72),
});

export function createResetToken(): string {
  return randomBytes(32).toString('base64url');
}

export function digestResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface PasswordResetDelivery {
  publicUrl: string;
  send: (message: { to: string; link: string }) => Promise<void>;
}

export function configuredResetDelivery(): PasswordResetDelivery | undefined {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.PASSWORD_RESET_FROM?.trim();
  if (!key || !from || !process.env.PUBLIC_URL) return;
  try {
    const url = new URL(config.publicUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return;
    return {
      publicUrl: url.origin,
      async send({ to, link }) {
        const result = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from,
            to: [to],
            subject: 'Reset your RabbitTree password',
            text: `Open this link within 30 minutes to reset your RabbitTree password:\n\n${link}\n\nIf you did not request this, you can ignore this email.`,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!result.ok) throw new Error('Reset email delivery failed');
      },
    };
  } catch {
    return undefined;
  }
}

export function passwordResetLimiter() {
  const pending = new Map<string, { count: number; resetAt: number }>();
  return (key: string, max: number, now: number) => {
    const windowMs = 15 * 60 * 1000;
    const limit = pending.get(key);
    if (limit && limit.resetAt > now) {
      if (limit.count >= max) return false;
      limit.count++;
      return true;
    }
    if (pending.size >= 10_000) {
      for (const [oldKey, old] of pending) if (old.resetAt <= now) pending.delete(oldKey);
      if (pending.size >= 10_000) return false;
    }
    pending.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  };
}

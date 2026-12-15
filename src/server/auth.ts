import crypto from 'node:crypto';
import type { UserRole } from '../types/report.ts';

export const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface AuthTokenPayload {
  sub: string;
  sid: string;
  username: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export async function hashPassword(
  password: string,
  existingSalt?: string
): Promise<{ salt: string; hash: string }> {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return { salt, hash: derived.toString('hex') };
}

export async function verifyPassword(
  password: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!password || !salt || !expectedHash) {
    return false;
  }
  const { hash } = await hashPassword(password, salt);
  const actualBuf = Buffer.from(hash, 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (actualBuf.length === 0 || actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signAuthToken(
  user: { id: string; username: string; role: UserRole },
  secret: string,
  nowMs: number = Date.now(),
  ttlMs: number = TOKEN_TTL_MS
): string {
  const payload: AuthTokenPayload = {
    sub: user.id,
    sid: crypto.randomUUID(),
    username: user.username,
    role: user.role,
    iat: nowMs,
    exp: nowMs + ttlMs,
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyAuthToken(
  token: string,
  secret: string,
  nowMs: number = Date.now()
): AuthTokenPayload | null {
  if (!token || !secret) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, providedSignature] = parts;
  if (!encodedPayload || !providedSignature) {
    return null;
  }

  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  if (providedBuf.length === 0 || providedBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encodedPayload)) as Partial<AuthTokenPayload>;
    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.sid !== 'string' ||
      !parsed.sid ||
      typeof parsed.username !== 'string' ||
      (parsed.role !== 'staff' && parsed.role !== 'admin') ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= nowMs) {
      return null;
    }
    return {
      sub: parsed.sub,
      sid: parsed.sid,
      username: parsed.username,
      role: parsed.role,
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = headerValue.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface RateLimiter {
  checkAndRecord(ip: string, nowMs?: number): { allowed: boolean; retryAfterSeconds: number };
}

export function createIpRateLimiter(maxRequests: number, windowMs: number): RateLimiter {
  const buckets = new Map<string, number[]>();

  return {
    checkAndRecord(ip: string, nowMs: number = Date.now()) {
      const key = ip || 'unknown';
      const cutoff = nowMs - windowMs;
      const existing = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);
      if (existing.length >= maxRequests) {
        buckets.set(key, existing);
        const oldest = existing[0] ?? nowMs;
        const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
        return { allowed: false, retryAfterSeconds };
      }
      existing.push(nowMs);
      buckets.set(key, existing);
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

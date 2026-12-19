import crypto from 'node:crypto';
import { MAX_NOTE_LENGTH } from '../lib/uploadLimits.ts';
import type { AiAssessment, IssueType, Severity, UserRole } from '../types/report.ts';

export const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const ASSESSMENT_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes

export interface AuthTokenPayload {
  sub: string;
  sid: string;
  username: string;
  role: UserRole;
  tv: number;
  iat: number;
  exp: number;
}

export interface SignedAssessmentPayload {
  issueType: IssueType;
  photoHash: string;
  noteHash: string;
  assessment: AiAssessment;
  iat: number;
  exp: number;
}

export function normalizeNoteText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, MAX_NOTE_LENGTH);
}

export function hashNoteText(raw: unknown): string {
  const normalized = normalizeNoteText(raw);
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

const VALID_ISSUE_TYPES = new Set<IssueType>([
  'litter',
  'oil_sheen',
  'damaged_trees',
  'vehicle_tracks',
  'healthy_regrowth',
]);

const VALID_SEVERITIES = new Set<Severity>(['low', 'medium', 'high']);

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

function signEnvelope(encodedPayload: string, secret: string, domain: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${domain}:${encodedPayload}`)
    .digest('base64url');
}

function verifyEnvelopeSignature(
  encodedPayload: string,
  providedSignature: string,
  secret: string,
  domain: string
): boolean {
  const expectedSignature = signEnvelope(encodedPayload, secret, domain);
  const providedBuf = Buffer.from(providedSignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  if (providedBuf.length === 0 || providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function signAuthToken(
  user: { id: string; username: string; role: UserRole; tokenVersion?: number },
  secret: string,
  nowMs: number = Date.now(),
  ttlMs: number = TOKEN_TTL_MS
): string {
  const boundedTtl = Math.min(Math.max(1, ttlMs), TOKEN_TTL_MS);
  const payload: AuthTokenPayload = {
    sub: user.id,
    sid: crypto.randomUUID(),
    username: user.username,
    role: user.role,
    tv: typeof user.tokenVersion === 'number' && Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0,
    iat: nowMs,
    exp: nowMs + boundedTtl,
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signature = signEnvelope(encodedPayload, secret, 'auth');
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

  if (!verifyEnvelopeSignature(encodedPayload, providedSignature, secret, 'auth')) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encodedPayload)) as Partial<AuthTokenPayload>;
    if (
      typeof parsed.sub !== 'string' ||
      !parsed.sub ||
      typeof parsed.sid !== 'string' ||
      !parsed.sid ||
      typeof parsed.username !== 'string' ||
      (parsed.role !== 'staff' && parsed.role !== 'admin') ||
      typeof parsed.iat !== 'number' ||
      !Number.isFinite(parsed.iat) ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp)
    ) {
      return null;
    }
    const tokenVersion =
      typeof parsed.tv === 'number' && Number.isInteger(parsed.tv) && parsed.tv >= 0
        ? parsed.tv
        : 0;

    // Enforce max 12-hour lifetime and reject expired tokens (also reject tokens issued far in the future)
    if (parsed.exp <= nowMs || parsed.exp <= parsed.iat || parsed.exp - parsed.iat > TOKEN_TTL_MS) {
      return null;
    }
    if (parsed.iat > nowMs + 60_000) {
      return null;
    }

    return {
      sub: parsed.sub,
      sid: parsed.sid,
      username: parsed.username,
      role: parsed.role,
      tv: tokenVersion,
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function signAssessmentToken(
  input: {
    issueType: IssueType;
    photoHash: string;
    noteHash: string;
    assessment: AiAssessment;
  },
  secret: string,
  nowMs: number = Date.now(),
  ttlMs: number = ASSESSMENT_TOKEN_TTL_MS
): string {
  const payload: SignedAssessmentPayload = {
    issueType: input.issueType,
    photoHash: input.photoHash,
    noteHash: input.noteHash,
    assessment: input.assessment,
    iat: nowMs,
    exp: nowMs + Math.min(Math.max(1, ttlMs), ASSESSMENT_TOKEN_TTL_MS),
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signature = signEnvelope(encodedPayload, secret, 'assessment');
  return `${encodedPayload}.${signature}`;
}

export function verifyAssessmentToken(
  token: unknown,
  secret: string,
  expected: { issueType: IssueType; photoHash: string; noteHash: string },
  nowMs: number = Date.now()
): AiAssessment | null {
  if (typeof token !== 'string' || !token || !secret) {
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

  if (!verifyEnvelopeSignature(encodedPayload, providedSignature, secret, 'assessment')) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encodedPayload)) as Partial<SignedAssessmentPayload>;
    if (
      typeof parsed.issueType !== 'string' ||
      !VALID_ISSUE_TYPES.has(parsed.issueType as IssueType) ||
      typeof parsed.photoHash !== 'string' ||
      !parsed.photoHash ||
      typeof parsed.noteHash !== 'string' ||
      !parsed.noteHash ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= nowMs ||
      parsed.exp <= parsed.iat ||
      parsed.exp - parsed.iat > ASSESSMENT_TOKEN_TTL_MS
    ) {
      return null;
    }

    if (
      parsed.issueType !== expected.issueType ||
      parsed.photoHash !== expected.photoHash ||
      parsed.noteHash !== expected.noteHash
    ) {
      return null;
    }

    const assess = parsed.assessment;
    if (
      !assess ||
      typeof assess !== 'object' ||
      typeof assess.issue !== 'string' ||
      !assess.issue.trim() ||
      typeof assess.summary !== 'string' ||
      !assess.summary.trim() ||
      typeof assess.suggestedAction !== 'string' ||
      !assess.suggestedAction.trim() ||
      typeof assess.severity !== 'string' ||
      !VALID_SEVERITIES.has(assess.severity as Severity)
    ) {
      return null;
    }

    return {
      issue: assess.issue.trim().slice(0, 120),
      severity: assess.severity as Severity,
      summary: assess.summary.trim().slice(0, 600),
      suggestedAction: assess.suggestedAction.trim().slice(0, 400),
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
  checkAndRecord(key: string, nowMs?: number): { allowed: boolean; retryAfterSeconds: number };
}

export function createIpRateLimiter(
  maxRequests: number,
  windowMs: number,
  maxTrackedKeys: number = 10_000
): RateLimiter {
  const buckets = new Map<string, number[]>();

  function pruneExpired(nowMs: number) {
    const cutoff = nowMs - windowMs;
    for (const [k, timestamps] of buckets) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        buckets.delete(k);
      } else {
        buckets.set(k, fresh);
      }
    }
  }

  return {
    checkAndRecord(rawKey: string, nowMs: number = Date.now()) {
      const key = rawKey || 'unknown';
      const cutoff = nowMs - windowMs;

      if (buckets.size >= maxTrackedKeys && !buckets.has(key)) {
        pruneExpired(nowMs);
        if (buckets.size >= maxTrackedKeys) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) {
            buckets.delete(oldestKey);
          }
        }
      }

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

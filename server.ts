import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { GoogleGenAI } from '@google/genai';
import { parseStrictAiJson } from './src/lib/aiSchema.ts';
import {
  EXPRESS_JSON_LIMIT_BYTES,
  MAX_ANALYZE_REQUEST_BODY_BYTES,
} from './src/lib/uploadLimits.ts';
import {
  createIpRateLimiter,
  delay,
  extractBearerToken,
  hashNoteText,
  hashPassword,
  normalizeNoteText,
  signAssessmentToken,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
  type AuthTokenPayload,
} from './src/server/auth.ts';
import { decodeAndNormalizeImage } from './src/server/imageValidation.ts';
import { parsePrivacyContactEmail } from './src/server/privacyConfig.ts';
import { parseTrustProxySetting } from './src/server/proxyConfig.ts';
import { createPulseStore, type PulseStore } from './src/server/storage.ts';
import {
  assessmentContainsSensitiveLeak,
  clearDemoReportsFromList,
  clearReportRecord,
  deleteReportById,
  ensureAdminFromEnv,
  loadDemoReportsIntoList,
  loadZonesFile,
  reopenReportRecord,
  sanitizeUser,
  setReportVerification,
  toggleReportResponder,
  toPublicReport,
  updateReportPrivacyFields,
  validateAndBuildNewReportAsync,
  ZoneDataError,
} from './src/server/store.ts';
import type {
  AiAssessment,
  IssueType,
  Language,
  MangroveReport,
  MangroveZone,
  StoredUser,
  UserRole,
} from './src/types/report.ts';

type ReportActionOutcome =
  | { status: 200; report: MangroveReport }
  | { status: 400 | 403 | 404; error: string };

type UserCreateOutcome =
  | { status: 201; user: StoredUser }
  | { status: 409; error: string };

type UserPatchOutcome =
  | { status: 200; user: StoredUser }
  | { status: 400 | 404; error: string };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_ISSUE_TYPES = new Set<IssueType>([
  'litter',
  'oil_sheen',
  'damaged_trees',
  'vehicle_tracks',
  'healthy_regrowth',
]);

export interface ServerOptions {
  dataDir?: string;
  zonesFile?: string;
  store?: PulseStore;
  env?: Record<string, string | undefined>;
  skipVite?: boolean;
  failedLoginDelayMs?: number;
  reportRateLimit?: { maxRequests: number; windowMs: number };
  analyzeRateLimit?: { maxRequests: number; windowMs: number };
  explainRateLimit?: { maxRequests: number; windowMs: number };
  loginRateLimit?: { maxRequests: number; windowMs: number };
  analyzeTimeoutMs?: number;
  geminiAnalyzeOverride?: (input: {
    imageBase64: string;
    mimeType: string;
    issueType: IssueType;
    note: string;
    language: Language;
  }) => Promise<AiAssessment | null>;
}

function getGeminiClient(
  env: Record<string, string | undefined>,
  timeoutMs: number
): GoogleGenAI | null {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: timeoutMs,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

class TimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TimeoutError';
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new TimeoutError('AI request timed out'));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function getSafeErrorSummary(err: unknown): string {
  if (err instanceof Error) {
    return `${err.name}: ${err.message.slice(0, 200)}`;
  }
  return 'Unknown error';
}

function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isValidRecordId(id: string): boolean {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9._-]+$/.test(id);
}

function isSampleReportRecord(report: Pick<MangroveReport, 'id' | 'isSample'>): boolean {
  return Boolean(report.isSample || report.id.startsWith('sample-'));
}

export async function createApp(options: ServerOptions = {}) {
  const env = options.env ?? process.env;
  const defaultDataDir = options.dataDir ?? path.resolve(__dirname, 'data');
  const store = options.store ?? createPulseStore(defaultDataDir, env);
  const failedLoginDelayMs = options.failedLoginDelayMs ?? 1000;
  const analyzeTimeoutMs = options.analyzeTimeoutMs ?? 12_000;
  const zonesFile = options.zonesFile ?? path.resolve(__dirname, 'src/data/zones.json');

  // Phase 1: Strictly load and validate demonstration zones; never silently return [].
  let simulatedZones: MangroveZone[] = [];
  let zonesLoadError: string | null = null;
  try {
    simulatedZones = loadZonesFile(zonesFile);
  } catch (err) {
    zonesLoadError =
      err instanceof ZoneDataError
        ? err.message
        : `Failed to load demonstration zone dataset: ${getSafeErrorSummary(err)}`;
    console.error(`[Mangrove Pulse Zones] ${zonesLoadError}`);
  }

  // Phase 6: Warn loudly in production when using local JSON file persistence.
  if (env.NODE_ENV === 'production' && !store.metadata.durableForMultiInstance) {
    console.warn(
      '[Mangrove Pulse Storage] WARNING: Local JSON file storage is active in production. Data is NOT durable across container restarts or multi-instance scaling. Configure a persistent database adapter before production deployment.'
    );
  }

  let users: StoredUser[] = await store.getUsers();
  let demoSessions = await store.getDemoSessions();
  let revokedSessions = await store.getRevokedSessions();

  const bootstrap = await ensureAdminFromEnv(users, env);
  const loginEnabled = bootstrap.loginEnabled;
  const tokenSecret = bootstrap.tokenSecret;
  users = bootstrap.users;

  // Separate ephemeral secret strictly for signing AI assessment tokens when TOKEN_SECRET is unset.
  // Never used for staff/admin login tokens (login stays disabled when env vars are missing).
  const assessmentSigningSecret =
    tokenSecret || crypto.randomBytes(32).toString('hex');

  if (!loginEnabled) {
    console.warn(`[Mangrove Pulse Auth] ${bootstrap.warning}`);
  } else {
    await store.saveUsers(users);
  }

  const reportRateLimiter = createIpRateLimiter(
    options.reportRateLimit?.maxRequests ?? 5,
    options.reportRateLimit?.windowMs ?? 10 * 60 * 1000
  );
  const analyzeRateLimiter = createIpRateLimiter(
    options.analyzeRateLimit?.maxRequests ?? 10,
    options.analyzeRateLimit?.windowMs ?? 10 * 60 * 1000
  );
  const explainRateLimiter = createIpRateLimiter(
    options.explainRateLimit?.maxRequests ?? 20,
    options.explainRateLimit?.windowMs ?? 10 * 60 * 1000
  );
  const loginRateLimiter = createIpRateLimiter(
    options.loginRateLimit?.maxRequests ?? 20,
    options.loginRateLimit?.windowMs ?? 15 * 60 * 1000
  );

  const trustProxy = parseTrustProxySetting(env.TRUST_PROXY);
  const privacyContactEmail = parsePrivacyContactEmail(env.PRIVACY_CONTACT_EMAIL);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);

  // Baseline security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self)');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  app.use(express.json({ limit: EXPRESS_JSON_LIMIT_BYTES }));

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (
      err &&
      typeof err === 'object' &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({
        error: 'Request payload exceeds maximum permitted size limit.',
      });
      return;
    }
    if (
      err instanceof SyntaxError &&
      typeof err === 'object' &&
      'body' in err
    ) {
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    next(err);
  });

  function authenticateSession(
    req: Request
  ): { user: StoredUser; payload: AuthTokenPayload } | null {
    if (!loginEnabled || !tokenSecret) {
      return null;
    }
    const token = extractBearerToken(req.header('authorization'));
    if (!token) {
      return null;
    }
    const nowMs = Date.now();
    const payload = verifyAuthToken(token, tokenSecret, nowMs);
    if (!payload) {
      return null;
    }
    // Phase 4: Check persistent revocation list
    const revokedExp = revokedSessions[payload.sid];
    if (typeof revokedExp === 'number' && revokedExp > nowMs) {
      return null;
    }
    // Check user exists, is active, and token version matches (invalidates pre-disable / pre-reset tokens)
    const user = users.find((u) => u.id === payload.sub && u.active);
    if (!user) {
      return null;
    }
    const expectedTv =
      typeof user.tokenVersion === 'number' && Number.isInteger(user.tokenVersion)
        ? user.tokenVersion
        : 0;
    if (payload.tv !== expectedTv) {
      return null;
    }
    return { user, payload };
  }

  function isDemoEnabledForSession(user: StoredUser, payload: AuthTokenPayload): boolean {
    if (user.role !== 'admin') {
      return false;
    }
    const record = demoSessions[payload.sid];
    return Boolean(record?.demoEnabled && record.exp > Date.now());
  }

  function requireRole(requiredRole: UserRole) {
    return (req: Request, res: Response, next: NextFunction) => {
      const auth = authenticateSession(req);
      if (!auth) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (requiredRole === 'admin' && auth.user.role !== 'admin') {
        res.status(403).json({ error: 'Administrator access required.' });
        return;
      }
      res.locals.user = auth.user;
      res.locals.authPayload = auth.payload;
      next();
    };
  }

  function canAccessSampleReports(res: Response): boolean {
    const user = res.locals.user as StoredUser | undefined;
    const payload = res.locals.authPayload as AuthTokenPayload | undefined;
    return Boolean(user && payload && isDemoEnabledForSession(user, payload));
  }

  function requireDemoModeEnabled(_req: Request, res: Response, next: NextFunction) {
    if (!canAccessSampleReports(res)) {
      res.status(403).json({ error: 'Demo Data mode is currently OFF.' });
      return;
    }
    next();
  }

  function handleStorageError(res: Response, context: string, err: unknown) {
    console.error(`[Mangrove Pulse Storage] Error in ${context}:`, getSafeErrorSummary(err));
    res.status(500).json({ error: 'Server storage error. Please try again later.' });
  }

  app.get('/api/auth/me', (req, res) => {
    const auth = authenticateSession(req);
    const demoEnabled = auth
      ? isDemoEnabledForSession(auth.user, auth.payload)
      : false;
    res.json({
      loginEnabled,
      user: auth ? sanitizeUser(auth.user) : null,
      demoEnabled,
      privacyContactEmail,
    });
  });

  app.post('/api/login', async (req, res) => {
    const rate = loginRateLimiter.checkAndRecord(getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        error: 'Too many login attempts. Please try again later.',
      });
      return;
    }

    if (!loginEnabled || !tokenSecret) {
      await delay(failedLoginDelayMs);
      res.status(503).json({
        error: 'Login is currently disabled on this server.',
        loginDisabled: true,
      });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown };
    const username =
      typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password || username.length > 80 || password.length > 128) {
      await delay(failedLoginDelayMs);
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const user = users.find((u) => u.username.toLowerCase() === username);
    if (!user || !user.active) {
      await delay(failedLoginDelayMs);
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const passwordValid = await verifyPassword(password, user.salt, user.passwordHash);
    if (!passwordValid) {
      await delay(failedLoginDelayMs);
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const token = signAuthToken(
      {
        id: user.id,
        username: user.username,
        role: user.role,
        tokenVersion: user.tokenVersion ?? 0,
      },
      tokenSecret
    );
    res.json({
      token,
      user: sanitizeUser(user),
      demoEnabled: false,
    });
  });

  app.post('/api/logout', async (req, res) => {
    const auth = authenticateSession(req);
    if (!auth) {
      res.json({ ok: true });
      return;
    }

    try {
      const { sid, exp } = auth.payload;
      await store.mutateRevokedSessions((current) => ({
        next: { ...current, [sid]: exp },
        result: undefined,
      }));
      revokedSessions = { ...revokedSessions, [sid]: exp };

      if (demoSessions[sid]) {
        await store.mutateDemoSessions((current) => {
          const next = { ...current };
          delete next[sid];
          return { next, result: undefined };
        });
        const nextMemDemo = { ...demoSessions };
        delete nextMemDemo[sid];
        demoSessions = nextMemDemo;
      }

      res.json({ ok: true });
    } catch (err) {
      handleStorageError(res, 'POST /api/logout', err);
    }
  });

  app.get('/api/reports', async (req, res) => {
    try {
      const auth = authenticateSession(req);
      const isStaff = Boolean(auth);
      const includeSamples = Boolean(
        auth && isDemoEnabledForSession(auth.user, auth.payload)
      );

      const allReports = await store.getReports();
      const filtered = includeSamples
        ? allReports
        : allReports.filter((r) => !r.isSample && !r.id.startsWith('sample-'));

      // Phase 5: Redact precise GPS coordinates, visitor notes, raw photos, and private staff fields for public callers
      const visibleReports = isStaff
        ? filtered
        : filtered.map((r) => toPublicReport(r));

      res.json({ reports: visibleReports });
    } catch (err) {
      handleStorageError(res, 'GET /api/reports', err);
    }
  });

  app.get('/api/reports/:id/photo', requireRole('staff'), async (req, res) => {
    if (!isValidRecordId(req.params.id)) {
      res.status(400).json({ error: 'Invalid report id.' });
      return;
    }
    try {
      const allReports = await store.getReports();
      const found = allReports.find((r) => r.id === req.params.id);
      if (!found) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      if (isSampleReportRecord(found) && !canAccessSampleReports(res)) {
        res.status(403).json({ error: 'Demo Data mode is required to access sample reports.' });
        return;
      }
      res.json({ photoDataUrl: found.photoDataUrl });
    } catch (err) {
      handleStorageError(res, 'GET /api/reports/:id/photo', err);
    }
  });

  app.post('/api/reports', async (req, res) => {
    const rate = reportRateLimiter.checkAndRecord(getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        error: 'Rate limit exceeded. Maximum 5 reports every 10 minutes.',
      });
      return;
    }

    const result = await validateAndBuildNewReportAsync(req.body, {
      assessmentSigningSecret,
    });
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    try {
      const saved = await store.mutateReports((current) => ({
        next: [result.report, ...current],
        result: result.report,
      }));
      const auth = authenticateSession(req);
      res.status(201).json({
        report: auth ? saved : toPublicReport(saved),
      });
    } catch (err) {
      handleStorageError(res, 'POST /api/reports', err);
    }
  });

  app.post('/api/reports/:id/respond', requireRole('staff'), async (req, res) => {
    if (!isValidRecordId(req.params.id)) {
      res.status(400).json({ error: 'Invalid report id.' });
      return;
    }
    const user = res.locals.user as StoredUser;
    try {
      const actionResult = await store.mutateReports<ReportActionOutcome>((current) => {
        const index = current.findIndex((r) => r.id === req.params.id);
        if (index === -1) {
          return { next: current, result: { status: 404, error: 'Report not found.' } };
        }
        if (isSampleReportRecord(current[index]) && !canAccessSampleReports(res)) {
          return {
            next: current,
            result: { status: 403 as const, error: 'Demo Data mode is required to modify sample reports.' },
          };
        }
        const outcome = toggleReportResponder(current[index], user);
        if (!outcome.ok) {
          return { next: current, result: { status: 400 as const, error: outcome.error } };
        }
        const next = [
          ...current.slice(0, index),
          outcome.report,
          ...current.slice(index + 1),
        ];
        return { next, result: { status: 200 as const, report: outcome.report } };
      });

      if (actionResult.status !== 200) {
        res.status(actionResult.status).json({ error: actionResult.error });
        return;
      }
      res.json({ report: actionResult.report });
    } catch (err) {
      handleStorageError(res, 'POST /api/reports/:id/respond', err);
    }
  });

  app.post('/api/reports/:id/verification', requireRole('staff'), async (req, res) => {
    if (!isValidRecordId(req.params.id)) {
      res.status(400).json({ error: 'Invalid report id.' });
      return;
    }
    const user = res.locals.user as StoredUser;
    const body = req.body as { status?: unknown; verificationStatus?: unknown };
    const statusValue = body?.status ?? body?.verificationStatus;

    try {
      const actionResult = await store.mutateReports<ReportActionOutcome>((current) => {
        const index = current.findIndex((r) => r.id === req.params.id);
        if (index === -1) {
          return { next: current, result: { status: 404, error: 'Report not found.' } };
        }
        if (isSampleReportRecord(current[index]) && !canAccessSampleReports(res)) {
          return {
            next: current,
            result: { status: 403 as const, error: 'Demo Data mode is required to modify sample reports.' },
          };
        }
        const outcome = setReportVerification(current[index], statusValue, user);
        if (!outcome.ok) {
          return { next: current, result: { status: 400 as const, error: outcome.error } };
        }
        const next = [
          ...current.slice(0, index),
          outcome.report,
          ...current.slice(index + 1),
        ];
        return { next, result: { status: 200 as const, report: outcome.report } };
      });

      if (actionResult.status !== 200) {
        res.status(actionResult.status).json({ error: actionResult.error });
        return;
      }
      res.json({ report: actionResult.report });
    } catch (err) {
      handleStorageError(res, 'POST /api/reports/:id/verification', err);
    }
  });

  app.post('/api/reports/:id/clear', requireRole('staff'), async (req, res) => {
    if (!isValidRecordId(req.params.id)) {
      res.status(400).json({ error: 'Invalid report id.' });
      return;
    }
    const user = res.locals.user as StoredUser;
    const body = req.body as { note?: unknown };

    try {
      const actionResult = await store.mutateReports<ReportActionOutcome>((current) => {
        const index = current.findIndex((r) => r.id === req.params.id);
        if (index === -1) {
          return { next: current, result: { status: 404, error: 'Report not found.' } };
        }
        if (isSampleReportRecord(current[index]) && !canAccessSampleReports(res)) {
          return {
            next: current,
            result: { status: 403 as const, error: 'Demo Data mode is required to modify sample reports.' },
          };
        }
        const outcome = clearReportRecord(current[index], user, body?.note);
        if (!outcome.ok) {
          return { next: current, result: { status: 400 as const, error: outcome.error } };
        }
        const next = [
          ...current.slice(0, index),
          outcome.report,
          ...current.slice(index + 1),
        ];
        return { next, result: { status: 200 as const, report: outcome.report } };
      });

      if (actionResult.status !== 200) {
        res.status(actionResult.status).json({ error: actionResult.error });
        return;
      }
      res.json({ report: actionResult.report });
    } catch (err) {
      handleStorageError(res, 'POST /api/reports/:id/clear', err);
    }
  });

  app.post('/api/reports/:id/reopen', requireRole('staff'), async (req, res) => {
    if (!isValidRecordId(req.params.id)) {
      res.status(400).json({ error: 'Invalid report id.' });
      return;
    }
    try {
      const actionResult = await store.mutateReports<ReportActionOutcome>((current) => {
        const index = current.findIndex((r) => r.id === req.params.id);
        if (index === -1) {
          return { next: current, result: { status: 404, error: 'Report not found.' } };
        }
        if (isSampleReportRecord(current[index]) && !canAccessSampleReports(res)) {
          return {
            next: current,
            result: { status: 403 as const, error: 'Demo Data mode is required to modify sample reports.' },
          };
        }
        const reopened = reopenReportRecord(current[index]);
        const next = [
          ...current.slice(0, index),
          reopened,
          ...current.slice(index + 1),
        ];
        return { next, result: { status: 200 as const, report: reopened } };
      });

      if (actionResult.status !== 200) {
        res.status(actionResult.status).json({ error: actionResult.error });
        return;
      }
      res.json({ report: actionResult.report });
    } catch (err) {
      handleStorageError(res, 'POST /api/reports/:id/reopen', err);
    }
  });

  app.patch('/api/reports/:id', requireRole('admin'), async (req, res) => {
    if (!isValidRecordId(req.params.id)) {
      res.status(400).json({ error: 'Invalid report id.' });
      return;
    }
    const body = req.body as {
      note?: unknown;
      locationLabel?: unknown;
      clearCoordinates?: unknown;
    };
    if (body?.note !== undefined && typeof body.note !== 'string') {
      res.status(400).json({ error: 'Note must be text.' });
      return;
    }
    if (body?.locationLabel !== undefined && typeof body.locationLabel !== 'string') {
      res.status(400).json({ error: 'Location label must be text.' });
      return;
    }
    if (body?.clearCoordinates !== undefined && typeof body.clearCoordinates !== 'boolean') {
      res.status(400).json({ error: 'clearCoordinates must be a boolean.' });
      return;
    }

    try {
      const outcome = await store.mutateReports<ReportActionOutcome>((current) => {
        const index = current.findIndex((r) => r.id === req.params.id);
        if (index === -1) {
          return {
            next: current,
            result: { status: 404, error: 'Report not found.' },
          };
        }
        if (isSampleReportRecord(current[index]) && !canAccessSampleReports(res)) {
          return {
            next: current,
            result: { status: 403, error: 'Demo Data mode is required to modify sample reports.' },
          };
        }
        const updated = updateReportPrivacyFields(current[index], {
          note: typeof body?.note === 'string' ? body.note : undefined,
          locationLabel:
            typeof body?.locationLabel === 'string' ? body.locationLabel : undefined,
          clearCoordinates: body?.clearCoordinates === true,
        });
        if (!updated.ok) {
          return {
            next: current,
            result: { status: 400, error: updated.error },
          };
        }
        return {
          next: [
            ...current.slice(0, index),
            updated.report,
            ...current.slice(index + 1),
          ],
          result: { status: 200, report: updated.report },
        };
      });

      if (outcome.status !== 200) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ report: outcome.report });
    } catch (err) {
      handleStorageError(res, 'PATCH /api/reports/:id', err);
    }
  });

  app.delete('/api/reports/:id', requireRole('admin'), async (req, res) => {
    if (!isValidRecordId(req.params.id)) {
      res.status(400).json({ error: 'Invalid report id.' });
      return;
    }
    try {
      const outcome = await store.mutateReports<{ status: 200 | 403 | 404; error?: string }>((current) => {
        const target = current.find((r) => r.id === req.params.id);
        if (!target) {
          return { next: current, result: { status: 404, error: 'Report not found.' } };
        }
        if (isSampleReportRecord(target) && !canAccessSampleReports(res)) {
          return {
            next: current,
            result: { status: 403, error: 'Demo Data mode is required to delete sample reports.' },
          };
        }
        const { next } = deleteReportById(current, req.params.id);
        return { next, result: { status: 200 } };
      });
      if (outcome.status !== 200) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ ok: true, deletedId: req.params.id });
    } catch (err) {
      handleStorageError(res, 'DELETE /api/reports/:id', err);
    }
  });

  app.get('/api/staff', requireRole('admin'), (_req, res) => {
    res.json({
      staff: users.map(sanitizeUser),
    });
  });

  app.post('/api/staff', requireRole('admin'), async (req, res) => {
    const body = req.body as {
      username?: unknown;
      displayName?: unknown;
      password?: unknown;
    };
    const username =
      typeof body?.username === 'string' ? body.username.trim() : '';
    const displayName =
      typeof body?.displayName === 'string' ? body.displayName.trim().slice(0, 60) : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!/^[a-zA-Z0-9._-]{2,40}$/.test(username)) {
      res.status(400).json({
        error: 'Username must be 2–40 characters (letters, numbers, ., _, -).',
      });
      return;
    }
    if (!displayName) {
      res.status(400).json({ error: 'Display name is required.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Temporary password must be 6–128 characters.' });
      return;
    }

    try {
      const { salt, hash } = await hashPassword(password);
      const result = await store.mutateUsers<UserCreateOutcome>((current) => {
        const duplicate = current.some(
          (u) => u.username.toLowerCase() === username.toLowerCase()
        );
        if (duplicate) {
          return {
            next: current,
            result: { status: 409, error: 'Username already exists.' },
          };
        }

        const newStaff: StoredUser = {
          id: `staff-${crypto.randomUUID()}`,
          username,
          displayName,
          role: 'staff',
          passwordHash: hash,
          salt,
          active: true,
          tokenVersion: 0,
          createdAt: new Date().toISOString(),
        };

        const next = [...current, newStaff];
        users = next;
        return {
          next,
          result: { status: 201 as const, user: newStaff },
        };
      });

      if (result.status !== 201) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({ user: sanitizeUser(result.user) });
    } catch (err) {
      handleStorageError(res, 'POST /api/staff', err);
    }
  });

  app.patch('/api/staff/:id', requireRole('admin'), async (req, res) => {
    if (!isValidRecordId(req.params.id)) {
      res.status(400).json({ error: 'Invalid staff id.' });
      return;
    }
    const body = req.body as {
      active?: unknown;
      password?: unknown;
      displayName?: unknown;
    };

    if (typeof body?.password === 'string' && body.password.length > 0) {
      if (body.password.length < 6 || body.password.length > 128) {
        res.status(400).json({ error: 'Password must be 6–128 characters.' });
        return;
      }
    }

    try {
      const hashedPassword =
        typeof body?.password === 'string' && body.password.length > 0
          ? await hashPassword(body.password)
          : null;

      const result = await store.mutateUsers<UserPatchOutcome>((current) => {
        const index = current.findIndex((u) => u.id === req.params.id);
        if (index === -1) {
          return {
            next: current,
            result: { status: 404, error: 'Staff user not found.' },
          };
        }

        const target = current[index];
        if (target.role === 'admin') {
          return {
            next: current,
            result: { status: 400 as const, error: 'Admin account cannot be modified here.' },
          };
        }

        const nextUser: StoredUser = { ...target };
        let shouldRevokeTokens = false;

        if (typeof body?.active === 'boolean') {
          if (body.active === false && target.active) {
            shouldRevokeTokens = true;
          }
          nextUser.active = body.active;
        }

        if (typeof body?.displayName === 'string' && body.displayName.trim()) {
          nextUser.displayName = body.displayName.trim().slice(0, 60);
        }

        if (hashedPassword) {
          nextUser.salt = hashedPassword.salt;
          nextUser.passwordHash = hashedPassword.hash;
          shouldRevokeTokens = true;
        }

        if (shouldRevokeTokens) {
          nextUser.tokenVersion = (target.tokenVersion ?? 0) + 1;
        }

        const next = [
          ...current.slice(0, index),
          nextUser,
          ...current.slice(index + 1),
        ];
        users = next;
        return {
          next,
          result: { status: 200 as const, user: nextUser },
        };
      });

      if (result.status !== 200) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ user: sanitizeUser(result.user) });
    } catch (err) {
      handleStorageError(res, 'PATCH /api/staff/:id', err);
    }
  });

  app.get('/api/demo/mode', requireRole('admin'), (_req, res) => {
    const user = res.locals.user as StoredUser;
    const payload = res.locals.authPayload as AuthTokenPayload;
    res.json({ enabled: isDemoEnabledForSession(user, payload) });
  });

  app.post('/api/demo/mode', requireRole('admin'), async (req, res) => {
    const payload = res.locals.authPayload as AuthTokenPayload;
    const body = req.body as { enabled?: unknown };
    if (typeof body?.enabled !== 'boolean') {
      res.status(400).json({ error: 'Boolean "enabled" value is required.' });
      return;
    }

    try {
      const nextMap = await store.mutateDemoSessions((current) => {
        const next = { ...current };
        if (body.enabled) {
          next[payload.sid] = {
            demoEnabled: true,
            exp: payload.exp,
          };
        } else {
          delete next[payload.sid];
        }
        return { next, result: next };
      });
      demoSessions = nextMap;
      res.json({ enabled: body.enabled });
    } catch (err) {
      handleStorageError(res, 'POST /api/demo/mode', err);
    }
  });

  app.get('/api/demo/zones', requireRole('admin'), requireDemoModeEnabled, (_req, res) => {
    if (zonesLoadError) {
      res.status(500).json({ error: zonesLoadError });
      return;
    }
    res.json({ zones: simulatedZones });
  });

  app.post('/api/demo/load', requireRole('admin'), requireDemoModeEnabled, async (req, res) => {
    const body = req.body as { language?: unknown };
    const language: Language = body?.language === 'ar' ? 'ar' : 'en';
    try {
      const updated = await store.mutateReports((current) => {
        const next = loadDemoReportsIntoList(current, language);
        return { next, result: next };
      });
      res.json({ reports: updated });
    } catch (err) {
      handleStorageError(res, 'POST /api/demo/load', err);
    }
  });

  app.post('/api/demo/clear', requireRole('admin'), requireDemoModeEnabled, async (_req, res) => {
    try {
      const updated = await store.mutateReports((current) => {
        const next = clearDemoReportsFromList(current);
        return { next, result: next };
      });
      res.json({ reports: updated });
    } catch (err) {
      handleStorageError(res, 'POST /api/demo/clear', err);
    }
  });

  // Phase 2: Hardened AI analysis endpoint with rate limiting, strict MIME & magic-byte validation, timeout, and signed assessment envelope
  app.post('/api/analyze-report', async (req, res) => {
    const rate = analyzeRateLimiter.checkAndRecord(getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        error: 'Rate limit exceeded for AI analysis. Please wait before trying again.',
      });
      return;
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }

    let serializedAnalyzeBytes = 0;
    try {
      serializedAnalyzeBytes = Buffer.byteLength(JSON.stringify(body), 'utf8');
    } catch {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    if (serializedAnalyzeBytes > MAX_ANALYZE_REQUEST_BODY_BYTES) {
      res.status(413).json({
        error: 'Analysis request payload exceeds maximum permitted size limit.',
      });
      return;
    }

    const reqBody = body as {
      imageBase64?: unknown;
      mimeType?: unknown;
      issueType?: unknown;
      note?: unknown;
      language?: unknown;
      privacyConsent?: unknown;
    };

    if (reqBody.privacyConsent !== true) {
      res.status(400).json({
        error:
          'Privacy notice acknowledgement is required before AI analysis.',
        assessmentSource: 'fallback',
      });
      return;
    }

    if (typeof reqBody.issueType !== 'string' || !ALLOWED_ISSUE_TYPES.has(reqBody.issueType as IssueType)) {
      res.status(400).json({ error: 'Invalid issue type.' });
      return;
    }
    const issueType = reqBody.issueType as IssueType;

    if (reqBody.language !== undefined && reqBody.language !== 'en' && reqBody.language !== 'ar') {
      res.status(400).json({ error: 'Invalid language.' });
      return;
    }
    const language: Language = reqBody.language === 'ar' ? 'ar' : 'en';

    if (reqBody.note !== undefined && typeof reqBody.note !== 'string') {
      res.status(400).json({ error: 'Note must be text.' });
      return;
    }
    // Keep visitor note private: hash it for assessment-token binding, but DO NOT send it to Gemini.
    const note = normalizeNoteText(reqBody.note);
    const noteHash = hashNoteText(note);

    const validatedImage = await decodeAndNormalizeImage(
      reqBody.imageBase64,
      reqBody.mimeType
    );
    if (!validatedImage.ok) {
      res.status(validatedImage.statusCode).json({ error: validatedImage.error });
      return;
    }

    try {
      let parsed: AiAssessment | null = null;

      if (options.geminiAnalyzeOverride) {
        parsed = await withTimeout(
          options.geminiAnalyzeOverride({
            imageBase64: validatedImage.base64,
            mimeType: validatedImage.mimeType,
            issueType,
            note: '',
            language,
          }),
          analyzeTimeoutMs
        );
      } else {
        const ai = getGeminiClient(env, analyzeTimeoutMs);
        if (!ai) {
          res.status(503).json({
            error: 'AI analysis service is currently unavailable.',
            assessmentSource: 'fallback',
          });
          return;
        }

        const targetLanguageName = language === 'ar' ? 'Arabic' : 'English';
        const systemInstruction = [
          'You are an environmental field triage assistant for Mangrove Watch in Al Dhafra, Abu Dhabi, UAE.',
          'Inspect ONLY the submitted coastal photo and selected category to produce a public-safe environmental summary.',
          'Never include personal information, phone numbers, email addresses, license plates, street addresses, or exact GPS coordinates even if visible in the image.',
          `Write "issue", "summary", and "suggestedAction" strictly in ${targetLanguageName}.`,
          'Keep "summary" to 1-2 clear, practical sentences and "suggestedAction" to 1 concrete, safe next step for visitors or local responders.',
          'Keep "severity" strictly one of "low", "medium", or "high" (always lowercase English enum).',
          'Return strict JSON only matching {"issue":"","severity":"low|medium|high","summary":"","suggestedAction":""}.',
        ].join(' ');

        const userPrompt = [
          `Selected category: ${issueType}.`,
          `Respond in ${targetLanguageName} with strict JSON only based solely on the image.`,
        ].join('\n');

        const interaction = await withTimeout(
          ai.interactions.create({
            model: 'gemini-4-hydrogen',
            system_instruction: systemInstruction,
            input: [
              {
                type: 'image',
                mime_type: validatedImage.mimeType,
                data: validatedImage.base64,
              },
              {
                type: 'text',
                text: userPrompt,
              },
            ],
            generation_config: {
              thinking_level: 'low',
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  issue: {
                    type: 'string',
                    description: 'Short label for the observed mangrove condition or threat.',
                  },
                  severity: {
                    type: 'string',
                    enum: ['low', 'medium', 'high'],
                    description: 'Urgency level: low, medium, or high.',
                  },
                  summary: {
                    type: 'string',
                    description: 'Concise 1-2 sentence public-safe summary of what appears in the photo.',
                  },
                  suggestedAction: {
                    type: 'string',
                    description: 'One practical, safe recommended action for the visitor or responders.',
                  },
                },
                required: ['issue', 'severity', 'summary', 'suggestedAction'],
              },
            },
            store: false,
          }),
          analyzeTimeoutMs
        );

        parsed = parseStrictAiJson(interaction.output_text, issueType, language);
      }

      if (!parsed) {
        res.status(502).json({
          error: 'Invalid AI response format.',
          assessmentSource: 'fallback',
        });
        return;
      }

      // Defense-in-depth: never sign or publish an AI summary that leaks private note content or PII.
      if (assessmentContainsSensitiveLeak(parsed, note)) {
        res.status(502).json({
          error: 'AI response did not pass public safety screening.',
          assessmentSource: 'fallback',
        });
        return;
      }

      const assessmentToken = signAssessmentToken(
        {
          issueType,
          photoHash: validatedImage.sha256,
          noteHash,
          assessment: parsed,
        },
        assessmentSigningSecret
      );

      res.json({
        ...parsed,
        assessmentSource: 'gemini',
        assessmentToken,
      });
    } catch (error) {
      console.error('Error in /api/analyze-report:', getSafeErrorSummary(error));
      if (error instanceof TimeoutError) {
        res.status(504).json({
          error: 'AI analysis timed out.',
          assessmentSource: 'fallback',
        });
        return;
      }
      res.status(502).json({
        error: 'Unable to complete AI analysis.',
        assessmentSource: 'fallback',
      });
    }
  });

  app.post('/api/explain-zone', requireRole('admin'), requireDemoModeEnabled, async (req, res) => {
    const user = res.locals.user as StoredUser;
    const rate = explainRateLimiter.checkAndRecord(`${user.id}:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        error: 'Rate limit exceeded for zone explanations. Please wait before trying again.',
      });
      return;
    }

    try {
      const body = req.body as {
        zoneName?: unknown;
        language?: unknown;
        metrics?: unknown;
      };

      const zoneName =
        typeof body?.zoneName === 'string' ? body.zoneName.trim().slice(0, 120) : '';
      const language: Language = body?.language === 'ar' ? 'ar' : 'en';
      const metrics =
        body?.metrics && typeof body.metrics === 'object' && !Array.isArray(body.metrics)
          ? (body.metrics as Record<string, unknown>)
          : null;

      if (!zoneName || !metrics) {
        res.status(400).json({ error: 'Zone name and numeric metrics are required.' });
        return;
      }

      const ai = getGeminiClient(env, analyzeTimeoutMs);
      if (!ai) {
        res.status(503).json({ error: 'Gemini API is not configured.' });
        return;
      }

      const targetLanguageName = language === 'ar' ? 'Arabic' : 'English';
      const systemInstruction = [
        'You summarize mangrove screening numbers for Al Dhafra field teams.',
        `Respond in ${targetLanguageName} in 2 short sentences.`,
        'Use ONLY the provided numbers, dates, and zone name.',
        'Do NOT invent causes, species names, weather events, or external facts.',
        'Mention that field verification is needed if risk is medium or high.',
      ].join(' ');

      const safeNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
      const safeStr = (v: unknown) => (typeof v === 'string' ? v.slice(0, 32) : null);

      const userPrompt = JSON.stringify({
        zoneName,
        totalScore: safeNum(metrics.totalScore),
        latestDate: safeStr(metrics.latestDate),
        baselineDate: safeStr(metrics.baselineDate),
        latestNdvi: safeNum(metrics.latestNdvi),
        latestNdmi: safeNum(metrics.latestNdmi),
        latestRedEdge: safeNum(metrics.latestRedEdge),
        ndviTrendDelta: safeNum(metrics.ndviTrendDelta),
        sameMonthAnomalyDelta: safeNum(metrics.sameMonthAnomalyDelta),
        ndmiDelta: safeNum(metrics.ndmiDelta),
        redEdgeDelta: safeNum(metrics.redEdgeDelta),
        developmentScore: safeNum(metrics.developmentScore),
        linkedReports90dCount: safeNum(metrics.linkedReports90dCount),
      });

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction: systemInstruction,
          input: `Summarize these exact numbers in ${targetLanguageName}:\n${userPrompt}`,
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
        }),
        analyzeTimeoutMs
      );

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Empty explanation response.' });
        return;
      }

      res.json({ explanation: text });
    } catch (error) {
      console.error('Error in /api/explain-zone:', getSafeErrorSummary(error));
      if (error instanceof TimeoutError) {
        res.status(504).json({ error: 'Zone explanation timed out.' });
        return;
      }
      res.status(502).json({ error: 'Unable to generate zone explanation.' });
    }
  });

  if (!options.skipVite) {
    if (env.NODE_ENV === 'production') {
      const distDir = path.resolve(__dirname, 'dist');
      const indexHtml = path.join(distDir, 'index.html');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        if (fs.existsSync(indexHtml)) {
          res.sendFile(indexHtml);
        } else {
          res.status(404).send('Build output not found.');
        }
      });
    } else {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  }

  return {
    app,
    store,
    reportsFile: store.reportsFile,
    usersFile: store.usersFile,
    revokedSessionsFile: store.revokedSessionsFile,
    loginEnabled,
    zonesLoadError,
    zonesCount: simulatedZones.length,
  };
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === __filename;

if (isEntryPoint) {
  const port = Number(process.env.PORT) || 3000;
  createApp()
    .then(({ app }) => {
      app.listen(port, '0.0.0.0', () => {
        console.log(`Mangrove Pulse server listening on port ${port}`);
      });
    })
    .catch((err) => {
      console.error('[Mangrove Pulse] Fatal startup error:', getSafeErrorSummary(err));
      process.exit(1);
    });
}

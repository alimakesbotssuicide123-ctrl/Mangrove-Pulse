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
  createIpRateLimiter,
  delay,
  extractBearerToken,
  hashPassword,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
  type AuthTokenPayload,
} from './src/server/auth.ts';
import {
  clearDemoReportsFromList,
  clearReportRecord,
  ensureAdminFromEnv,
  loadDemoReportsIntoList,
  loadDemoSessionsFile,
  loadReportsFile,
  loadUsersFile,
  loadZonesFile,
  reopenReportRecord,
  sanitizeUser,
  saveDemoSessionsFile,
  saveReportsFile,
  saveUsersFile,
  setReportVerification,
  toggleReportResponder,
  validateAndBuildNewReport,
  type DemoSessionRecord,
} from './src/server/store.ts';
import type {
  IssueType,
  Language,
  MangroveReport,
  StoredUser,
  UserRole,
} from './src/types/report.ts';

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
  env?: Record<string, string | undefined>;
  skipVite?: boolean;
  failedLoginDelayMs?: number;
}

function getGeminiClient(env: Record<string, string | undefined>): GoogleGenAI | null {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 10000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('AI request timed out'));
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

export async function createApp(options: ServerOptions = {}) {
  const env = options.env ?? process.env;
  const dataDir = options.dataDir ?? path.resolve(__dirname, 'data');
  const failedLoginDelayMs = options.failedLoginDelayMs ?? 1000;
  const reportsFile = path.join(dataDir, 'reports.json');
  const usersFile = path.join(dataDir, 'users.json');
  const demoSessionsFile = path.join(dataDir, 'demo-sessions.json');
  const zonesFile = path.resolve(__dirname, 'src/data/zones.json');

  let reports: MangroveReport[] = loadReportsFile(reportsFile);
  let users: StoredUser[] = loadUsersFile(usersFile);
  let demoSessions: Record<string, DemoSessionRecord> = loadDemoSessionsFile(demoSessionsFile);
  const simulatedZones = loadZonesFile(zonesFile);

  const bootstrap = await ensureAdminFromEnv(users, env);
  const loginEnabled = bootstrap.loginEnabled;
  const tokenSecret = bootstrap.tokenSecret;
  users = bootstrap.users;

  if (!loginEnabled) {
    console.warn(`[Mangrove Pulse Auth] ${bootstrap.warning}`);
  } else {
    saveUsersFile(usersFile, users);
  }

  const reportRateLimiter = createIpRateLimiter(5, 10 * 60 * 1000);

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (
      err &&
      typeof err === 'object' &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({ error: 'Payload exceeds size limit.' });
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
    const payload = verifyAuthToken(token, tokenSecret);
    if (!payload) {
      return null;
    }
    const user = users.find((u) => u.id === payload.sub && u.active);
    if (!user) {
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

  function requireDemoModeEnabled(_req: Request, res: Response, next: NextFunction) {
    const user = res.locals.user as StoredUser | undefined;
    const payload = res.locals.authPayload as AuthTokenPayload | undefined;
    if (!user || !payload || !isDemoEnabledForSession(user, payload)) {
      res.status(403).json({ error: 'Demo Data mode is currently OFF.' });
      return;
    }
    next();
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
    });
  });

  app.post('/api/login', async (req, res) => {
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

    if (!username || !password) {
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
      { id: user.id, username: user.username, role: user.role },
      tokenSecret
    );
    res.json({
      token,
      user: sanitizeUser(user),
      demoEnabled: false,
    });
  });

  app.post('/api/logout', (req, res) => {
    const auth = authenticateSession(req);
    if (auth && demoSessions[auth.payload.sid]) {
      const nextSessions = { ...demoSessions };
      delete nextSessions[auth.payload.sid];
      demoSessions = nextSessions;
      saveDemoSessionsFile(demoSessionsFile, demoSessions);
    }
    res.json({ ok: true });
  });

  app.get('/api/reports', (req, res) => {
    const auth = authenticateSession(req);
    const includeSamples = Boolean(
      auth && isDemoEnabledForSession(auth.user, auth.payload)
    );
    const visibleReports = includeSamples
      ? reports
      : reports.filter((r) => !r.isSample && !r.id.startsWith('sample-'));
    res.json({ reports: visibleReports });
  });

  app.post('/api/reports', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rate = reportRateLimiter.checkAndRecord(clientIp);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        error: 'Rate limit exceeded. Maximum 5 reports every 10 minutes.',
      });
      return;
    }

    const result = validateAndBuildNewReport(req.body);
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    reports = [result.report, ...reports];
    saveReportsFile(reportsFile, reports);
    res.status(201).json({ report: result.report });
  });

  app.post('/api/reports/:id/respond', requireRole('staff'), (req, res) => {
    const user = res.locals.user as StoredUser;
    const index = reports.findIndex((r) => r.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    const outcome = toggleReportResponder(reports[index], user);
    if (!outcome.ok) {
      res.status(400).json({ error: outcome.error });
      return;
    }

    reports = [
      ...reports.slice(0, index),
      outcome.report,
      ...reports.slice(index + 1),
    ];
    saveReportsFile(reportsFile, reports);
    res.json({ report: outcome.report });
  });

  app.post('/api/reports/:id/verification', requireRole('staff'), (req, res) => {
    const index = reports.findIndex((r) => r.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    const body = req.body as { status?: unknown; verificationStatus?: unknown };
    const statusValue = body?.status ?? body?.verificationStatus;
    const outcome = setReportVerification(reports[index], statusValue);
    if (!outcome.ok) {
      res.status(400).json({ error: outcome.error });
      return;
    }

    reports = [
      ...reports.slice(0, index),
      outcome.report,
      ...reports.slice(index + 1),
    ];
    saveReportsFile(reportsFile, reports);
    res.json({ report: outcome.report });
  });

  app.post('/api/reports/:id/clear', requireRole('staff'), (req, res) => {
    const user = res.locals.user as StoredUser;
    const index = reports.findIndex((r) => r.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    const body = req.body as { note?: unknown };
    const outcome = clearReportRecord(reports[index], user, body?.note);
    if (!outcome.ok) {
      res.status(400).json({ error: outcome.error });
      return;
    }

    reports = [
      ...reports.slice(0, index),
      outcome.report,
      ...reports.slice(index + 1),
    ];
    saveReportsFile(reportsFile, reports);
    res.json({ report: outcome.report });
  });

  app.post('/api/reports/:id/reopen', requireRole('staff'), (req, res) => {
    const index = reports.findIndex((r) => r.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    const reopened = reopenReportRecord(reports[index]);
    reports = [
      ...reports.slice(0, index),
      reopened,
      ...reports.slice(index + 1),
    ];
    saveReportsFile(reportsFile, reports);
    res.json({ report: reopened });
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

    const duplicate = users.some(
      (u) => u.username.toLowerCase() === username.toLowerCase()
    );
    if (duplicate) {
      res.status(409).json({ error: 'Username already exists.' });
      return;
    }

    const { salt, hash } = await hashPassword(password);
    const newStaff: StoredUser = {
      id: `staff-${crypto.randomUUID()}`,
      username,
      displayName,
      role: 'staff',
      passwordHash: hash,
      salt,
      active: true,
      createdAt: new Date().toISOString(),
    };

    users = [...users, newStaff];
    saveUsersFile(usersFile, users);
    res.status(201).json({ user: sanitizeUser(newStaff) });
  });

  app.patch('/api/staff/:id', requireRole('admin'), async (req, res) => {
    const index = users.findIndex((u) => u.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Staff user not found.' });
      return;
    }

    const target = users[index];
    if (target.role === 'admin') {
      res.status(400).json({ error: 'Admin account cannot be modified here.' });
      return;
    }

    const body = req.body as {
      active?: unknown;
      password?: unknown;
      displayName?: unknown;
    };

    let nextUser = { ...target };

    if (typeof body?.active === 'boolean') {
      nextUser.active = body.active;
    }

    if (typeof body?.displayName === 'string' && body.displayName.trim()) {
      nextUser.displayName = body.displayName.trim().slice(0, 60);
    }

    if (typeof body?.password === 'string' && body.password.length > 0) {
      if (body.password.length < 6 || body.password.length > 128) {
        res.status(400).json({ error: 'Password must be 6–128 characters.' });
        return;
      }
      const { salt, hash } = await hashPassword(body.password);
      nextUser.salt = salt;
      nextUser.passwordHash = hash;
    }

    users = [
      ...users.slice(0, index),
      nextUser,
      ...users.slice(index + 1),
    ];
    saveUsersFile(usersFile, users);
    res.json({ user: sanitizeUser(nextUser) });
  });

  app.get('/api/demo/mode', requireRole('admin'), (_req, res) => {
    const user = res.locals.user as StoredUser;
    const payload = res.locals.authPayload as AuthTokenPayload;
    res.json({ enabled: isDemoEnabledForSession(user, payload) });
  });

  app.post('/api/demo/mode', requireRole('admin'), (req, res) => {
    const payload = res.locals.authPayload as AuthTokenPayload;
    const body = req.body as { enabled?: unknown };
    if (typeof body?.enabled !== 'boolean') {
      res.status(400).json({ error: 'Boolean "enabled" value is required.' });
      return;
    }

    const nextSessions = { ...demoSessions };
    if (body.enabled) {
      nextSessions[payload.sid] = {
        demoEnabled: true,
        exp: payload.exp,
      };
    } else {
      delete nextSessions[payload.sid];
    }
    demoSessions = nextSessions;
    saveDemoSessionsFile(demoSessionsFile, demoSessions);
    res.json({ enabled: body.enabled });
  });

  app.get('/api/demo/zones', requireRole('admin'), requireDemoModeEnabled, (_req, res) => {
    res.json({ zones: simulatedZones });
  });

  app.post('/api/demo/load', requireRole('admin'), requireDemoModeEnabled, (req, res) => {
    const body = req.body as { language?: unknown };
    const language: Language = body?.language === 'ar' ? 'ar' : 'en';
    reports = loadDemoReportsIntoList(reports, language);
    saveReportsFile(reportsFile, reports);
    res.json({ reports });
  });

  app.post('/api/demo/clear', requireRole('admin'), requireDemoModeEnabled, (_req, res) => {
    reports = clearDemoReportsFromList(reports);
    saveReportsFile(reportsFile, reports);
    res.json({ reports });
  });

  app.post('/api/analyze-report', async (req, res) => {
    try {
      const body = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
        issueType?: unknown;
        note?: unknown;
        language?: unknown;
      };

      const imageBase64 =
        typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const mimeType =
        typeof body.mimeType === 'string' && body.mimeType.startsWith('image/')
          ? body.mimeType
          : 'image/jpeg';
      const issueType: IssueType =
        typeof body.issueType === 'string' &&
        ALLOWED_ISSUE_TYPES.has(body.issueType as IssueType)
          ? (body.issueType as IssueType)
          : 'litter';
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 600) : '';
      const language: Language = body.language === 'ar' ? 'ar' : 'en';

      if (!imageBase64) {
        res.status(400).json({ error: 'Photo data is required.' });
        return;
      }

      const ai = getGeminiClient(env);
      if (!ai) {
        res.status(503).json({ error: 'Gemini API is not configured.' });
        return;
      }

      const targetLanguageName = language === 'ar' ? 'Arabic' : 'English';
      const systemInstruction = [
        'You are an environmental field triage assistant for Mangrove Watch in Al Dhafra, Abu Dhabi, UAE.',
        'Inspect the submitted coastal photo and optional visitor note.',
        `Write "issue", "summary", and "suggestedAction" strictly in ${targetLanguageName}.`,
        'Keep "summary" to 1-2 clear, practical sentences and "suggestedAction" to 1 concrete, safe next step for visitors or local responders.',
        'Keep "severity" strictly one of "low", "medium", or "high" (always lowercase English enum).',
        'Return strict JSON only matching {"issue":"","severity":"low|medium|high","summary":"","suggestedAction":""}.',
      ].join(' ');

      const userPrompt = [
        `Selected category: ${issueType}.`,
        note ? `Visitor note: ${note}` : 'No additional visitor note provided.',
        `Respond in ${targetLanguageName} with strict JSON only.`,
      ].join('\n');

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction: systemInstruction,
          input: [
            {
              type: 'image',
              mime_type: mimeType,
              data: imageBase64,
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
                  description: 'Concise 1-2 sentence summary of what appears in the photo and note.',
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
        12000
      );

      const parsed = parseStrictAiJson(interaction.output_text, issueType, language);
      if (!parsed) {
        res.status(502).json({ error: 'Invalid AI response format.' });
        return;
      }

      res.json(parsed);
    } catch (error) {
      console.error('Error in /api/analyze-report:', error);
      res.status(502).json({ error: 'Unable to complete AI analysis.' });
    }
  });

  app.post('/api/explain-zone', requireRole('admin'), requireDemoModeEnabled, async (req, res) => {
    try {
      const body = req.body as {
        zoneName?: unknown;
        language?: unknown;
        metrics?: unknown;
      };

      const zoneName =
        typeof body.zoneName === 'string' ? body.zoneName.trim().slice(0, 120) : '';
      const language: Language = body.language === 'ar' ? 'ar' : 'en';
      const metrics =
        body.metrics && typeof body.metrics === 'object'
          ? (body.metrics as Record<string, unknown>)
          : null;

      if (!zoneName || !metrics) {
        res.status(400).json({ error: 'Zone name and numeric metrics are required.' });
        return;
      }

      const ai = getGeminiClient(env);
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

      const userPrompt = JSON.stringify({
        zoneName,
        totalScore: metrics.totalScore,
        latestDate: metrics.latestDate,
        baselineDate: metrics.baselineDate,
        latestNdvi: metrics.latestNdvi,
        latestNdmi: metrics.latestNdmi,
        latestRedEdge: metrics.latestRedEdge,
        ndviTrendDelta: metrics.ndviTrendDelta,
        sameMonthAnomalyDelta: metrics.sameMonthAnomalyDelta,
        ndmiDelta: metrics.ndmiDelta,
        redEdgeDelta: metrics.redEdgeDelta,
        developmentScore: metrics.developmentScore,
        linkedReports90dCount: metrics.linkedReports90dCount,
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
        12000
      );

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Empty explanation response.' });
        return;
      }

      res.json({ explanation: text });
    } catch (error) {
      console.error('Error in /api/explain-zone:', error);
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

  return { app, reportsFile, usersFile, loginEnabled };
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === __filename;

if (isEntryPoint) {
  const port = Number(process.env.PORT) || 3000;
  createApp().then(({ app }) => {
    app.listen(port, '0.0.0.0', () => {
      console.log(`Mangrove Pulse server listening on port ${port}`);
    });
  });
}

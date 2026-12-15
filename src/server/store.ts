import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveReportStatus, resolveVerificationStatus } from '../lib/reportUtils.ts';
import { buildSampleReports } from '../lib/sampleReports.ts';
import { findNearestZone } from '../lib/zoneRisk.ts';
import type {
  IssueType,
  Language,
  MangroveReport,
  MangroveZone,
  PublicUser,
  ReportLocation,
  ReportResponder,
  Severity,
  StoredUser,
  VerificationStatus,
} from '../types/report.ts';
import { hashPassword } from './auth.ts';

export const MAX_REPORT_PAYLOAD_BYTES = Math.floor(1.5 * 1024 * 1024); // 1.5 MB

const ALLOWED_ISSUE_TYPES = new Set<IssueType>([
  'litter',
  'oil_sheen',
  'damaged_trees',
  'vehicle_tracks',
  'healthy_regrowth',
]);

const ALLOWED_SEVERITIES = new Set<Severity>(['low', 'medium', 'high']);

const ALLOWED_VERIFICATIONS = new Set<VerificationStatus>([
  'unverified',
  'verified',
  'false_alarm',
]);

function readJsonArrayFile<T>(filePath: string): T[] {
  try {
    if (!fs.existsSync(filePath)) {
      return [];
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch (err) {
    console.error(`Failed to read store file ${filePath}:`, err);
    return [];
  }
}

export function loadZonesFile(filePath: string): MangroveZone[] {
  return readJsonArrayFile<MangroveZone>(filePath).filter(
    (z): z is MangroveZone =>
      Boolean(z) &&
      typeof z.id === 'string' &&
      typeof z.name === 'string' &&
      typeof z.nameAr === 'string' &&
      typeof z.lat === 'number' &&
      typeof z.lng === 'number' &&
      typeof z.developmentProximityScore === 'number' &&
      Array.isArray(z.monthlySeries)
  );
}

function writeJsonArrayFile<T>(filePath: string, items: T[]): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(items, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

export function sanitizeUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt,
  };
}

export function normalizeReportRecord(report: MangroveReport): MangroveReport {
  const responders: ReportResponder[] = Array.isArray(report.responders)
    ? report.responders.filter(
        (r): r is ReportResponder =>
          Boolean(r) &&
          typeof r.staffId === 'string' &&
          typeof r.staffName === 'string' &&
          typeof r.joinedAt === 'string'
      )
    : [];

  return {
    ...report,
    verificationStatus: resolveVerificationStatus(report),
    status: resolveReportStatus({ status: report.status, responders }),
    responders,
    clearedBy: typeof report.clearedBy === 'string' ? report.clearedBy : null,
    clearedAt: typeof report.clearedAt === 'string' ? report.clearedAt : null,
    clearNote: typeof report.clearNote === 'string' ? report.clearNote : null,
  };
}

export function loadReportsFile(filePath: string): MangroveReport[] {
  return readJsonArrayFile<MangroveReport>(filePath).map(normalizeReportRecord);
}

export function saveReportsFile(filePath: string, reports: MangroveReport[]): void {
  writeJsonArrayFile(filePath, reports.map(normalizeReportRecord));
}

export function loadUsersFile(filePath: string): StoredUser[] {
  return readJsonArrayFile<StoredUser>(filePath).filter(
    (u): u is StoredUser =>
      Boolean(u) &&
      typeof u.id === 'string' &&
      typeof u.username === 'string' &&
      typeof u.displayName === 'string' &&
      (u.role === 'staff' || u.role === 'admin') &&
      typeof u.passwordHash === 'string' &&
      typeof u.salt === 'string' &&
      typeof u.active === 'boolean' &&
      typeof u.createdAt === 'string'
  );
}

export function saveUsersFile(filePath: string, users: StoredUser[]): void {
  writeJsonArrayFile(filePath, users);
}

export interface DemoSessionRecord {
  demoEnabled: boolean;
  exp: number;
}

export function loadDemoSessionsFile(
  filePath: string,
  nowMs: number = Date.now()
): Record<string, DemoSessionRecord> {
  try {
    if (!fs.existsSync(filePath)) {
      return {};
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, DemoSessionRecord> = {};
    for (const [sid, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        sid &&
        value &&
        typeof value === 'object' &&
        typeof (value as Partial<DemoSessionRecord>).demoEnabled === 'boolean' &&
        typeof (value as Partial<DemoSessionRecord>).exp === 'number' &&
        (value as Partial<DemoSessionRecord>).exp! > nowMs
      ) {
        result[sid] = {
          demoEnabled: Boolean((value as Partial<DemoSessionRecord>).demoEnabled),
          exp: Number((value as Partial<DemoSessionRecord>).exp),
        };
      }
    }
    return result;
  } catch (err) {
    console.error(`Failed to read demo sessions file ${filePath}:`, err);
    return {};
  }
}

export function saveDemoSessionsFile(
  filePath: string,
  sessions: Record<string, DemoSessionRecord>,
  nowMs: number = Date.now()
): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const pruned: Record<string, DemoSessionRecord> = {};
  for (const [sid, record] of Object.entries(sessions)) {
    if (record.demoEnabled && record.exp > nowMs) {
      pruned[sid] = record;
    }
  }
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(pruned, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

export async function ensureAdminFromEnv(
  existingUsers: StoredUser[],
  env: Record<string, string | undefined> = process.env
): Promise<{
  loginEnabled: boolean;
  tokenSecret: string;
  users: StoredUser[];
  warning?: string;
}> {
  const adminUsername = env.ADMIN_USERNAME?.trim() ?? '';
  const adminPassword = env.ADMIN_PASSWORD ?? '';
  const tokenSecret = env.TOKEN_SECRET?.trim() ?? '';

  if (!adminUsername || !adminPassword || !tokenSecret) {
    return {
      loginEnabled: false,
      tokenSecret: '',
      users: existingUsers,
      warning:
        'Staff/admin login is disabled: set ADMIN_USERNAME, ADMIN_PASSWORD, and TOKEN_SECRET environment variables to enable authentication.',
    };
  }

  const { salt, hash } = await hashPassword(adminPassword);
  const existingAdmin = existingUsers.find((u) => u.role === 'admin');
  const nonAdminUsers = existingUsers.filter(
    (u) =>
      u.role !== 'admin' &&
      u.username.toLowerCase() !== adminUsername.toLowerCase()
  );

  const adminUser: StoredUser = {
    id: existingAdmin?.id ?? `admin-${crypto.randomUUID()}`,
    username: adminUsername,
    displayName: existingAdmin?.displayName || 'Administrator',
    role: 'admin',
    passwordHash: hash,
    salt,
    active: true,
    createdAt: existingAdmin?.createdAt ?? new Date().toISOString(),
  };

  return {
    loginEnabled: true,
    tokenSecret,
    users: [adminUser, ...nonAdminUsers],
  };
}

export type ReportPayloadValidationResult =
  | { ok: true; report: MangroveReport }
  | { ok: false; statusCode: 400 | 413; error: string };

export function validateAndBuildNewReport(
  rawBody: unknown,
  nowIso: string = new Date().toISOString(),
  maxPayloadBytes: number = MAX_REPORT_PAYLOAD_BYTES
): ReportPayloadValidationResult {
  if (!rawBody || typeof rawBody !== 'object') {
    return { ok: false, statusCode: 400, error: 'Invalid report payload.' };
  }

  let serializedBytes = 0;
  try {
    serializedBytes = Buffer.byteLength(JSON.stringify(rawBody), 'utf8');
  } catch {
    return { ok: false, statusCode: 400, error: 'Invalid report payload.' };
  }
  if (serializedBytes > maxPayloadBytes) {
    return { ok: false, statusCode: 413, error: 'Report payload exceeds 1.5 MB limit.' };
  }

  const body = rawBody as Record<string, unknown>;
  const issueType = body.issueType;
  if (typeof issueType !== 'string' || !ALLOWED_ISSUE_TYPES.has(issueType as IssueType)) {
    return { ok: false, statusCode: 400, error: 'Invalid issue type.' };
  }

  const photoDataUrl =
    typeof body.photoDataUrl === 'string' ? body.photoDataUrl.trim() : '';
  if (!photoDataUrl) {
    return { ok: false, statusCode: 400, error: 'Photo is required.' };
  }
  if (Buffer.byteLength(photoDataUrl, 'utf8') > maxPayloadBytes) {
    return { ok: false, statusCode: 413, error: 'Photo payload exceeds 1.5 MB limit.' };
  }
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(photoDataUrl)) {
    return { ok: false, statusCode: 400, error: 'Photo must be a valid compressed base64 image.' };
  }

  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 600) : '';

  const rawLoc = body.location;
  if (!rawLoc || typeof rawLoc !== 'object') {
    return { ok: false, statusCode: 400, error: 'Location is required.' };
  }
  const locObj = rawLoc as Record<string, unknown>;
  const label = typeof locObj.label === 'string' ? locObj.label.trim().slice(0, 200) : '';
  const hasLat = typeof locObj.lat === 'number' && Number.isFinite(locObj.lat);
  const hasLng = typeof locObj.lng === 'number' && Number.isFinite(locObj.lng);

  if (hasLat && (Number(locObj.lat) < -90 || Number(locObj.lat) > 90)) {
    return { ok: false, statusCode: 400, error: 'Invalid latitude.' };
  }
  if (hasLng && (Number(locObj.lng) < -180 || Number(locObj.lng) > 180)) {
    return { ok: false, statusCode: 400, error: 'Invalid longitude.' };
  }
  if (!label && !(hasLat && hasLng)) {
    return { ok: false, statusCode: 400, error: 'Location label or coordinates required.' };
  }

  const location: ReportLocation = {
    label:
      label ||
      `${Number(locObj.lat).toFixed(5)}, ${Number(locObj.lng).toFixed(5)}`,
    ...(hasLat && hasLng ? { lat: Number(locObj.lat), lng: Number(locObj.lng) } : {}),
  };

  const rawAssessment = body.assessment;
  if (!rawAssessment || typeof rawAssessment !== 'object') {
    return { ok: false, statusCode: 400, error: 'Assessment is required.' };
  }
  const assessObj = rawAssessment as Record<string, unknown>;
  const issue = typeof assessObj.issue === 'string' ? assessObj.issue.trim().slice(0, 120) : '';
  const summary =
    typeof assessObj.summary === 'string' ? assessObj.summary.trim().slice(0, 600) : '';
  const suggestedAction =
    typeof assessObj.suggestedAction === 'string'
      ? assessObj.suggestedAction.trim().slice(0, 400)
      : '';
  const severity = assessObj.severity;

  if (
    !issue ||
    !summary ||
    !suggestedAction ||
    typeof severity !== 'string' ||
    !ALLOWED_SEVERITIES.has(severity as Severity)
  ) {
    return { ok: false, statusCode: 400, error: 'Incomplete assessment payload.' };
  }

  const nearest = findNearestZone(location);

  const report: MangroveReport = {
    id: crypto.randomUUID(),
    issueType: issueType as IssueType,
    photoDataUrl,
    note,
    location,
    zoneId: nearest.zone?.id ?? null,
    verificationStatus: 'unverified',
    status: 'open',
    responders: [],
    clearedBy: null,
    clearedAt: null,
    clearNote: null,
    isSample: false,
    createdAt: nowIso,
    assessment: {
      issue,
      severity: severity as Severity,
      summary,
      suggestedAction,
    },
    usedFallback: Boolean(body.usedFallback),
  };

  return { ok: true, report };
}

export function toggleReportResponder(
  report: MangroveReport,
  staffUser: Pick<PublicUser, 'id' | 'displayName'>,
  nowIso: string = new Date().toISOString()
): { ok: true; report: MangroveReport } | { ok: false; error: string } {
  const normalized = normalizeReportRecord(report);
  if (normalized.status === 'cleared') {
    return { ok: false, error: 'Cannot respond to a cleared report. Reopen it first.' };
  }

  const currentResponders = normalized.responders ?? [];
  const exists = currentResponders.some((r) => r.staffId === staffUser.id);
  const nextResponders = exists
    ? currentResponders.filter((r) => r.staffId !== staffUser.id)
    : [
        ...currentResponders,
        {
          staffId: staffUser.id,
          staffName: staffUser.displayName,
          joinedAt: nowIso,
        },
      ];

  return {
    ok: true,
    report: {
      ...normalized,
      responders: nextResponders,
      status: nextResponders.length > 0 ? 'responding' : 'open',
    },
  };
}

export function setReportVerification(
  report: MangroveReport,
  status: unknown
): { ok: true; report: MangroveReport } | { ok: false; error: string } {
  if (typeof status !== 'string' || !ALLOWED_VERIFICATIONS.has(status as VerificationStatus)) {
    return { ok: false, error: 'Invalid verification status.' };
  }
  const normalized = normalizeReportRecord(report);
  return {
    ok: true,
    report: {
      ...normalized,
      verificationStatus: status as VerificationStatus,
    },
  };
}

export function clearReportRecord(
  report: MangroveReport,
  staffUser: Pick<PublicUser, 'displayName'>,
  note: unknown,
  nowIso: string = new Date().toISOString()
): { ok: true; report: MangroveReport } | { ok: false; error: string } {
  const trimmedNote = typeof note === 'string' ? note.trim().slice(0, 500) : '';
  if (!trimmedNote) {
    return { ok: false, error: 'A clear note is required.' };
  }
  const normalized = normalizeReportRecord(report);
  return {
    ok: true,
    report: {
      ...normalized,
      status: 'cleared',
      clearedBy: staffUser.displayName,
      clearedAt: nowIso,
      clearNote: trimmedNote,
    },
  };
}

export function reopenReportRecord(report: MangroveReport): MangroveReport {
  const normalized = normalizeReportRecord(report);
  return {
    ...normalized,
    status: 'open',
    responders: [],
    clearedBy: null,
    clearedAt: null,
    clearNote: null,
  };
}

export function loadDemoReportsIntoList(
  existingReports: MangroveReport[],
  language: Language = 'en',
  nowMs: number = Date.now()
): MangroveReport[] {
  const samples = buildSampleReports(language, nowMs).map(normalizeReportRecord);
  const sampleIds = new Set(samples.map((s) => s.id));
  const remaining = existingReports.filter(
    (r) => !r.isSample && !sampleIds.has(r.id)
  );
  return [...samples, ...remaining];
}

export function clearDemoReportsFromList(
  existingReports: MangroveReport[]
): MangroveReport[] {
  return existingReports.filter((r) => !r.isSample && !r.id.startsWith('sample-'));
}

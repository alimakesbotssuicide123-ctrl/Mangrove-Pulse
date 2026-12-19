import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildFallbackAssessment } from '../lib/aiSchema.ts';
import { resolveReportStatus, resolveVerificationStatus } from '../lib/reportUtils.ts';
import { buildSampleReports } from '../lib/sampleReports.ts';
import { AL_DHAFRA_ZONE_LOCATIONS } from '../lib/zoneLocations.ts';
import { findNearestZone } from '../lib/zoneRisk.ts';
import type {
  AiAssessment,
  AssessmentSource,
  IssueType,
  Language,
  MangroveReport,
  MangroveZone,
  PublicUser,
  ReportLocation,
  ReportResponder,
  StoredUser,
  VerificationStatus,
} from '../types/report.ts';
import { hashPassword, verifyAssessmentToken } from './auth.ts';
import { MAX_IMAGE_BYTES, validateImageDataUrl } from './imageValidation.ts';

export const MAX_REPORT_PAYLOAD_BYTES = MAX_IMAGE_BYTES; // 1.5 MB
export const EXPECTED_DEMO_ZONE_COUNT = 6;

const ALLOWED_ISSUE_TYPES = new Set<IssueType>([
  'litter',
  'oil_sheen',
  'damaged_trees',
  'vehicle_tracks',
  'healthy_regrowth',
]);

const ALLOWED_VERIFICATIONS = new Set<VerificationStatus>([
  'unverified',
  'verified',
  'false_alarm',
]);

const RAW_COORDS_LABEL_RE =
  /^\s*-?\d{1,3}(?:\.\d+)?\s*[,;\s]\s*-?\d{1,3}(?:\.\d+)?\s*$/;

export class ZoneDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZoneDataError';
  }
}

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

export function validateZonesData(raw: unknown, sourceLabel: string = 'zones.json'): MangroveZone[] {
  if (!Array.isArray(raw)) {
    throw new ZoneDataError(`Invalid zone dataset (${sourceLabel}): expected a JSON array.`);
  }
  if (raw.length !== EXPECTED_DEMO_ZONE_COUNT) {
    throw new ZoneDataError(
      `Invalid zone dataset (${sourceLabel}): expected exactly ${EXPECTED_DEMO_ZONE_COUNT} demonstration zones, found ${raw.length}.`
    );
  }

  const expectedIds = new Set(AL_DHAFRA_ZONE_LOCATIONS.map((z) => z.id));
  const seenIds = new Set<string>();
  const validated: MangroveZone[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') {
      throw new ZoneDataError(`Invalid zone dataset (${sourceLabel}): entry #${i} is not an object.`);
    }
    const z = item as Record<string, unknown>;
    if (typeof z.id !== 'string' || !/^[a-z0-9-]+$/.test(z.id)) {
      throw new ZoneDataError(`Invalid zone dataset (${sourceLabel}): entry #${i} has an invalid id.`);
    }
    if (seenIds.has(z.id)) {
      throw new ZoneDataError(`Invalid zone dataset (${sourceLabel}): duplicate zone id "${z.id}".`);
    }
    if (!expectedIds.has(z.id)) {
      throw new ZoneDataError(
        `Invalid zone dataset (${sourceLabel}): unexpected zone id "${z.id}".`
      );
    }
    if (z.provenance !== 'simulated') {
      throw new ZoneDataError(
        `Invalid zone dataset (${sourceLabel}): zone "${z.id}" must declare "provenance": "simulated".`
      );
    }
    if (typeof z.name !== 'string' || !z.name.trim() || typeof z.nameAr !== 'string' || !z.nameAr.trim()) {
      throw new ZoneDataError(
        `Invalid zone dataset (${sourceLabel}): zone "${z.id}" is missing English or Arabic name.`
      );
    }
    if (
      typeof z.lat !== 'number' ||
      !Number.isFinite(z.lat) ||
      z.lat < -90 ||
      z.lat > 90 ||
      typeof z.lng !== 'number' ||
      !Number.isFinite(z.lng) ||
      z.lng < -180 ||
      z.lng > 180
    ) {
      throw new ZoneDataError(
        `Invalid zone dataset (${sourceLabel}): zone "${z.id}" has invalid coordinates.`
      );
    }
    if (
      typeof z.developmentProximityScore !== 'number' ||
      !Number.isFinite(z.developmentProximityScore) ||
      z.developmentProximityScore < 0 ||
      z.developmentProximityScore > 100
    ) {
      throw new ZoneDataError(
        `Invalid zone dataset (${sourceLabel}): zone "${z.id}" has invalid developmentProximityScore.`
      );
    }
    if (!Array.isArray(z.monthlySeries) || z.monthlySeries.length < 12) {
      throw new ZoneDataError(
        `Invalid zone dataset (${sourceLabel}): zone "${z.id}" must contain at least 12 monthlySeries points.`
      );
    }

    for (let j = 0; j < z.monthlySeries.length; j += 1) {
      const pt = z.monthlySeries[j] as Record<string, unknown>;
      if (
        !pt ||
        typeof pt !== 'object' ||
        typeof pt.date !== 'string' ||
        !/^\d{4}-\d{2}$/.test(pt.date) ||
        typeof pt.ndvi !== 'number' ||
        !Number.isFinite(pt.ndvi) ||
        typeof pt.ndmi !== 'number' ||
        !Number.isFinite(pt.ndmi) ||
        typeof pt.redEdge !== 'number' ||
        !Number.isFinite(pt.redEdge)
      ) {
        throw new ZoneDataError(
          `Invalid zone dataset (${sourceLabel}): zone "${z.id}" has invalid monthlySeries point at index ${j}.`
        );
      }
    }

    seenIds.add(z.id);
    validated.push(z as unknown as MangroveZone);
  }

  return validated;
}

export function loadZonesFile(filePath: string): MangroveZone[] {
  if (!fs.existsSync(filePath)) {
    throw new ZoneDataError(
      `Missing required demonstration zone dataset at "${filePath}". Ensure src/data/zones.json is present and not excluded by .gitignore.`
    );
  }
  let rawText = '';
  try {
    rawText = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    throw new ZoneDataError(
      `Unable to read demonstration zone dataset at "${filePath}": ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new ZoneDataError(
      `Malformed JSON in demonstration zone dataset at "${filePath}": ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
  return validateZonesData(parsed, path.basename(filePath));
}

function writeJsonArrayFile<T>(filePath: string, items: T[]): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(items, null, 2), { encoding: 'utf8', mode: 0o600 });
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

  const assessmentSource: AssessmentSource =
    report.assessmentSource === 'gemini' || report.assessmentSource === 'fallback'
      ? report.assessmentSource
      : report.usedFallback
      ? 'fallback'
      : 'gemini';

  return {
    ...report,
    verificationStatus: resolveVerificationStatus(report),
    verifiedBy: typeof report.verifiedBy === 'string' ? report.verifiedBy : null,
    verifiedAt: typeof report.verifiedAt === 'string' ? report.verifiedAt : null,
    status: resolveReportStatus({ status: report.status, responders }),
    responders,
    clearedBy: typeof report.clearedBy === 'string' ? report.clearedBy : null,
    clearedAt: typeof report.clearedAt === 'string' ? report.clearedAt : null,
    clearNote: typeof report.clearNote === 'string' ? report.clearNote : null,
    assessmentSource,
    usedFallback: assessmentSource === 'fallback',
  };
}

export function toPublicReport(report: MangroveReport): MangroveReport {
  const normalized = normalizeReportRecord(report);
  const matchedZone = normalized.zoneId
    ? AL_DHAFRA_ZONE_LOCATIONS.find((z) => z.id === normalized.zoneId)
    : undefined;

  const hasCoordinates =
    typeof normalized.location.lat === 'number' &&
    typeof normalized.location.lng === 'number';
  const rawLabel = normalized.location.label.trim();
  const labelLooksLikeCoords = RAW_COORDS_LABEL_RE.test(rawLabel);

  const publicLocation: ReportLocation = {
    label: labelLooksLikeCoords
      ? matchedZone?.name ?? 'Al Dhafra (approximate area withheld)'
      : rawLabel || matchedZone?.name || 'Al Dhafra',
  };

  // Strip any appended visitor note from fallback summary if present in legacy records
  let safeSummary = normalized.assessment.summary;
  if (normalized.note) {
    safeSummary = safeSummary
      .replace(/\s*(?:Reporter note|ملاحظة المُبلّغ):\s*[\s\S]*$/u, '')
      .trim();
  }

  return {
    id: normalized.id,
    issueType: normalized.issueType,
    photoDataUrl: '',
    photoRedacted: true,
    note: '',
    noteRedacted: Boolean(normalized.note),
    location: publicLocation,
    coordinatesRedacted: hasCoordinates || labelLooksLikeCoords,
    zoneId: normalized.zoneId ?? null,
    verificationStatus: normalized.verificationStatus ?? 'unverified',
    verifiedBy: null,
    verifiedAt: null,
    status: normalized.status ?? 'open',
    responders: [],
    responderCount: normalized.responders?.length ?? 0,
    clearedBy: null,
    clearedAt: normalized.clearedAt ?? null,
    clearNote: null,
    isSample: Boolean(normalized.isSample),
    createdAt: normalized.createdAt,
    assessment: {
      ...normalized.assessment,
      summary: safeSummary || normalized.assessment.summary,
    },
    assessmentSource: normalized.assessmentSource,
    usedFallback: normalized.usedFallback,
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
  const tempPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(pruned, null, 2), { encoding: 'utf8', mode: 0o600 });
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
    tokenVersion: existingAdmin?.tokenVersion ?? 0,
    createdAt: existingAdmin?.createdAt ?? new Date().toISOString(),
  };

  return {
    loginEnabled: true,
    tokenSecret,
    users: [adminUser, ...nonAdminUsers],
  };
}

export interface ValidateReportOptions {
  nowIso?: string;
  maxPayloadBytes?: number;
  assessmentSigningSecret?: string;
  nowMs?: number;
}

export type ReportPayloadValidationResult =
  | { ok: true; report: MangroveReport }
  | { ok: false; statusCode: 400 | 413; error: string };

export function validateAndBuildNewReport(
  rawBody: unknown,
  nowIsoOrOptions: string | ValidateReportOptions = new Date().toISOString(),
  maxPayloadBytesArg: number = MAX_REPORT_PAYLOAD_BYTES
): ReportPayloadValidationResult {
  const opts: ValidateReportOptions =
    typeof nowIsoOrOptions === 'string'
      ? { nowIso: nowIsoOrOptions, maxPayloadBytes: maxPayloadBytesArg }
      : nowIsoOrOptions;

  const nowIso = opts.nowIso ?? new Date().toISOString();
  const maxPayloadBytes = opts.maxPayloadBytes ?? MAX_REPORT_PAYLOAD_BYTES;
  const nowMs = opts.nowMs ?? Date.now();

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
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

  const validatedImage = validateImageDataUrl(body.photoDataUrl, maxPayloadBytes);
  if (!validatedImage.ok) {
    return {
      ok: false,
      statusCode: validatedImage.statusCode,
      error: validatedImage.error,
    };
  }

  if (body.note !== undefined && typeof body.note !== 'string') {
    return { ok: false, statusCode: 400, error: 'Note must be text.' };
  }
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 600) : '';

  const language: Language =
    body.language === 'ar' ? 'ar' : body.language === 'en' || body.language === undefined ? 'en' : 'en';
  if (body.language !== undefined && body.language !== 'en' && body.language !== 'ar') {
    return { ok: false, statusCode: 400, error: 'Invalid language code.' };
  }

  const rawLoc = body.location;
  if (!rawLoc || typeof rawLoc !== 'object' || Array.isArray(rawLoc)) {
    return { ok: false, statusCode: 400, error: 'Location is required.' };
  }
  const locObj = rawLoc as Record<string, unknown>;
  if (locObj.label !== undefined && typeof locObj.label !== 'string') {
    return { ok: false, statusCode: 400, error: 'Location label must be text.' };
  }
  const label = typeof locObj.label === 'string' ? locObj.label.trim().slice(0, 200) : '';

  const latProvided = locObj.lat !== undefined && locObj.lat !== null;
  const lngProvided = locObj.lng !== undefined && locObj.lng !== null;
  if (latProvided !== lngProvided) {
    return { ok: false, statusCode: 400, error: 'Both latitude and longitude must be provided together.' };
  }

  let lat: number | undefined;
  let lng: number | undefined;
  if (latProvided && lngProvided) {
    if (
      typeof locObj.lat !== 'number' ||
      !Number.isFinite(locObj.lat) ||
      locObj.lat < -90 ||
      locObj.lat > 90
    ) {
      return { ok: false, statusCode: 400, error: 'Invalid latitude.' };
    }
    if (
      typeof locObj.lng !== 'number' ||
      !Number.isFinite(locObj.lng) ||
      locObj.lng < -180 ||
      locObj.lng > 180
    ) {
      return { ok: false, statusCode: 400, error: 'Invalid longitude.' };
    }
    lat = Number(locObj.lat.toFixed(6));
    lng = Number(locObj.lng.toFixed(6));
  }

  if (!label && (lat === undefined || lng === undefined)) {
    return { ok: false, statusCode: 400, error: 'Location label or coordinates required.' };
  }

  const location: ReportLocation = {
    label: label || `${lat!.toFixed(5)}, ${lng!.toFixed(5)}`,
    ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
  };

  // Never trust client-supplied assessment, severity, or usedFallback fields.
  // Only accept an AI assessment cryptographically signed by this server for this exact issueType and photo bytes.
  let assessment: AiAssessment;
  let assessmentSource: AssessmentSource;

  const verifiedAi = opts.assessmentSigningSecret
    ? verifyAssessmentToken(
        body.assessmentToken,
        opts.assessmentSigningSecret,
        {
          issueType: issueType as IssueType,
          photoHash: validatedImage.sha256,
        },
        nowMs
      )
    : null;

  if (verifiedAi) {
    assessment = verifiedAi;
    assessmentSource = 'gemini';
  } else {
    // Pass empty note so visitor free text stays exclusively in report.note (never echoed into public assessment summary).
    assessment = buildFallbackAssessment(issueType as IssueType, '', language);
    assessmentSource = 'fallback';
  }

  const nearest = findNearestZone(location);

  const report: MangroveReport = {
    id: crypto.randomUUID(),
    issueType: issueType as IssueType,
    photoDataUrl: validatedImage.dataUrl,
    note,
    location,
    zoneId: nearest.zone?.id ?? null,
    verificationStatus: 'unverified',
    verifiedBy: null,
    verifiedAt: null,
    status: 'open',
    responders: [],
    clearedBy: null,
    clearedAt: null,
    clearNote: null,
    isSample: false,
    createdAt: nowIso,
    assessment,
    assessmentSource,
    usedFallback: assessmentSource === 'fallback',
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
  status: unknown,
  staffUser?: Pick<PublicUser, 'displayName'>,
  nowIso: string = new Date().toISOString()
): { ok: true; report: MangroveReport } | { ok: false; error: string } {
  if (typeof status !== 'string' || !ALLOWED_VERIFICATIONS.has(status as VerificationStatus)) {
    return { ok: false, error: 'Invalid verification status.' };
  }
  const normalized = normalizeReportRecord(report);
  const nextStatus = status as VerificationStatus;
  return {
    ok: true,
    report: {
      ...normalized,
      verificationStatus: nextStatus,
      verifiedBy:
        nextStatus === 'unverified'
          ? null
          : staffUser?.displayName ?? normalized.verifiedBy ?? null,
      verifiedAt: nextStatus === 'unverified' ? null : nowIso,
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

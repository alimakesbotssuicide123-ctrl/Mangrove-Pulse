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
import {
  MAX_IMAGE_DATA_URL_BYTES,
  MAX_LOCATION_LABEL_LENGTH,
  MAX_RAW_IMAGE_BYTES,
  MAX_REPORT_REQUEST_BODY_BYTES,
} from '../lib/uploadLimits.ts';
import {
  hashNoteText,
  hashPassword,
  normalizeNoteText,
  verifyAssessmentToken,
} from './auth.ts';
import {
  decodeAndNormalizeImageDataUrl,
  validateImageDataUrl,
} from './imageValidation.ts';
import { PRIVACY_NOTICE_VERSION } from './privacyConfig.ts';

export const MAX_REPORT_PAYLOAD_BYTES = MAX_REPORT_REQUEST_BODY_BYTES;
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

// Normalize Arabic-Indic (٠-٩), Eastern Arabic-Indic (۰-۹), fullwidth digits,
// Arabic punctuation, directional quotes/dashes, and invisible bidi/zero-width marks
// so privacy filters cannot be bypassed with non-ASCII numeric or formatting characters.
export function normalizeForPrivacyCheck(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFKC')
    // Strip zero-width & bidi control characters
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    // Arabic-Indic digits ٠-٩ -> 0-9
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    // Eastern Arabic-Indic (Persian/Urdu) digits ۰-۹ -> 0-9
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    // Arabic punctuation & numeric separators
    .replace(/\u060C/g, ',') // Arabic comma ،
    .replace(/\u061B/g, ';') // Arabic semicolon ؛
    .replace(/\u066B/g, '.') // Arabic decimal separator ٫
    .replace(/\u066C/g, ',') // Arabic thousands separator ٬
    // Prime / typographic quote variants for DMS coordinates
    .replace(/[\u2032\u02B9\u2018\u2019]/g, "'")
    .replace(/[\u2033\u02BA\u201C\u201D]/g, '"')
    // Dash variants
    .replace(/[\u2010-\u2015\u2212]/g, '-');
}

const EMBEDDED_COORDS_RE =
  /-?\d{1,3}(?:\.\d+)?\s*[,;\s]\s*-?\d{1,3}(?:\.\d+)?/;
const DMS_COORDS_RE =
  /\d{1,3}\s*°\s*\d{1,2}\s*['"]|\b[NSEW]\s*\d{1,3}\s*°|\d{1,3}\s*°[^\n]{0,20}(?:\b[NSEW]\b|شمال|جنوب|شرق|غرب)/i;
const PLUS_CODE_RE = /\b[2-9CFGHJMPQRVWX]{4,8}\+[2-9CFGHJMPQRVWX]{2,3}\b/i;
const URL_RE = /(?:https?:\/\/|www\.|maps\.app\.goo\.gl|goo\.gl\/maps)/i;
const EMAIL_RE = /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/i;
const PHONE_DIGIT_RUN_RE = /(?:\+?\d[\d\s\-().]{6,}\d)/;

// UAE vehicle plate / registration patterns (English & Arabic), designed to avoid matching years like "Abu Dhabi 2026".
const UAE_PLATE_KEYWORD_RE =
  /(?:^|[^\p{L}\p{N}])(?:plate(?:\s*(?:no|num|number))?|reg(?:istration)?(?:\s*(?:no|num|number))?|رقم\s*اللوحة|رقم\s*لوحة|لوحة(?:\s*المركبة|\s*السيارة)?)\s*[:#\-]?\s*(?:[A-Z]{1,3}|[0-9]{1,2}|[أ-ي])?\s*[-/]?\s*\d{1,6}(?=$|[^\p{L}\p{N}])/iu;
const UAE_PLATE_CODE_RE =
  /(?:^|[^\p{L}\p{N}])(?:AD|AUH|DXB|SHJ|AJM|RAK|UAQ|FUJ|UAE)\s*(?:[A-Z]{1,2}|\d{1,2})?\s*[-/\s]\s*\d{2,6}(?=$|[^\p{L}\p{N}])/iu;
const UAE_PLATE_EMIRATE_CATEGORY_RE =
  /(?:^|[^\p{L}\p{N}])(?:Abu\s+Dhabi|Dubai|Sharjah|Ajman|Fujairah|Umm\s+Al\s+Quwain|Ras\s+Al\s+Khaimah|أبوظبي|ابوظبي|دبي|الشارقة|الشارقه|عجمان|الفجيرة|رأس\s*الخيمة|أم\s*القيوين)\s+(?:[A-Z]{1,2}|[أ-ي]|\d{1,2})\s*[-/\s]\s*\d{2,6}(?=$|[^\p{L}\p{N}])/iu;
const UAE_PLATE_LETTER_DIGITS_RE =
  /(?:^|[^\p{L}\p{N}])(?:[A-Z]{1,2}\s*[-/]\s*\d{4,5}|[A-Z]\s+\d{4,5})(?=$|[^\p{L}\p{N}])/u;

function containsVehiclePlate(normalizedText: string): boolean {
  return (
    UAE_PLATE_KEYWORD_RE.test(normalizedText) ||
    UAE_PLATE_CODE_RE.test(normalizedText) ||
    UAE_PLATE_EMIRATE_CATEGORY_RE.test(normalizedText) ||
    UAE_PLATE_LETTER_DIGITS_RE.test(normalizedText)
  );
}

const LOCATION_ADDRESS_RE =
  /\b(?:st|street|road|rd|ave|avenue|blvd|boulevard|lane|ln|way|drive|dr|villa|house|apt|apartment|flat|building|bldg|floor|block|plot|sector|p\.?\s*o\.?\s*box|unit|gate|suite|corridor|alley|highway|hwy)\b|(?:شارع|طريق|فيلا|فلة|منزل|بيت|شقة|شقه|مبنى|مبني|بناية|بنايه|طابق|قطعة|قطعه|مربع|حوض|ص\.?\s*ب|بوابة|بوابه|جادة|جاده|سكة|سكه|حي\s+\d+|منطقة\s+\d+)/i;
const SUMMARY_ADDRESS_RE =
  /\b(?:street|road|avenue|boulevard|villa|apartment|flat|building|p\.?\s*o\.?\s*box)\b|\b\d{1,5}\s+[a-z][a-z\s]{1,25}\s+(?:st|rd|ave|blvd|ln|dr|way)\b|(?:شارع|فيلا|فلة|شقة|شقه|مبنى|مبني|بناية|بنايه|ص\.?\s*ب)/i;
const CONTAINS_DIGITS_RE = /\d/;

const SAFE_COMMON_TOKENS = new Set<string>([
  'mangrove',
  'mangroves',
  'trees',
  'water',
  'plastic',
  'litter',
  'debris',
  'waste',
  'beach',
  'shore',
  'shoreline',
  'coast',
  'coastal',
  'lagoon',
  'inlet',
  'island',
  'roots',
  'aerial',
  'sheen',
  'damaged',
  'vehicle',
  'tracks',
  'healthy',
  'regrowth',
  'there',
  'found',
  'spotted',
  'looks',
  'needs',
  'please',
  'check',
  'large',
  'small',
  'heavy',
  'light',
  'green',
  'brown',
  'black',
  'white',
  'under',
  'along',
  'across',
  'around',
  'through',
  'where',
  'which',
  'about',
  'could',
  'would',
  'should',
  'their',
  'these',
  'those',
  'still',
  'clean',
  'clear',
  'area',
  'zone',
  'site',
  'mirfa',
  'dhafra',
  'القرم',
  'أشجار',
  'الأشجار',
  'شاطئ',
  'الشاطئ',
  'نفايات',
  'النفايات',
  'بلاستيك',
  'بلاستيكية',
  'أكياس',
  'الأكياس',
  'مياه',
  'المياه',
  'منطقة',
  'المنطقة',
  'ساحل',
  'الساحل',
  'ساحلية',
  'الساحلية',
  'الجذور',
  'الهوائية',
  'الأوراق',
  'تنظيف',
  'إزالة',
  'مراقبة',
  'سليمة',
  'طبيعي',
  'تلوث',
  'نفطي',
  'المرفأ',
  'الظفرة',
  'الخور',
  'الجزيرة',
  'أثناء',
  'خلال',
  'وجود',
  'يوجد',
  'توجد',
  'تظهر',
  'يظهر',
  'بالقرب',
  'أيضا',
  'أيضاً',
]);

export function sanitizePublicLocationLabel(
  rawLabel: string,
  matchedZone?: { name: string }
): { label: string; redacted: boolean } {
  const trimmed = rawLabel.trim();
  const normalized = normalizeForPrivacyCheck(trimmed);

  // Always prefer the canonical monitored zone name publicly when linked to a zone.
  if (matchedZone?.name) {
    const labelMatchesZone =
      normalized.toLowerCase() === matchedZone.name.toLowerCase();
    return {
      label: matchedZone.name,
      redacted: !labelMatchesZone,
    };
  }

  if (!normalized) {
    return {
      label: 'Al Dhafra (approximate area withheld)',
      redacted: true,
    };
  }

  const isSensitive =
    EMBEDDED_COORDS_RE.test(normalized) ||
    DMS_COORDS_RE.test(normalized) ||
    PLUS_CODE_RE.test(normalized) ||
    URL_RE.test(normalized) ||
    EMAIL_RE.test(normalized) ||
    PHONE_DIGIT_RUN_RE.test(normalized) ||
    containsVehiclePlate(normalized) ||
    LOCATION_ADDRESS_RE.test(normalized) ||
    CONTAINS_DIGITS_RE.test(normalized);

  if (isSensitive) {
    return {
      label: 'Al Dhafra (approximate area withheld)',
      redacted: true,
    };
  }

  return {
    label: trimmed.slice(0, 80),
    redacted: false,
  };
}

export function assessmentContainsSensitiveLeak(
  assessment: AiAssessment,
  note: string
): boolean {
  const combinedRaw = `${assessment.issue}\n${assessment.summary}\n${assessment.suggestedAction}`;
  const combined = normalizeForPrivacyCheck(combinedRaw);
  const combinedLower = combined.toLowerCase();

  // Block any general PII regardless of note contents.
  if (
    EMAIL_RE.test(combined) ||
    PHONE_DIGIT_RUN_RE.test(combined) ||
    URL_RE.test(combined) ||
    DMS_COORDS_RE.test(combined) ||
    PLUS_CODE_RE.test(combined) ||
    EMBEDDED_COORDS_RE.test(combined) ||
    SUMMARY_ADDRESS_RE.test(combined) ||
    containsVehiclePlate(combined)
  ) {
    return true;
  }

  const normalizedNote = normalizeForPrivacyCheck(normalizeNoteText(note));
  if (!normalizedNote) {
    return false;
  }

  const noteLower = normalizedNote.toLowerCase();
  if (noteLower.length >= 4 && combinedLower.includes(noteLower)) {
    return true;
  }

  // Catch partial repeats of distinctive numeric identifiers across ASCII/Arabic digits.
  const noteDigits = normalizedNote.replace(/\D/g, '');
  const combinedDigits = combined.replace(/\D/g, '');
  if (noteDigits.length >= 5 && combinedDigits.includes(noteDigits)) {
    return true;
  }

  const tokens = noteLower
    .split(/[^\p{L}\p{N}]+/u)
    .filter((tok) => tok.length >= 5 && !SAFE_COMMON_TOKENS.has(tok));

  for (const tok of tokens) {
    if (combinedLower.includes(tok)) {
      return true;
    }
  }

  return false;
}

export function sanitizePublicAssessment(
  assessment: AiAssessment,
  note: string,
  issueType: IssueType,
  language: Language = 'en'
): { assessment: AiAssessment; redacted: boolean } {
  const cleanedSummary = note
    ? assessment.summary
        .replace(/\s*(?:Reporter note|ملاحظة المُبلّغ):\s*[\s\S]*$/u, '')
        .trim()
    : assessment.summary;

  const candidate: AiAssessment = {
    ...assessment,
    summary: cleanedSummary || assessment.summary,
  };

  if (assessmentContainsSensitiveLeak(candidate, note)) {
    return {
      assessment: buildFallbackAssessment(issueType, '', language),
      redacted: true,
    };
  }

  return {
    assessment: candidate,
    redacted: false,
  };
}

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

  const sanitizedLoc = sanitizePublicLocationLabel(
    normalized.location.label,
    matchedZone
  );

  const publicLocation: ReportLocation = {
    label: sanitizedLoc.label,
  };

  const sanitizedAssessment = sanitizePublicAssessment(
    normalized.assessment,
    normalized.note,
    normalized.issueType,
    'en'
  );
  const effectiveSource: AssessmentSource = sanitizedAssessment.redacted
    ? 'fallback'
    : normalized.assessmentSource ?? (normalized.usedFallback ? 'fallback' : 'gemini');

  return {
    id: normalized.id,
    issueType: normalized.issueType,
    photoDataUrl: '',
    photoRedacted: true,
    note: '',
    noteRedacted: Boolean(normalized.note),
    location: publicLocation,
    coordinatesRedacted: hasCoordinates || sanitizedLoc.redacted,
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
    assessment: sanitizedAssessment.assessment,
    assessmentSource: effectiveSource,
    usedFallback: effectiveSource === 'fallback',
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

function parseReportOptions(
  nowIsoOrOptions: string | ValidateReportOptions,
  maxPayloadBytesArg: number
): { opts: ValidateReportOptions; maxPayloadBytes: number } {
  const opts: ValidateReportOptions =
    typeof nowIsoOrOptions === 'string'
      ? { nowIso: nowIsoOrOptions, maxPayloadBytes: maxPayloadBytesArg }
      : nowIsoOrOptions;
  return {
    opts,
    maxPayloadBytes: opts.maxPayloadBytes ?? MAX_REPORT_PAYLOAD_BYTES,
  };
}

function precheckReportBody(
  rawBody: unknown,
  maxPayloadBytes: number
):
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; statusCode: 400 | 413; error: string } {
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
    return {
      ok: false,
      statusCode: 413,
      error: 'Report request payload exceeds maximum size limit.',
    };
  }

  const body = rawBody as Record<string, unknown>;
  if (
    typeof body.issueType !== 'string' ||
    !ALLOWED_ISSUE_TYPES.has(body.issueType as IssueType)
  ) {
    return { ok: false, statusCode: 400, error: 'Invalid issue type.' };
  }
  if (body.privacyConsent !== true) {
    return {
      ok: false,
      statusCode: 400,
      error:
        'Privacy notice acknowledgement is required before submitting a report.',
    };
  }
  return { ok: true, body };
}

export function validateAndBuildNewReport(
  rawBody: unknown,
  nowIsoOrOptions: string | ValidateReportOptions = new Date().toISOString(),
  maxPayloadBytesArg: number = MAX_REPORT_PAYLOAD_BYTES
): ReportPayloadValidationResult {
  const { opts, maxPayloadBytes } = parseReportOptions(
    nowIsoOrOptions,
    maxPayloadBytesArg
  );
  const precheck = precheckReportBody(rawBody, maxPayloadBytes);
  if (!precheck.ok) {
    return precheck;
  }

  const validatedImage = validateImageDataUrl(
    precheck.body.photoDataUrl,
    MAX_RAW_IMAGE_BYTES,
    MAX_IMAGE_DATA_URL_BYTES
  );
  if (!validatedImage.ok) {
    return {
      ok: false,
      statusCode: validatedImage.statusCode,
      error: validatedImage.error,
    };
  }

  return buildValidatedReportFromImage(precheck.body, validatedImage, opts);
}

export async function validateAndBuildNewReportAsync(
  rawBody: unknown,
  nowIsoOrOptions: string | ValidateReportOptions = new Date().toISOString(),
  maxPayloadBytesArg: number = MAX_REPORT_PAYLOAD_BYTES
): Promise<ReportPayloadValidationResult> {
  const { opts, maxPayloadBytes } = parseReportOptions(
    nowIsoOrOptions,
    maxPayloadBytesArg
  );
  const precheck = precheckReportBody(rawBody, maxPayloadBytes);
  if (!precheck.ok) {
    return precheck;
  }

  const normalizedImage = await decodeAndNormalizeImageDataUrl(
    precheck.body.photoDataUrl,
    MAX_RAW_IMAGE_BYTES,
    MAX_IMAGE_DATA_URL_BYTES
  );
  if (!normalizedImage.ok) {
    return {
      ok: false,
      statusCode: normalizedImage.statusCode,
      error: normalizedImage.error,
    };
  }

  return buildValidatedReportFromImage(precheck.body, normalizedImage, opts);
}

function buildValidatedReportFromImage(
  body: Record<string, unknown>,
  validatedImage: { dataUrl: string; sha256: string },
  opts: ValidateReportOptions
): ReportPayloadValidationResult {
  const nowIso = opts.nowIso ?? new Date().toISOString();
  const nowMs = opts.nowMs ?? Date.now();
  const issueType = body.issueType;
  if (typeof issueType !== 'string' || !ALLOWED_ISSUE_TYPES.has(issueType as IssueType)) {
    return { ok: false, statusCode: 400, error: 'Invalid issue type.' };
  }

  if (body.note !== undefined && typeof body.note !== 'string') {
    return { ok: false, statusCode: 400, error: 'Note must be text.' };
  }
  const note = normalizeNoteText(body.note);
  const noteHash = hashNoteText(note);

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
  const label =
    typeof locObj.label === 'string'
      ? locObj.label.trim().slice(0, MAX_LOCATION_LABEL_LENGTH)
      : '';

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
  // Only accept an AI assessment cryptographically signed by this server for this exact issueType, photo hash, and note hash.
  let assessment: AiAssessment;
  let assessmentSource: AssessmentSource;

  const verifiedAi = opts.assessmentSigningSecret
    ? verifyAssessmentToken(
        body.assessmentToken,
        opts.assessmentSigningSecret,
        {
          issueType: issueType as IssueType,
          photoHash: validatedImage.sha256,
          noteHash,
        },
        nowMs
      )
    : null;

  if (verifiedAi && !assessmentContainsSensitiveLeak(verifiedAi, note)) {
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
    privacyConsentAt: nowIso,
    privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
  };

  return { ok: true, report };
}

export interface ReportPrivacyPatch {
  note?: string;
  locationLabel?: string;
  clearCoordinates?: boolean;
}

export function updateReportPrivacyFields(
  report: MangroveReport,
  patch: ReportPrivacyPatch
): { ok: true; report: MangroveReport } | { ok: false; error: string } {
  const normalized = normalizeReportRecord(report);
  const nextLocation: ReportLocation = { ...normalized.location };

  if (patch.clearCoordinates === true) {
    delete nextLocation.lat;
    delete nextLocation.lng;
    if (
      !patch.locationLabel &&
      (EMBEDDED_COORDS_RE.test(normalizeForPrivacyCheck(nextLocation.label)) ||
        DMS_COORDS_RE.test(normalizeForPrivacyCheck(nextLocation.label)))
    ) {
      nextLocation.label = 'Al Dhafra (location redacted by admin)';
    }
  }

  if (patch.locationLabel !== undefined) {
    if (typeof patch.locationLabel !== 'string') {
      return { ok: false, error: 'Location label must be text.' };
    }
    const trimmedLabel = patch.locationLabel.trim().slice(0, MAX_LOCATION_LABEL_LENGTH);
    if (!trimmedLabel && nextLocation.lat === undefined && nextLocation.lng === undefined) {
      return {
        ok: false,
        error: 'Location label cannot be empty when coordinates are cleared.',
      };
    }
    if (trimmedLabel) {
      nextLocation.label = trimmedLabel;
    }
  }

  let nextNote = normalized.note;
  if (patch.note !== undefined) {
    if (typeof patch.note !== 'string') {
      return { ok: false, error: 'Note must be text.' };
    }
    nextNote = normalizeNoteText(patch.note);
  }

  const nearest = findNearestZone(nextLocation);

  return {
    ok: true,
    report: {
      ...normalized,
      note: nextNote,
      location: nextLocation,
      zoneId: nearest.zone?.id ?? null,
    },
  };
}

export function deleteReportById(
  reports: MangroveReport[],
  reportId: string
): { found: boolean; next: MangroveReport[] } {
  const index = reports.findIndex((r) => r.id === reportId);
  if (index === -1) {
    return { found: false, next: reports };
  }
  return {
    found: true,
    next: [...reports.slice(0, index), ...reports.slice(index + 1)],
  };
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

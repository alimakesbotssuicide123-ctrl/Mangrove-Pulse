import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { createApp } from '../../server.ts';
import {
  EXPRESS_JSON_LIMIT_BYTES,
  MAX_IMAGE_DATA_URL_BYTES,
  MAX_RAW_IMAGE_BYTES,
} from '../lib/uploadLimits.ts';
import { hashNoteText, signAssessmentToken, signAuthToken, TOKEN_TTL_MS } from './auth.ts';
import { validateBase64Image, validateImageDataUrl } from './imageValidation.ts';
import { JsonFileStore } from './storage.ts';
import {
  assessmentContainsSensitiveLeak,
  clearReportRecord,
  ensureAdminFromEnv,
  loadReportsFile,
  loadZonesFile,
  normalizeForPrivacyCheck,
  reopenReportRecord,
  sanitizePublicLocationLabel,
  sanitizeUser,
  saveReportsFile,
  toggleReportResponder,
  toPublicReport,
  validateAndBuildNewReport,
  ZoneDataError,
} from './store.ts';

// Real decodable minimal image fixtures generated via sharp
const VALID_JPEG_BYTES = await sharp({
  create: { width: 16, height: 16, channels: 3, background: { r: 15, g: 118, b: 110 } },
})
  .jpeg({ quality: 85 })
  .toBuffer();
const VALID_JPEG_BASE64 = VALID_JPEG_BYTES.toString('base64');
const VALID_JPEG_DATA_URL = `data:image/jpeg;base64,${VALID_JPEG_BASE64}`;
const VALID_JPEG_SHA256 = crypto.createHash('sha256').update(VALID_JPEG_BYTES).digest('hex');

const VALID_PNG_BYTES = await sharp({
  create: { width: 16, height: 16, channels: 4, background: { r: 15, g: 118, b: 110, alpha: 1 } },
})
  .png()
  .toBuffer();
const VALID_PNG_BASE64 = VALID_PNG_BYTES.toString('base64');
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BASE64}`;

const VALID_WEBP_BYTES = await sharp({
  create: { width: 16, height: 16, channels: 3, background: { r: 15, g: 118, b: 110 } },
})
  .webp({ quality: 85 })
  .toBuffer();

async function createNearMaxValidJpeg(): Promise<Buffer> {
  // Deterministic high-entropy pixels compress to a large, genuinely decodable JPEG.
  const width = 1280;
  const height = 960;
  const raw = Buffer.allocUnsafe(width * height * 3);
  let seed = 0x12345678;
  for (let i = 0; i < raw.length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    raw[i] = (seed >>> 24) & 0xff;
  }
  // Pick the largest decodable JPEG strictly under MAX_RAW_IMAGE_BYTES (lands ~1.4-1.5 MiB).
  for (let quality = 96; quality >= 70; quality -= 2) {
    const candidate = await sharp(raw, { raw: { width, height, channels: 3 } })
      .jpeg({ quality })
      .toBuffer();
    if (candidate.length <= MAX_RAW_IMAGE_BYTES) {
      return candidate;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 65 })
    .toBuffer();
}

test('image validation accepts real JPEG/PNG/WebP magic bytes and rejects SVG, spoofing, and >1.5MB payloads', () => {
  assert.equal(validateBase64Image(VALID_JPEG_BASE64, 'image/jpeg').ok, true);
  assert.equal(validateBase64Image(VALID_PNG_BASE64, 'image/png').ok, true);
  assert.equal(validateBase64Image(VALID_WEBP_BYTES.toString('base64'), 'image/webp').ok, true);
  assert.equal(validateImageDataUrl(VALID_JPEG_DATA_URL).ok, true);

  // SVG rejected
  const svgRes = validateBase64Image(Buffer.from('<svg></svg>').toString('base64'), 'image/svg+xml');
  assert.equal(svgRes.ok, false);
  if (!svgRes.ok) assert.equal(svgRes.statusCode, 400);

  // Corrupted / mismatched magic bytes rejected
  const spoofedRes = validateBase64Image(
    Buffer.from('not-actually-a-jpeg-file').toString('base64'),
    'image/jpeg'
  );
  assert.equal(spoofedRes.ok, false);
  if (!spoofedRes.ok) assert.equal(spoofedRes.statusCode, 400);

  // Truncated short header rejected
  const shortRes = validateBase64Image(Buffer.from([0xff, 0xd8, 0xff]).toString('base64'), 'image/jpeg');
  assert.equal(shortRes.ok, false);

  // Oversized >1.5MB rejected with 413
  const bigRes = validateBase64Image('A'.repeat(2_200_000), 'image/jpeg');
  assert.equal(bigRes.ok, false);
  if (!bigRes.ok) assert.equal(bigRes.statusCode, 413);
});

test('loadZonesFile loads 6 simulated zones and throws ZoneDataError on missing or malformed zone data', () => {
  const realZones = loadZonesFile(path.resolve(process.cwd(), 'src/data/zones.json'));
  assert.equal(realZones.length, 6);
  assert.ok(realZones.every((z) => z.provenance === 'simulated'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-zones-'));
  try {
    // Missing file
    assert.throws(
      () => loadZonesFile(path.join(tmpDir, 'missing.json')),
      (err) => err instanceof ZoneDataError
    );

    // Invalid JSON
    const badJson = path.join(tmpDir, 'bad.json');
    fs.writeFileSync(badJson, '{not json', 'utf8');
    assert.throws(() => loadZonesFile(badJson), (err) => err instanceof ZoneDataError);

    // Wrong count (empty array)
    const emptyArr = path.join(tmpDir, 'empty.json');
    fs.writeFileSync(emptyArr, '[]', 'utf8');
    assert.throws(() => loadZonesFile(emptyArr), (err) => err instanceof ZoneDataError);

    // Wrong provenance
    const badProv = path.join(tmpDir, 'bad-prov.json');
    const cloned = structuredClone(realZones);
    (cloned[0] as unknown as Record<string, unknown>).provenance = 'live';
    fs.writeFileSync(badProv, JSON.stringify(cloned), 'utf8');
    assert.throws(() => loadZonesFile(badProv), (err) => err instanceof ZoneDataError);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ensureAdminFromEnv disables login when env vars missing and provisions single admin when present', async () => {
  const disabled = await ensureAdminFromEnv([], {});
  assert.equal(disabled.loginEnabled, false);
  assert.ok(disabled.warning);
  assert.equal(disabled.users.length, 0);

  const enabled = await ensureAdminFromEnv([], {
    ADMIN_USERNAME: 'admin1',
    ADMIN_PASSWORD: 'strong-password',
    TOKEN_SECRET: 'super-secret-key',
  });
  assert.equal(enabled.loginEnabled, true);
  assert.equal(enabled.users.length, 1);
  assert.equal(enabled.users[0].role, 'admin');
  assert.equal(enabled.users[0].username, 'admin1');
  const sanitized = sanitizeUser(enabled.users[0]);
  assert.equal('passwordHash' in sanitized, false);
  assert.equal('salt' in sanitized, false);
});

test('validateAndBuildNewReport ignores forged client assessments, enforces signed assessment tokens, and rejects bad inputs', () => {
  const assessmentSecret = 'test-assess-secret';

  // Forged client assessment without signed token falls back to canonical server fallback
  const forged = validateAndBuildNewReport(
    {
      issueType: 'litter',
      photoDataUrl: VALID_JPEG_DATA_URL,
      note: 'Secret visitor phone 555-0199',
      location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
      privacyConsent: true,
      assessment: {
        issue: 'FORGED ISSUE',
        severity: 'high',
        summary: 'Fake AI summary injected by client.',
        suggestedAction: 'Fake action.',
      },
      usedFallback: false,
    },
    { assessmentSigningSecret: assessmentSecret }
  );
  assert.equal(forged.ok, true);
  if (forged.ok) {
    assert.equal(forged.report.status, 'open');
    assert.equal(forged.report.verificationStatus, 'unverified');
    assert.equal(forged.report.assessmentSource, 'fallback');
    assert.equal(forged.report.usedFallback, true);
    assert.notEqual(forged.report.assessment.issue, 'FORGED ISSUE');
    assert.equal(forged.report.assessment.severity, 'medium');
    assert.equal(forged.report.assessment.summary.includes('555-0199'), false);
    assert.equal(forged.report.zoneId, 'mirfa-lagoon');
  }

  // Valid signed assessment token bound to the photo, issueType, and noteHash IS accepted
  const geminiAssessment = {
    issue: 'Plastic Waste Near Roots',
    severity: 'high' as const,
    summary: 'Heavy accumulation of plastic bags tangled in aerial roots.',
    suggestedAction: 'Schedule careful manual cleanup at low tide.',
  };
  const validToken = signAssessmentToken(
    {
      issueType: 'litter',
      photoHash: VALID_JPEG_SHA256,
      noteHash: hashNoteText('Near boardwalk'),
      assessment: geminiAssessment,
    },
    assessmentSecret
  );

  const signedOk = validateAndBuildNewReport(
    {
      issueType: 'litter',
      photoDataUrl: VALID_JPEG_DATA_URL,
      note: 'Near boardwalk',
      location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
      privacyConsent: true,
      assessmentToken: validToken,
    },
    { assessmentSigningSecret: assessmentSecret }
  );
  assert.equal(signedOk.ok, true);
  if (signedOk.ok) {
    assert.equal(signedOk.report.assessmentSource, 'gemini');
    assert.equal(signedOk.report.usedFallback, false);
    assert.equal(signedOk.report.assessment.severity, 'high');
    assert.equal(signedOk.report.assessment.issue, 'Plastic Waste Near Roots');
  }

  // Changing the note invalidates the signed assessment token and falls back safely
  const modifiedNote = validateAndBuildNewReport(
    {
      issueType: 'litter',
      photoDataUrl: VALID_JPEG_DATA_URL,
      note: 'Near boardwalk - EDITED',
      location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
      privacyConsent: true,
      assessmentToken: validToken,
    },
    { assessmentSigningSecret: assessmentSecret }
  );
  assert.equal(modifiedNote.ok, true);
  if (modifiedNote.ok) {
    assert.equal(modifiedNote.report.assessmentSource, 'fallback');
    assert.equal(modifiedNote.report.usedFallback, true);
  }

  // Swapping photo invalidates the signed assessment token and falls back safely
  const tamperedPhoto = validateAndBuildNewReport(
    {
      issueType: 'litter',
      photoDataUrl: VALID_PNG_DATA_URL,
      note: 'Near boardwalk',
      location: { label: 'Mirfa Lagoon' },
      privacyConsent: true,
      assessmentToken: validToken,
    },
    { assessmentSigningSecret: assessmentSecret }
  );
  assert.equal(tamperedPhoto.ok, true);
  if (tamperedPhoto.ok) {
    assert.equal(tamperedPhoto.report.assessmentSource, 'fallback');
    assert.equal(tamperedPhoto.report.usedFallback, true);
  }

  // Half-coordinates (lat without lng) rejected with 400
  const halfCoords = validateAndBuildNewReport({
    issueType: 'litter',
    photoDataUrl: VALID_JPEG_DATA_URL,
    note: '',
    location: { label: 'Mirfa', lat: 24.104 },
    privacyConsent: true,
  });
  assert.equal(halfCoords.ok, false);
  if (!halfCoords.ok) assert.equal(halfCoords.statusCode, 400);

  // Oversized encoded data URL (> MAX_IMAGE_DATA_URL_BYTES) rejected with 413
  const tooLarge = validateAndBuildNewReport({
    issueType: 'litter',
    photoDataUrl: `data:image/jpeg;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_BYTES + 100)}`,
    note: '',
    location: { label: 'Mirfa Lagoon' },
    privacyConsent: true,
  });
  assert.equal(tooLarge.ok, false);
  if (!tooLarge.ok) assert.equal(tooLarge.statusCode, 413);
});

test('toPublicReport strips exact GPS, photos, visitor notes, and private staff fields while preserving zone summary', () => {
  const built = validateAndBuildNewReport({
    issueType: 'oil_sheen',
    photoDataUrl: VALID_JPEG_DATA_URL,
    note: 'Private phone number 050-123-4567',
    location: { label: '24.10400, 53.48600', lat: 24.104, lng: 53.486 },
    privacyConsent: true,
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;

  const staff = { id: 'staff-1', displayName: 'Ali Ranger' };
  const joined = toggleReportResponder(built.report, staff);
  assert.equal(joined.ok, true);
  if (!joined.ok) return;

  const cleared = clearReportRecord(joined.report, staff, 'Internal radio channel 4 notes.');
  assert.equal(cleared.ok, true);
  if (!cleared.ok) return;

  const pub = toPublicReport({
    ...cleared.report,
    verifiedBy: 'Ali Ranger',
    verifiedAt: '2026-12-15T12:00:00.000Z',
  });

  assert.equal(pub.photoDataUrl, '');
  assert.equal(pub.photoRedacted, true);
  assert.equal(pub.note, '');
  assert.equal(pub.noteRedacted, true);
  assert.equal(pub.location.lat, undefined);
  assert.equal(pub.location.lng, undefined);
  assert.equal(pub.coordinatesRedacted, true);
  assert.equal(pub.location.label.includes('24.104'), false);
  assert.deepEqual(pub.responders, []);
  assert.equal(pub.responderCount, 1);
  assert.equal(pub.clearedBy, null);
  assert.equal(pub.clearNote, null);
  assert.equal(pub.verifiedBy, null);
  assert.equal(pub.verifiedAt, null);
  assert.equal(pub.status, 'cleared');
  assert.equal(pub.zoneId, 'mirfa-lagoon');
});

test('respond, clear, and reopen transitions update report status cleanly', () => {
  const built = validateAndBuildNewReport({
    issueType: 'oil_sheen',
    photoDataUrl: VALID_JPEG_DATA_URL,
    note: 'Oil spotted',
    location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
    privacyConsent: true,
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;

  const staff = { id: 'staff-1', displayName: 'Ali Ranger' };
  const joined = toggleReportResponder(built.report, staff);
  assert.equal(joined.ok, true);
  if (!joined.ok) return;
  assert.equal(joined.report.status, 'responding');
  assert.equal(joined.report.responders?.length, 1);

  const left = toggleReportResponder(joined.report, staff);
  assert.equal(left.ok, true);
  if (!left.ok) return;
  assert.equal(left.report.status, 'open');
  assert.equal(left.report.responders?.length, 0);

  const emptyClear = clearReportRecord(left.report, staff, '   ');
  assert.equal(emptyClear.ok, false);

  const cleared = clearReportRecord(left.report, staff, 'Absorbent pads deployed.');
  assert.equal(cleared.ok, true);
  if (!cleared.ok) return;
  assert.equal(cleared.report.status, 'cleared');
  assert.equal(cleared.report.clearedBy, 'Ali Ranger');
  assert.equal(cleared.report.clearNote, 'Absorbent pads deployed.');

  const reopened = reopenReportRecord(cleared.report);
  assert.equal(reopened.status, 'open');
  assert.equal(reopened.clearedBy, null);
  assert.equal(reopened.clearNote, null);
});

test('end-to-end API routes enforce RBAC, privacy, integrity, revocation, rate limits, and demo mode', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-pulse-test-'));
  const env = {
    ADMIN_USERNAME: 'chief_admin',
    ADMIN_PASSWORD: 'admin-password-123',
    TOKEN_SECRET: 'integration-secret-token-xyz',
  };
  const { app } = await createApp({
    dataDir: tmpDir,
    skipVite: true,
    failedLoginDelayMs: 10,
    env,
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Public GET /api/reports works & includes security headers
    const initialRes = await fetch(`${baseUrl}/api/reports`);
    assert.equal(initialRes.status, 200);
    assert.equal(initialRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(initialRes.headers.get('cache-control'), 'no-store');
    const initialData = (await initialRes.json()) as { reports: unknown[] };
    assert.equal(initialData.reports.length, 0);

    // Malformed JSON returns 400 safely
    const malformedJsonRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"bad":',
    });
    assert.equal(malformedJsonRes.status, 400);

    // 2. Public cannot access staff, admin, or simulated demo routes
    assert.equal((await fetch(`${baseUrl}/api/staff`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/demo/mode`)).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/demo/mode`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: true }),
        })
      ).status,
      401
    );
    assert.equal((await fetch(`${baseUrl}/api/demo/zones`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/demo/load`, { method: 'POST' })).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/explain-zone`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ zoneName: 'Mirfa', metrics: {} }),
        })
      ).status,
      401
    );

    // 3. Failed login returns generic 401
    const badLogin = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'chief_admin', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    // 4. Admin login succeeds with demoEnabled: false by default
    const adminLoginRes = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'chief_admin',
        password: 'admin-password-123',
      }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminLogin = (await adminLoginRes.json()) as {
      token: string;
      user: Record<string, unknown>;
      demoEnabled: boolean;
    };
    assert.ok(adminLogin.token);
    assert.equal(adminLogin.user.role, 'admin');
    assert.equal(adminLogin.demoEnabled, false);
    assert.equal('passwordHash' in adminLogin.user, false);

    // 4b. Demo OFF blocks even admin
    assert.equal(
      (
        await fetch(`${baseUrl}/api/demo/zones`, {
          headers: { Authorization: `Bearer ${adminLogin.token}` },
        })
      ).status,
      403
    );

    // 5. Admin creates staff account
    const createStaffRes = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminLogin.token}`,
      },
      body: JSON.stringify({
        username: 'ranger1',
        displayName: 'Ranger Fatima',
        password: 'temp-password-1',
      }),
    });
    assert.equal(createStaffRes.status, 201);
    const staffCreated = (await createStaffRes.json()) as {
      user: { id: string; role: string; active: boolean };
    };

    // 6. Staff login succeeds and RBAC blocks admin/demo endpoints
    const staffLoginRes = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'ranger1',
        password: 'temp-password-1',
      }),
    });
    assert.equal(staffLoginRes.status, 200);
    const staffLogin = (await staffLoginRes.json()) as { token: string };

    assert.equal(
      (await fetch(`${baseUrl}/api/staff`, { headers: { Authorization: `Bearer ${staffLogin.token}` } })).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/demo/zones`, {
          headers: { Authorization: `Bearer ${staffLogin.token}` },
        })
      ).status,
      403
    );

    // 7. Public submits reports (forged assessment ignored) and rate limit caps at 5 / 10 mins
    const reportPayload = {
      issueType: 'litter',
      photoDataUrl: VALID_JPEG_DATA_URL,
      note: 'Nets on shore - call 055-000-1111',
      location: { label: '24.10400, 53.48600', lat: 24.104, lng: 53.486 },
      privacyConsent: true,
      assessment: {
        issue: 'FORGED',
        severity: 'high',
        summary: 'FORGED',
        suggestedAction: 'FORGED',
      },
      usedFallback: false,
    };

    let createdReportId = '';
    for (let i = 0; i < 5; i += 1) {
      const postRes = await fetch(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reportPayload),
      });
      assert.equal(postRes.status, 201);
      const created = (await postRes.json()) as {
        report: {
          id: string;
          assessmentSource: string;
          usedFallback: boolean;
          assessment: { severity: string; issue: string };
          photoDataUrl: string;
          note: string;
          coordinatesRedacted?: boolean;
        };
      };
      assert.equal(created.report.assessmentSource, 'fallback');
      assert.equal(created.report.usedFallback, true);
      assert.notEqual(created.report.assessment.issue, 'FORGED');
      assert.equal(created.report.photoDataUrl, '');
      assert.equal(created.report.note, '');
      assert.equal(created.report.coordinatesRedacted, true);
      if (i === 0) {
        createdReportId = created.report.id;
      }
    }

    const sixthRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reportPayload),
    });
    assert.equal(sixthRes.status, 429);

    // 7b. Public cannot fetch raw report photo; staff CAN
    assert.equal(
      (await fetch(`${baseUrl}/api/reports/${createdReportId}/photo`)).status,
      401
    );
    const staffPhotoRes = await fetch(`${baseUrl}/api/reports/${createdReportId}/photo`, {
      headers: { Authorization: `Bearer ${staffLogin.token}` },
    });
    assert.equal(staffPhotoRes.status, 200);
    const staffPhotoData = (await staffPhotoRes.json()) as { photoDataUrl: string };
    assert.equal(staffPhotoData.photoDataUrl, VALID_JPEG_DATA_URL);

    // 8. Staff responds, verifies (records verifiedBy/verifiedAt), clears, and reopens
    const respondRes = await fetch(`${baseUrl}/api/reports/${createdReportId}/respond`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${staffLogin.token}` },
    });
    assert.equal(respondRes.status, 200);
    const responded = (await respondRes.json()) as {
      report: { status: string; responders: Array<{ staffName: string }> };
    };
    assert.equal(responded.report.status, 'responding');
    assert.equal(responded.report.responders[0].staffName, 'Ranger Fatima');

    const verifyRes = await fetch(`${baseUrl}/api/reports/${createdReportId}/verification`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffLogin.token}`,
      },
      body: JSON.stringify({ status: 'verified' }),
    });
    assert.equal(verifyRes.status, 200);
    const verified = (await verifyRes.json()) as {
      report: { verificationStatus: string; verifiedBy: string; verifiedAt: string };
    };
    assert.equal(verified.report.verificationStatus, 'verified');
    assert.equal(verified.report.verifiedBy, 'Ranger Fatima');
    assert.ok(verified.report.verifiedAt);

    const clearRes = await fetch(`${baseUrl}/api/reports/${createdReportId}/clear`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffLogin.token}`,
      },
      body: JSON.stringify({ note: 'Removed bags from site.' }),
    });
    assert.equal(clearRes.status, 200);
    const cleared = (await clearRes.json()) as {
      report: { status: string; clearedBy: string; clearNote: string };
    };
    assert.equal(cleared.report.status, 'cleared');
    assert.equal(cleared.report.clearedBy, 'Ranger Fatima');

    // Public GET /api/reports MUST NOT expose private staff names, clearNote, GPS, note, or photo
    const publicList = (await (await fetch(`${baseUrl}/api/reports`)).json()) as {
      reports: Array<Record<string, unknown>>;
    };
    const publicFirst = publicList.reports.find((r) => r.id === createdReportId)!;
    assert.equal(publicFirst.photoDataUrl, '');
    assert.equal(publicFirst.note, '');
    assert.equal(publicFirst.clearedBy, null);
    assert.equal(publicFirst.clearNote, null);
    assert.equal(publicFirst.verifiedBy, null);
    assert.equal(publicFirst.responderCount, 1);
    assert.deepEqual(publicFirst.responders, []);
    assert.equal((publicFirst.location as Record<string, unknown>).lat, undefined);

    const reopenRes = await fetch(`${baseUrl}/api/reports/${createdReportId}/reopen`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${staffLogin.token}` },
    });
    assert.equal(reopenRes.status, 200);

    // 9. Admin Demo Mode ON, zones, sample isolation, OFF hides without deleting
    const toggleOnRes = await fetch(`${baseUrl}/api/demo/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminLogin.token}`,
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(toggleOnRes.status, 200);

    const adminZonesRes = await fetch(`${baseUrl}/api/demo/zones`, {
      headers: { Authorization: `Bearer ${adminLogin.token}` },
    });
    assert.equal(adminZonesRes.status, 200);
    const adminZonesData = (await adminZonesRes.json()) as {
      zones: Array<{ id: string; provenance?: string }>;
    };
    assert.equal(adminZonesData.zones.length, 6);
    assert.ok(adminZonesData.zones.every((z) => z.provenance === 'simulated'));

    const demoLoadRes = await fetch(`${baseUrl}/api/demo/load`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminLogin.token}`,
      },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(demoLoadRes.status, 200);
    assert.equal(((await demoLoadRes.json()) as { reports: unknown[] }).reports.length, 10);

    assert.equal(
      ((await (await fetch(`${baseUrl}/api/reports`)).json()) as { reports: unknown[] }).reports.length,
      5
    );
    assert.equal(
      (
        (await (
          await fetch(`${baseUrl}/api/reports`, {
            headers: { Authorization: `Bearer ${staffLogin.token}` },
          })
        ).json()) as { reports: unknown[] }
      ).reports.length,
      5
    );
    assert.equal(
      (
        (await (
          await fetch(`${baseUrl}/api/reports`, {
            headers: { Authorization: `Bearer ${adminLogin.token}` },
          })
        ).json()) as { reports: unknown[] }
      ).reports.length,
      10
    );

    // Demo OFF hides without deleting
    await fetch(`${baseUrl}/api/demo/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminLogin.token}`,
      },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(
      (
        (await (
          await fetch(`${baseUrl}/api/reports`, {
            headers: { Authorization: `Bearer ${adminLogin.token}` },
          })
        ).json()) as { reports: unknown[] }
      ).reports.length,
      5
    );

    // Sample single-report endpoints must return 403 for staff and admin when Demo Mode is OFF, and 401 for public
    const sampleId = 'sample-mirfa-oil';
    const sampleEndpoints: Array<{ path: string; method: string; body?: Record<string, unknown> }> = [
      { path: `/api/reports/${sampleId}/photo`, method: 'GET' },
      { path: `/api/reports/${sampleId}/respond`, method: 'POST' },
      { path: `/api/reports/${sampleId}/verification`, method: 'POST', body: { status: 'verified' } },
      { path: `/api/reports/${sampleId}/clear`, method: 'POST', body: { note: 'blocked' } },
      { path: `/api/reports/${sampleId}/reopen`, method: 'POST' },
      { path: `/api/reports/${sampleId}`, method: 'PATCH', body: { note: 'mutated' } },
      { path: `/api/reports/${sampleId}`, method: 'DELETE' },
    ];
    for (const ep of sampleEndpoints) {
      const publicRes = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: ep.body ? { 'Content-Type': 'application/json' } : undefined,
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      assert.equal(publicRes.status, 401, `public ${ep.method} ${ep.path} should be 401`);

      const staffRes = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: {
          Authorization: `Bearer ${staffLogin.token}`,
          ...(ep.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      assert.equal(staffRes.status, 403, `staff ${ep.method} ${ep.path} should be 403`);

      const adminOffRes = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: {
          Authorization: `Bearer ${adminLogin.token}`,
          ...(ep.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      assert.equal(adminOffRes.status, 403, `admin(OFF) ${ep.method} ${ep.path} should be 403`);
    }

    // Genuine report remains accessible in Demo OFF mode for staff and admin
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/${createdReportId}/photo`, {
          headers: { Authorization: `Bearer ${staffLogin.token}` },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/${createdReportId}/photo`, {
          headers: { Authorization: `Bearer ${adminLogin.token}` },
        })
      ).status,
      200
    );

    // Re-enable & verify sample report was NOT mutated while blocked
    await fetch(`${baseUrl}/api/demo/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminLogin.token}`,
      },
      body: JSON.stringify({ enabled: true }),
    });
    const checkAfterOn = (await (
      await fetch(`${baseUrl}/api/reports`, {
        headers: { Authorization: `Bearer ${adminLogin.token}` },
      })
    ).json()) as {
      reports: Array<{ id: string; status?: string; note?: string; responders?: unknown[]; verificationStatus?: string }>;
    };
    const sampleAfterOn = checkAfterOn.reports.find((r) => r.id === sampleId);
    assert.ok(sampleAfterOn, 'sample report should still exist after toggling ON');
    assert.equal(sampleAfterOn.status, 'open');
    assert.equal(sampleAfterOn.responders?.length ?? 0, 0);
    assert.equal(sampleAfterOn.verificationStatus, 'unverified');
    assert.notEqual(sampleAfterOn.note, 'mutated');

    // Re-login after logout starts with Demo Mode OFF
    const logoutRes = await fetch(`${baseUrl}/api/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminLogin.token}` },
    });
    assert.equal(logoutRes.status, 200);
    const adminReloginRes = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'chief_admin', password: 'admin-password-123' }),
    });
    assert.equal(adminReloginRes.status, 200);
    const adminRelogin = (await adminReloginRes.json()) as { token: string; demoEnabled: boolean };
    assert.equal(adminRelogin.demoEnabled, false);
    adminLogin.token = adminRelogin.token;

    // Re-enable & clear
    await fetch(`${baseUrl}/api/demo/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminLogin.token}`,
      },
      body: JSON.stringify({ enabled: true }),
    });
    const demoClearRes = await fetch(`${baseUrl}/api/demo/clear`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminLogin.token}` },
    });
    assert.equal(demoClearRes.status, 200);
    assert.equal(((await demoClearRes.json()) as { reports: unknown[] }).reports.length, 5);

    // 10. Disabling staff revokes old token PERMANENTLY even if re-enabled (tokenVersion++)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/staff/${staffCreated.user.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminLogin.token}`,
          },
          body: JSON.stringify({ active: false }),
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/${createdReportId}/respond`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${staffLogin.token}` },
        })
      ).status,
      401
    );

    // Re-enable staff -> old token STILL rejected!
    assert.equal(
      (
        await fetch(`${baseUrl}/api/staff/${staffCreated.user.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminLogin.token}`,
          },
          body: JSON.stringify({ active: true }),
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/${createdReportId}/respond`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${staffLogin.token}` },
        })
      ).status,
      401
    );

    // Password reset revokes fresh token too
    const staffRelogin = (await (
      await fetch(`${baseUrl}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'ranger1', password: 'temp-password-1' }),
      })
    ).json()) as { token: string };
    assert.equal(
      (
        await fetch(`${baseUrl}/api/staff/${staffCreated.user.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminLogin.token}`,
          },
          body: JSON.stringify({ password: 'new-password-456' }),
        })
      ).status,
      200
    );
    const reloginMe = (await (
      await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${staffRelogin.token}` },
      })
    ).json()) as { user: unknown };
    assert.equal(reloginMe.user, null);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/${createdReportId}/respond`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${staffRelogin.token}` },
        })
      ).status,
      401
    );

    // Expired token rejected directly
    const expiredToken = signAuthToken(
      { id: staffCreated.user.id, username: 'ranger1', role: 'staff', tokenVersion: 2 },
      env.TOKEN_SECRET,
      Date.now() - TOKEN_TTL_MS - 5_000
    );
    const expiredMe = (await (
      await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${expiredToken}` },
      })
    ).json()) as { user: unknown };
    assert.equal(expiredMe.user, null);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/${createdReportId}/respond`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${expiredToken}` },
        })
      ).status,
      401
    );

    // Disk persistence matches
    const diskReports = loadReportsFile(path.join(tmpDir, 'reports.json'));
    assert.equal(diskReports.length, 5);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('POST /api/analyze-report validates MIME/magic-bytes/size/rate-limit, handles failures/timeouts, and signs valid Gemini assessments', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-analyze-'));
  let mode: 'ok' | 'fail' | 'slow' = 'ok';
  const { app } = await createApp({
    dataDir: tmpDir,
    skipVite: true,
    analyzeRateLimit: { maxRequests: 6, windowMs: 60_000 },
    analyzeTimeoutMs: 80,
    env: {
      TOKEN_SECRET: 'analyze-test-secret',
    },
    geminiAnalyzeOverride: async () => {
      if (mode === 'fail') throw new Error('upstream boom');
      if (mode === 'slow') {
        await new Promise((r) => setTimeout(r, 250));
      }
      return {
        issue: 'Oil Sheen Detected',
        severity: 'high',
        summary: 'Iridescent film visible on tidal water near roots.',
        suggestedAction: 'Avoid wading and alert response team.',
      };
    },
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    // 1. Valid Gemini response returns signed token & assessmentSource: 'gemini'
    const okRes = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'oil_sheen',
        mimeType: 'image/jpeg',
        imageBase64: VALID_JPEG_BASE64,
        note: 'Strong smell',
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(okRes.status, 200);
    const okData = (await okRes.json()) as {
      assessmentSource: string;
      assessmentToken: string;
      severity: string;
    };
    assert.equal(okData.assessmentSource, 'gemini');
    assert.equal(okData.severity, 'high');
    assert.ok(okData.assessmentToken);

    // Round-trip signed token into POST /api/reports -> accepted as 'gemini'
    const submitRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'oil_sheen',
        photoDataUrl: VALID_JPEG_DATA_URL,
        note: 'Strong smell',
        location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
        language: 'en',
        privacyConsent: true,
        assessmentToken: okData.assessmentToken,
      }),
    });
    assert.equal(submitRes.status, 201);
    const submitData = (await submitRes.json()) as {
      report: { assessmentSource: string; usedFallback: boolean; assessment: { severity: string } };
    };
    assert.equal(submitData.report.assessmentSource, 'gemini');
    assert.equal(submitData.report.usedFallback, false);
    assert.equal(submitData.report.assessment.severity, 'high');

    // 2. Invalid MIME (SVG) rejected
    const svgRes = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/svg+xml',
        imageBase64: Buffer.from('<svg></svg>').toString('base64'),
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(svgRes.status, 400);

    // 3. Corrupted magic bytes rejected
    const badBytesRes = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/png',
        imageBase64: VALID_JPEG_BASE64,
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(badBytesRes.status, 400);

    // 4. Invalid issueType rejected
    const badIssueRes = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'alien_invasion',
        mimeType: 'image/jpeg',
        imageBase64: VALID_JPEG_BASE64,
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(badIssueRes.status, 400);

    // 5. Gemini upstream error returns 502 with assessmentSource: 'fallback'
    mode = 'fail';
    const failRes = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/jpeg',
        imageBase64: VALID_JPEG_BASE64,
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(failRes.status, 502);
    const failData = (await failRes.json()) as { assessmentSource: string };
    assert.equal(failData.assessmentSource, 'fallback');

    // 6. Timeout returns 504 with assessmentSource: 'fallback'
    mode = 'slow';
    const slowRes = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/jpeg',
        imageBase64: VALID_JPEG_BASE64,
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(slowRes.status, 504);
    const slowData = (await slowRes.json()) as { assessmentSource: string };
    assert.equal(slowData.assessmentSource, 'fallback');

    // 7. 7th request hits rate limit (429 + Retry-After)
    const rlRes = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/jpeg',
        imageBase64: VALID_JPEG_BASE64,
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(rlRes.status, 429);
    assert.ok(rlRes.headers.get('retry-after'));
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('missing or invalid zones.json causes HTTP 500 on GET /api/demo/zones instead of silently returning []', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-badzones-'));
  const badZonesFile = path.join(tmpDir, 'zones.json');
  fs.writeFileSync(badZonesFile, '[]', 'utf8');

  const { app } = await createApp({
    dataDir: tmpDir,
    zonesFile: badZonesFile,
    skipVite: true,
    env: {
      ADMIN_USERNAME: 'chief_admin',
      ADMIN_PASSWORD: 'admin-password-123',
      TOKEN_SECRET: 'zones-err-secret',
    },
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    const login = (await (
      await fetch(`${baseUrl}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'chief_admin', password: 'admin-password-123' }),
      })
    ).json()) as { token: string };

    await fetch(`${baseUrl}/api/demo/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login.token}`,
      },
      body: JSON.stringify({ enabled: true }),
    });

    const zonesRes = await fetch(`${baseUrl}/api/demo/zones`, {
      headers: { Authorization: `Bearer ${login.token}` },
    });
    assert.equal(zonesRes.status, 500);
    const body = (await zonesRes.json()) as { error?: string };
    assert.ok(body.error);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('logout revocation and admin Demo Data ON/OFF persist across server restarts even when Demo Mode is OFF', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-demo-persist-'));
  const env = {
    ADMIN_USERNAME: 'chief_admin',
    ADMIN_PASSWORD: 'admin-password-123',
    TOKEN_SECRET: 'persist-secret-token-xyz',
  };

  let tokenA = '';
  let tokenB = '';
  {
    const { app } = await createApp({
      dataDir: tmpDir,
      skipVite: true,
      failedLoginDelayMs: 5,
      env,
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const loginA = (await (
        await fetch(`${baseUrl}/api/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'chief_admin', password: 'admin-password-123' }),
        })
      ).json()) as { token: string; demoEnabled: boolean };
      assert.equal(loginA.demoEnabled, false);
      tokenA = loginA.token;

      await fetch(`${baseUrl}/api/demo/mode`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({ enabled: true }),
      });

      // Second login stays Demo OFF, then logs out -> MUST be permanently revoked
      const loginB = (await (
        await fetch(`${baseUrl}/api/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'chief_admin', password: 'admin-password-123' }),
        })
      ).json()) as { token: string; demoEnabled: boolean };
      assert.equal(loginB.demoEnabled, false);
      tokenB = loginB.token;

      const logoutRes = await fetch(`${baseUrl}/api/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(logoutRes.status, 200);
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  // Recreate app against same dataDir to simulate restart
  {
    const { app } = await createApp({
      dataDir: tmpDir,
      skipVite: true,
      failedLoginDelayMs: 5,
      env,
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      // Session A stays active with Demo ON
      const meData = (await (
        await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${tokenA}` },
        })
      ).json()) as { demoEnabled: boolean };
      assert.equal(meData.demoEnabled, true);
      assert.equal(
        (
          await fetch(`${baseUrl}/api/demo/zones`, {
            headers: { Authorization: `Bearer ${tokenA}` },
          })
        ).status,
        200
      );

      // Session B (logged out while Demo OFF) stays permanently revoked across restart
      const sessionBMe = (await (
        await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${tokenB}` },
        })
      ).json()) as { user: unknown };
      assert.equal(sessionBMe.user, null);
      assert.equal(
        (
          await fetch(`${baseUrl}/api/demo/mode`, {
            headers: { Authorization: `Bearer ${tokenB}` },
          })
        ).status,
        401
      );
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('JsonFileStore serializes concurrent writes safely and quarantines corrupt JSON files', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-storage-'));
  try {
    const store = new JsonFileStore(tmpDir);

    // 10 concurrent mutations must not drop a single report
    await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        store.mutateReports(async (current) => {
          const built = validateAndBuildNewReport({
            issueType: 'litter',
            photoDataUrl: VALID_JPEG_DATA_URL,
            note: `Report #${idx}`,
            location: { label: 'Mirfa Lagoon' },
            privacyConsent: true,
          });
          if (!built.ok) throw new Error('expected valid');
          return { next: [built.report, ...current], result: built.report.id };
        })
      )
    );
    const saved = await store.getReports();
    assert.equal(saved.length, 10);

    // Corrupt JSON file is backed up to .corrupt-* rather than silently wiped
    fs.writeFileSync(store.reportsFile, '{corrupted', 'utf8');
    await assert.rejects(() => store.getReports());
    const files = fs.readdirSync(tmpDir);
    assert.ok(files.some((f) => f.startsWith('reports.json.corrupt-')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('saveReportsFile and loadReportsFile round-trip on disk', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-disk-'));
  const filePath = path.join(tmpDir, 'reports.json');
  const built = validateAndBuildNewReport({
    issueType: 'litter',
    photoDataUrl: VALID_JPEG_DATA_URL,
    note: 'Disk test',
    location: { label: 'Mirfa Lagoon' },
    privacyConsent: true,
  });
  assert.equal(built.ok, true);
  if (built.ok) {
    saveReportsFile(filePath, [built.report]);
    const loaded = loadReportsFile(filePath);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].note, 'Disk test');
    assert.equal(loaded[0].status, 'open');
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('near-max raw image (~1.5 MB decoded / ~2.0 MB base64) passes BOTH /api/analyze-report and /api/reports; oversized data URL and JSON body fail with 413', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-nearmax-'));
  const { app } = await createApp({
    dataDir: tmpDir,
    skipVite: true,
    env: {
      TOKEN_SECRET: 'nearmax-secret-token',
    },
    geminiAnalyzeOverride: async () => ({
      issue: 'Coastal Plastic Debris',
      severity: 'medium',
      summary: 'Visible plastic debris near the tidal edge.',
      suggestedAction: 'Coordinate safe manual removal.',
    }),
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    // Construct a genuinely decodable high-entropy JPEG close to MAX_RAW_IMAGE_BYTES
    const nearMaxBuf = await createNearMaxValidJpeg();
    const nearMaxBase64 = nearMaxBuf.toString('base64');
    const nearMaxDataUrl = `data:image/jpeg;base64,${nearMaxBase64}`;
    assert.ok(nearMaxBuf.length > 1_200_000, `Expected large JPEG, got ${nearMaxBuf.length} bytes`);
    assert.ok(nearMaxBuf.length <= MAX_RAW_IMAGE_BYTES);
    assert.ok(nearMaxDataUrl.length <= MAX_IMAGE_DATA_URL_BYTES);

    const analyzeRes = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/jpeg',
        imageBase64: nearMaxBase64,
        note: 'Large phone photo near shore',
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(analyzeRes.status, 200);
    const analyzed = (await analyzeRes.json()) as {
      assessmentSource: string;
      assessmentToken: string;
    };
    assert.equal(analyzed.assessmentSource, 'gemini');
    assert.ok(analyzed.assessmentToken);

    // Same near-max image MUST succeed when submitted to /api/reports with the exact same note!
    const reportRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        photoDataUrl: nearMaxDataUrl,
        note: 'Large phone photo near shore',
        location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
        language: 'en',
        privacyConsent: true,
        assessmentToken: analyzed.assessmentToken,
      }),
    });
    assert.equal(reportRes.status, 201);
    const saved = (await reportRes.json()) as {
      report: { assessmentSource: string; usedFallback: boolean };
    };
    assert.equal(saved.report.assessmentSource, 'gemini');
    assert.equal(saved.report.usedFallback, false);

    // Modifying note after analysis rejects the token and falls back safely
    const alteredNoteRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        photoDataUrl: nearMaxDataUrl,
        note: 'Modified note after analysis',
        location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
        language: 'en',
        privacyConsent: true,
        assessmentToken: analyzed.assessmentToken,
      }),
    });
    assert.equal(alteredNoteRes.status, 201);
    const alteredSaved = (await alteredNoteRes.json()) as {
      report: { assessmentSource: string; usedFallback: boolean };
    };
    assert.equal(alteredSaved.report.assessmentSource, 'fallback');
    assert.equal(alteredSaved.report.usedFallback, true);

    // Oversized JSON payload beyond EXPRESS_JSON_LIMIT_BYTES returns 413
    const hugeJsonRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        photoDataUrl: VALID_JPEG_DATA_URL,
        note: 'x'.repeat(EXPRESS_JSON_LIMIT_BYTES + 2048),
        location: { label: 'Mirfa Lagoon' },
      }),
    });
    assert.equal(hugeJsonRes.status, 413);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('sanitizePublicLocationLabel and toPublicReport redact manual street addresses, DMS/embedded coords, and Plus Codes while preserving staff access', () => {
  assert.deepEqual(
    sanitizePublicLocationLabel('Villa 14, Al Corniche Street, Apt 4B'),
    { label: 'Al Dhafra (approximate area withheld)', redacted: true }
  );
  assert.deepEqual(
    sanitizePublicLocationLabel('فيلا 12، شارع الكورنيش'),
    { label: 'Al Dhafra (approximate area withheld)', redacted: true }
  );
  assert.deepEqual(
    sanitizePublicLocationLabel('Shoreline near 24.104, 53.486'),
    { label: 'Al Dhafra (approximate area withheld)', redacted: true }
  );
  assert.deepEqual(
    sanitizePublicLocationLabel('24°06\'14"N 53°29\'10"E'),
    { label: 'Al Dhafra (approximate area withheld)', redacted: true }
  );
  assert.deepEqual(
    sanitizePublicLocationLabel('7H234F+XX Abu Dhabi'),
    { label: 'Al Dhafra (approximate area withheld)', redacted: true }
  );
  assert.deepEqual(
    sanitizePublicLocationLabel('Villa 9, Mangrove Road', { name: 'Al Mirfa Mangrove Lagoon' }),
    { label: 'Al Mirfa Mangrove Lagoon', redacted: true }
  );

  // Full report with manual street address outside zones -> redacted publicly, intact on original staff record
  const built = validateAndBuildNewReport({
    issueType: 'litter',
    photoDataUrl: VALID_JPEG_DATA_URL,
    note: 'Private gate code 88421',
    location: { label: 'Villa 14, Corniche Street, Gate 3' },
    privacyConsent: true,
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;
  assert.equal(built.report.location.label, 'Villa 14, Corniche Street, Gate 3');

  const pub = toPublicReport(built.report);
  assert.equal(pub.location.label, 'Al Dhafra (approximate area withheld)');
  assert.equal(pub.coordinatesRedacted, true);
  assert.equal(pub.note, '');
  assert.equal(pub.noteRedacted, true);
});

test('POST /api/analyze-report never sends private visitor note to AI and rejects summaries leaking note content or PII', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-noteleak-'));
  let receivedNote = 'UNSET';
  let simulateLeak = false;

  const { app } = await createApp({
    dataDir: tmpDir,
    skipVite: true,
    env: {
      TOKEN_SECRET: 'noteleak-secret-token',
    },
    geminiAnalyzeOverride: async (input) => {
      receivedNote = input.note;
      if (simulateLeak) {
        return {
          issue: 'Litter',
          severity: 'medium',
          summary: 'Bags near roots. Contact Khalid at 050-555-0199 or khalid@example.com.',
          suggestedAction: 'Clear carefully.',
        };
      }
      return {
        issue: 'Coastal Litter',
        severity: 'medium',
        summary: 'Plastic bags visible along the shoreline. Avoid blocking tidal channels.',
        suggestedAction: 'Move litter away safely at low tide.',
      };
    },
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    // 1. Safe summary mentioning "blocking" / "away" passes, and override received empty note (not private visitor text)
    const safeRes = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/jpeg',
        imageBase64: VALID_JPEG_BASE64,
        note: 'Khalid private phone 050-555-0199',
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(safeRes.status, 200);
    assert.equal(receivedNote, '');

    // 2. AI summary repeating private note/PII is rejected cleanly and NEVER signed as Gemini
    simulateLeak = true;
    const leakRes = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/jpeg',
        imageBase64: VALID_JPEG_BASE64,
        note: 'Khalid private phone 050-555-0199',
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(leakRes.status, 502);
    const leakBody = (await leakRes.json()) as { assessmentSource: string; assessmentToken?: string };
    assert.equal(leakBody.assessmentSource, 'fallback');
    assert.equal(leakBody.assessmentToken, undefined);

    // 3. Defense-in-depth: legacy stored report whose summary leaks the private note is sanitized on toPublicReport
    const legacyBuilt = validateAndBuildNewReport({
      issueType: 'litter',
      photoDataUrl: VALID_JPEG_DATA_URL,
      note: 'Call Mariam at 055-222-3333',
      location: { label: 'Mirfa Lagoon' },
      privacyConsent: true,
    });
    assert.equal(legacyBuilt.ok, true);
    if (legacyBuilt.ok) {
      const legacyLeaking = {
        ...legacyBuilt.report,
        assessmentSource: 'gemini' as const,
        usedFallback: false,
        assessment: {
          ...legacyBuilt.report.assessment,
          summary: 'Plastic spotted. Call Mariam at 055-222-3333 near Villa 7.',
        },
      };
      const pub = toPublicReport(legacyLeaking);
      assert.equal(pub.assessmentSource, 'fallback');
      assert.equal(pub.usedFallback, true);
      assert.equal(pub.assessment.summary.includes('055-222-3333'), false);
      assert.equal(pub.assessment.summary.includes('Mariam'), false);
    }
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 1: Unicode/Arabic privacy normalization detects Arabic-Indic/Eastern Arabic-Indic coords, phones, addresses, and UAE plates while preserving safe Arabic descriptions', () => {
  // Normalization check
  assert.equal(normalizeForPrivacyCheck('٢٤٫١٠٤، ٥٣٫٤٨٦'), '24.104, 53.486');
  assert.equal(normalizeForPrivacyCheck('۲۴٫۱۰۴؛ ۵۳٫۴۸۶'), '24.104; 53.486');
  assert.equal(normalizeForPrivacyCheck('\u200F٠٥٠\u200E-١٢٣-٤٥٦٧'), '050-123-4567');

  // Public location labels with Arabic-Indic / Eastern Arabic-Indic coords, phones, addresses, and plates
  const sensitiveLocations = [
    '٢٤٫١٠٤، ٥٣٫٤٨٦',
    'قرب ۲۴.۱۰۴، ۵۳.۴۸۶',
    '٢٤°٠٦′١٤″ شمال ٥٣°٢٩′١٠″ شرق',
    '٠٥٠ ١٢٣ ٤٥٦٧',
    '۰۵۵-۹۸۷-۶۵۴۳',
    'فلة ١٢، شارع الكورنيش، بناية ٤',
    'شقة ٣ في طريق الميناء',
    'أبوظبي ١٠ ٥٤٣٢١',
    'AD 10 54321',
    'DXB A 12345',
    'رقم اللوحة دبي أ ١٢٣٤٥',
    'Plate: M 98765',
    'خور المرفأ ١٢',
  ];
  for (const loc of sensitiveLocations) {
    assert.deepEqual(
      sanitizePublicLocationLabel(loc),
      { label: 'Al Dhafra (approximate area withheld)', redacted: true },
      `Expected location to be redacted: ${loc}`
    );
  }

  // Safe general coastal location labels remain preserved
  assert.deepEqual(
    sanitizePublicLocationLabel('ساحل الظفرة الغربي'),
    { label: 'ساحل الظفرة الغربي', redacted: false }
  );

  // AI assessment leak screening: sensitive English, Arabic-Indic, Eastern Arabic-Indic, and UAE plates
  const leakySummaries: Array<{ summary: string; note: string }> = [
    { summary: 'الموقع عند ٢٤٫١٠٤، ٥٣٫٤٨٦ قرب الجذور.', note: '' },
    { summary: 'احداثيات ۲۴.۱۰۴، ۵۳.۴۸۶ واضحة في الصورة.', note: '' },
    { summary: 'يرجى الاتصال على ٠٥٠-١٢٣-٤٥٦٧ للإزالة.', note: '' },
    { summary: 'تواصل عبر ۰۵۵۹۸۷۶۵۴۳ مع صاحب الموقع.', note: '' },
    { summary: 'توجد سيارة تحمل لوحة أبوظبي ١٠ ٥٤٣٢١ قرب القرم.', note: '' },
    { summary: 'Vehicle plate DXB A 44321 drove onto tidal flats.', note: '' },
    { summary: 'Traces left by AUH 12345 near shoreline.', note: '' },
    { summary: 'Car registration A 55412 visible in background.', note: '' },
    { summary: 'قرب فيلا ١٤ في شارع الميناء.', note: '' },
    // Cross-script note leak: visitor wrote Arabic-Indic digits, AI emitted ASCII digits
    { summary: 'Debris tagged with ref 884210 near roots.', note: 'مرجع ٨٨٤٢١٠' },
    // Bidi control obfuscation around phone number
    { summary: 'Contact \u200F٠٥٠\u200E ١٢٣ ٤٥٦٧ for access.', note: '' },
  ];
  for (const item of leakySummaries) {
    assert.equal(
      assessmentContainsSensitiveLeak(
        {
          issue: 'نفايات',
          severity: 'medium',
          summary: item.summary,
          suggestedAction: 'توثيق الموقع.',
        },
        item.note
      ),
      true,
      `Expected summary to be blocked: ${item.summary}`
    );
  }

  // Safe Arabic & English environmental descriptions remain publishable (no false positives)
  const safeAssessments = [
    {
      issue: 'نفايات ساحلية',
      severity: 'medium' as const,
      summary: 'تظهر ٣ أكياس بلاستيكية قرب الجذور الهوائية لأشجار القرم في منطقة ساحلية.',
      suggestedAction: 'إزالة النفايات يدوياً بأمان أثناء الجزر دون الإضرار بالأشجار.',
    },
    {
      issue: 'نمو جديد سليم',
      severity: 'low' as const,
      summary: 'نمو طبيعي وسليم لأوراق القرم الجديدة في خور المرفأ خلال عام ٢٠٢٦.',
      suggestedAction: 'الاستمرار في المراقبة الدورية دون إزعاج المنطقة.',
    },
    {
      issue: 'Coastal Litter',
      severity: 'low' as const,
      summary: 'Three plastic bottles observed in Abu Dhabi 2026 coastal monitoring view.',
      suggestedAction: 'Remove safely without blocking tidal flow.',
    },
  ];
  for (const safe of safeAssessments) {
    assert.equal(
      assessmentContainsSensitiveLeak(safe, ''),
      false,
      `Expected safe summary to be allowed with empty note: ${safe.summary}`
    );
    assert.equal(
      assessmentContainsSensitiveLeak(safe, 'شوهدت أثناء الجولة الصباحية'),
      false,
      `Expected safe summary to be allowed with unrelated Arabic note: ${safe.summary}`
    );
  }
  // Safe shared mangrove vocabulary as a non-verbatim private note should not false-positive
  assert.equal(
    assessmentContainsSensitiveLeak(safeAssessments[0], 'أكياس الأشجار'),
    false,
    'Expected common Arabic mangrove terms in non-verbatim note not to false-positive'
  );
  // Verbatim private Arabic note echoed into summary must still be blocked
  assert.equal(
    assessmentContainsSensitiveLeak(
      safeAssessments[0],
      'أكياس بلاستيكية قرب الجذور'
    ),
    true,
    'Expected verbatim private Arabic note echo to be blocked'
  );
});

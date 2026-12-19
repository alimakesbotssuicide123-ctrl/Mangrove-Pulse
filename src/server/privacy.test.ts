import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import sharp from 'sharp';
import { createApp } from '../../server.ts';
import { PRIVACY_COPY } from '../lib/privacyCopy.ts';
import { PRIVACY_NOTICE_VERSION } from '../lib/privacyVersion.ts';
import { parsePrivacyContactEmail } from './privacyConfig.ts';
import {
  deleteReportById,
  toPublicReport,
  updateReportPrivacyFields,
  validateAndBuildNewReport,
} from './store.ts';

const VALID_JPEG_BYTES = await sharp({
  create: { width: 16, height: 16, channels: 3, background: { r: 20, g: 120, b: 100 } },
})
  .jpeg({ quality: 85 })
  .toBuffer();
const VALID_JPEG_BASE64 = VALID_JPEG_BYTES.toString('base64');
const VALID_JPEG_DATA_URL = `data:image/jpeg;base64,${VALID_JPEG_BASE64}`;

async function makeExifJpeg(): Promise<Buffer> {
  return sharp({
    create: { width: 24, height: 24, channels: 3, background: { r: 15, g: 118, b: 110 } },
  })
    .jpeg({ quality: 85 })
    .withExif({
      IFD0: { Make: 'TestCam', Model: 'PrivacyCheck' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '24/1 6/1 14/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '53/1 29/1 10/1',
      },
    })
    .toBuffer();
}

test('parsePrivacyContactEmail rejects missing/invalid values and trims valid emails', () => {
  assert.equal(parsePrivacyContactEmail(undefined), null);
  assert.equal(parsePrivacyContactEmail(''), null);
  assert.equal(parsePrivacyContactEmail('   '), null);
  assert.equal(parsePrivacyContactEmail('not-an-email'), null);
  assert.equal(parsePrivacyContactEmail('a@b'), null);
  assert.equal(parsePrivacyContactEmail('x<y>@example.com'), null);
  assert.equal(parsePrivacyContactEmail('user@example.com\ncc:bad@example.com'), null);
  assert.equal(parsePrivacyContactEmail(`${'a'.repeat(115)}@example.com`), null);

  assert.equal(parsePrivacyContactEmail('  privacy@example.org  '), 'privacy@example.org');
  assert.equal(parsePrivacyContactEmail('dpo+mangrove@coastal.ae'), 'dpo+mangrove@coastal.ae');
});

test('validateAndBuildNewReport enforces privacyConsent === true and omits consent metadata from public responses', () => {
  const missing = validateAndBuildNewReport({
    issueType: 'litter',
    photoDataUrl: VALID_JPEG_DATA_URL,
    note: 'Private note',
    location: { label: 'Mirfa Lagoon' },
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.statusCode, 400);

  const denied = validateAndBuildNewReport({
    issueType: 'litter',
    photoDataUrl: VALID_JPEG_DATA_URL,
    note: 'Private note',
    location: { label: 'Mirfa Lagoon' },
    privacyConsent: false,
  });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.statusCode, 400);

  const accepted = validateAndBuildNewReport({
    issueType: 'litter',
    photoDataUrl: VALID_JPEG_DATA_URL,
    note: 'Call 050-555-0101',
    location: { label: '24.10400, 53.48600', lat: 24.104, lng: 53.486 },
    privacyConsent: true,
  });
  assert.equal(accepted.ok, true);
  if (!accepted.ok) return;

  assert.ok(accepted.report.privacyConsentAt);
  assert.equal(accepted.report.privacyNoticeVersion, PRIVACY_NOTICE_VERSION);

  const pub = toPublicReport(accepted.report);
  assert.equal('privacyConsentAt' in pub, false);
  assert.equal('privacyNoticeVersion' in pub, false);
  assert.equal(pub.note, '');
  assert.equal(pub.noteRedacted, true);
  assert.equal(pub.photoDataUrl, '');
  assert.equal(pub.photoRedacted, true);
  assert.equal(pub.location.lat, undefined);
  assert.equal(pub.location.lng, undefined);
  assert.equal(pub.coordinatesRedacted, true);
});

test('updateReportPrivacyFields and deleteReportById handle redaction, coordinate clearing, and removal cleanly', () => {
  const built = validateAndBuildNewReport({
    issueType: 'litter',
    photoDataUrl: VALID_JPEG_DATA_URL,
    note: 'Contains phone 055-123-4567',
    location: { label: 'Villa 4, Beach Street', lat: 24.104, lng: 53.486 },
    privacyConsent: true,
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;

  const redacted = updateReportPrivacyFields(built.report, {
    note: '[Redacted by admin]',
    locationLabel: 'Mirfa coastal area',
    clearCoordinates: true,
  });
  assert.equal(redacted.ok, true);
  if (!redacted.ok) return;
  assert.equal(redacted.report.note, '[Redacted by admin]');
  assert.equal(redacted.report.location.label, 'Mirfa coastal area');
  assert.equal(redacted.report.location.lat, undefined);
  assert.equal(redacted.report.location.lng, undefined);

  const removed = deleteReportById([redacted.report], redacted.report.id);
  assert.equal(removed.found, true);
  assert.equal(removed.next.length, 0);

  const missing = deleteReportById([redacted.report], 'nonexistent-id');
  assert.equal(missing.found, false);
  assert.equal(missing.next.length, 1);
});

test('end-to-end privacy routes: consent gate, Gemini minimisation, contact email config, and admin PATCH/DELETE', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-privacy-e2e-'));
  let geminiCalls = 0;
  let seenGeminiInput: { issueType: string; mimeType: string; note: string; hasExif: boolean } | null =
    null;

  const { app } = await createApp({
    dataDir: tmpDir,
    skipVite: true,
    failedLoginDelayMs: 0,
    env: {
      ADMIN_USERNAME: 'admin',
      ADMIN_PASSWORD: 'StrongAdminPassword!1',
      TOKEN_SECRET: 'privacy-test-secret-0123456789abcdef',
      PRIVACY_CONTACT_EMAIL: 'invalid-email-value',
    },
    geminiAnalyzeOverride: async (input) => {
      geminiCalls += 1;
      const meta = await sharp(Buffer.from(input.imageBase64, 'base64')).metadata();
      seenGeminiInput = {
        issueType: input.issueType,
        mimeType: input.mimeType,
        note: input.note,
        hasExif: Boolean(meta.exif),
      };
      return {
        issue: 'Shoreline Litter',
        severity: 'low',
        summary: 'A few plastic items visible near the tidal edge.',
        suggestedAction: 'Document and remove safely during low tide.',
      };
    },
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    // 1. Invalid PRIVACY_CONTACT_EMAIL returns null on GET /api/auth/me (no broken/fabricated email)
    const meUnconfigured = (await (await fetch(`${baseUrl}/api/auth/me`)).json()) as {
      privacyContactEmail: string | null;
    };
    assert.equal(meUnconfigured.privacyContactEmail, null);

    // 2. Consent enforced BEFORE calling Gemini on POST /api/analyze-report
    const exifBuf = await makeExifJpeg();
    const exifBase64 = exifBuf.toString('base64');
    const analyzeNoConsent = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/jpeg',
        imageBase64: exifBase64,
        note: 'Private note 050-999-8888',
        language: 'en',
      }),
    });
    assert.equal(analyzeNoConsent.status, 400);
    assert.equal(geminiCalls, 0);

    const analyzeFalseConsent = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/jpeg',
        imageBase64: exifBase64,
        note: 'Private note 050-999-8888',
        language: 'en',
        privacyConsent: false,
      }),
    });
    assert.equal(analyzeFalseConsent.status, 400);
    assert.equal(geminiCalls, 0);

    // 3. Valid consent sends EXIF-stripped image, issueType, and EMPTY note to Gemini
    const analyzeOk = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/jpeg',
        imageBase64: exifBase64,
        note: 'Private note 050-999-8888',
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(analyzeOk.status, 200);
    assert.equal(geminiCalls, 1);
    assert.deepEqual(seenGeminiInput, {
      issueType: 'litter',
      mimeType: 'image/jpeg',
      note: '',
      hasExif: false,
    });

    // 4. Consent enforced on POST /api/reports
    const submitNoConsent = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        photoDataUrl: VALID_JPEG_DATA_URL,
        note: 'Do not publish',
        location: { label: 'Mirfa Lagoon' },
      }),
    });
    assert.equal(submitNoConsent.status, 400);

    // 5. Optional GPS: submitting manual location without lat/lng succeeds
    const submitManual = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        photoDataUrl: VALID_JPEG_DATA_URL,
        note: 'Visitor personal note',
        location: { label: 'Al Dhafra coast' },
        privacyConsent: true,
      }),
    });
    assert.equal(submitManual.status, 201);
    const createdManual = (await submitManual.json()) as {
      report: { id: string; location: { lat?: number; lng?: number }; note: string; photoDataUrl: string };
    };
    assert.ok(createdManual.report.id);
    assert.equal(createdManual.report.location.lat, undefined);
    assert.equal(createdManual.report.location.lng, undefined);
    assert.equal(createdManual.report.note, '');
    assert.equal(createdManual.report.photoDataUrl, '');

    // Also submit one with exact GPS to test clearing coordinates
    const submitGps = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        photoDataUrl: VALID_JPEG_DATA_URL,
        note: 'Near Villa 10',
        location: { label: '24.10400, 53.48600', lat: 24.104, lng: 53.486 },
        privacyConsent: true,
      }),
    });
    assert.equal(submitGps.status, 201);
    const gpsReportId = ((await submitGps.json()) as { report: { id: string } }).report.id;

    // 6. Admin login + staff account for RBAC checks
    const adminToken = (
      (await (
        await fetch(`${baseUrl}/api/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'admin', password: 'StrongAdminPassword!1' }),
        })
      ).json()) as { token: string }
    ).token;

    await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        username: 'staff1',
        displayName: 'Field Staff',
        password: 'StaffPassword!123',
      }),
    });
    const staffToken = (
      (await (
        await fetch(`${baseUrl}/api/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'staff1', password: 'StaffPassword!123' }),
        })
      ).json()) as { token: string }
    ).token;

    // Unauthenticated & staff CANNOT PATCH or DELETE reports
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/${gpsReportId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ note: 'hack' }),
        })
      ).status,
      401
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/${gpsReportId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({ note: 'staff-attempt' }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/${gpsReportId}`, {
          method: 'DELETE',
        })
      ).status,
      401
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/${gpsReportId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${staffToken}` },
        })
      ).status,
      403
    );

    // Invalid ID & missing ID return 400 / 404
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/${encodeURIComponent('bad/id!')}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ note: 'x' }),
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/reports/does-not-exist-1234`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).status,
      404
    );

    // Admin PATCH redacts note, locationLabel, and clears coordinates
    const patchRes = await fetch(`${baseUrl}/api/reports/${gpsReportId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        note: '[Redacted]',
        locationLabel: 'Coastal sector',
        clearCoordinates: true,
      }),
    });
    assert.equal(patchRes.status, 200);
    const patched = (await patchRes.json()) as {
      report: { note: string; location: { label: string; lat?: number; lng?: number } };
    };
    assert.equal(patched.report.note, '[Redacted]');
    assert.equal(patched.report.location.label, 'Coastal sector');
    assert.equal(patched.report.location.lat, undefined);
    assert.equal(patched.report.location.lng, undefined);

    // Admin DELETE permanently removes report and photo
    const deleteRes = await fetch(`${baseUrl}/api/reports/${gpsReportId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(deleteRes.status, 200);

    const photoAfterDelete = await fetch(`${baseUrl}/api/reports/${gpsReportId}/photo`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(photoAfterDelete.status, 404);

    const listAfterDelete = (await (
      await fetch(`${baseUrl}/api/reports`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json()) as { reports: Array<{ id: string }> };
    assert.equal(
      listAfterDelete.reports.some((r) => r.id === gpsReportId),
      false
    );
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GET /api/auth/me returns valid configured PRIVACY_CONTACT_EMAIL', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-privacy-email-'));
  const { app } = await createApp({
    dataDir: tmpDir,
    skipVite: true,
    env: {
      PRIVACY_CONTACT_EMAIL: '  privacy@example.org  ',
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    const me = (await (await fetch(`${baseUrl}/api/auth/me`)).json()) as {
      privacyContactEmail: string | null;
    };
    assert.equal(me.privacyContactEmail, 'privacy@example.org');
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PRIVACY_COPY EN and AR reference UAE laws without compliance claims or hardcoded emails', () => {
  for (const lang of ['en', 'ar'] as const) {
    const serialized = JSON.stringify(PRIVACY_COPY[lang]);
    assert.ok(serialized.includes('45') && serialized.includes('2021'), `${lang}: references Law 45 of 2021`);
    assert.ok(serialized.includes('26') && serialized.includes('2025'), `${lang}: references Law 26 of 2025`);
    assert.equal(
      /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(serialized),
      false,
      `${lang}: must not contain hardcoded email`
    );
    assert.equal(
      /fully compliant|legally certified|uae-law compliant|متوافق بالكامل|معتمد قانونياً/i.test(
        serialized
      ),
      false,
      `${lang}: must not claim legal compliance or certification`
    );
  }
});

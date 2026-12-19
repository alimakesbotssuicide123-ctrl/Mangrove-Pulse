import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import sharp from 'sharp';
import { createApp } from '../../server.ts';
import { MAX_RAW_IMAGE_BYTES } from '../lib/uploadLimits.ts';
import {
  decodeAndNormalizeImage,
  decodeAndNormalizeImageDataUrl,
} from './imageValidation.ts';

async function makeExifJpeg(options: {
  width?: number;
  height?: number;
  orientation?: number;
}): Promise<Buffer> {
  const width = options.width ?? 64;
  const height = options.height ?? 32;
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 22, g: 101, b: 52 },
    },
  })
    .jpeg({ quality: 90 })
    .withMetadata({ orientation: options.orientation ?? 6 })
    .withExif({
      IFD0: {
        Make: 'TestCam',
        Model: 'MangrovePhone',
      },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '24/1 6/1 14/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '53/1 29/1 10/1',
      },
    })
    .toBuffer();
}

test('Phase 3: decodeAndNormalizeImage decodes real JPEG, PNG, and WebP and rejects malformed, truncated, mismatched, and oversized-dimension images', async () => {
  // 1. Valid JPEG, PNG, WebP pass
  const jpegBuf = await sharp({
    create: { width: 32, height: 24, channels: 3, background: { r: 10, g: 120, b: 90 } },
  })
    .jpeg({ quality: 85 })
    .toBuffer();
  const pngBuf = await sharp({
    create: { width: 24, height: 24, channels: 4, background: { r: 10, g: 120, b: 90, alpha: 1 } },
  })
    .png()
    .toBuffer();
  const webpBuf = await sharp({
    create: { width: 28, height: 20, channels: 3, background: { r: 10, g: 120, b: 90 } },
  })
    .webp({ quality: 85 })
    .toBuffer();

  for (const [buf, mime] of [
    [jpegBuf, 'image/jpeg'],
    [pngBuf, 'image/png'],
    [webpBuf, 'image/webp'],
  ] as const) {
    const res = await decodeAndNormalizeImage(buf.toString('base64'), mime);
    assert.equal(res.ok, true, `Expected valid ${mime} to decode`);
    if (res.ok) {
      assert.equal(res.mimeType, mime);
      assert.ok(res.byteLength <= MAX_RAW_IMAGE_BYTES);
      assert.equal(
        res.sha256,
        crypto.createHash('sha256').update(Buffer.from(res.base64, 'base64')).digest('hex')
      );
    }
  }

  // 2. Malformed bytes with valid JPEG magic header rejected with 400
  const fakeJpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
  ]);
  const malformedRes = await decodeAndNormalizeImage(fakeJpeg.toString('base64'), 'image/jpeg');
  assert.equal(malformedRes.ok, false);
  if (!malformedRes.ok) assert.equal(malformedRes.statusCode, 400);

  // 3. Truncated real JPEG rejected with 400
  const truncatedJpeg = jpegBuf.subarray(0, Math.floor(jpegBuf.length / 2));
  const truncRes = await decodeAndNormalizeImage(truncatedJpeg.toString('base64'), 'image/jpeg');
  assert.equal(truncRes.ok, false);
  if (!truncRes.ok) assert.equal(truncRes.statusCode, 400);

  // 4. MIME mismatch rejected with 400
  const mismatchRes = await decodeAndNormalizeImage(pngBuf.toString('base64'), 'image/jpeg');
  assert.equal(mismatchRes.ok, false);
  if (!mismatchRes.ok) assert.equal(mismatchRes.statusCode, 400);

  // 5. Oversized dimension / decompression bomb (tiny compressed PNG, >25MP pixels) rejected with 400
  const bombPng = await sharp({
    create: { width: 6000, height: 5000, channels: 3, background: { r: 0, g: 0, b: 0 } },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();
  assert.ok(bombPng.length < MAX_RAW_IMAGE_BYTES, 'Bomb fixture should fit under raw byte limit');
  const bombRes = await decodeAndNormalizeImage(bombPng.toString('base64'), 'image/png');
  assert.equal(bombRes.ok, false);
  if (!bombRes.ok) assert.equal(bombRes.statusCode, 400);
});

test('Phase 3: decodeAndNormalizeImage strips EXIF/GPS metadata and applies EXIF orientation deterministically', async () => {
  const exifJpeg = await makeExifJpeg({ width: 64, height: 32, orientation: 6 });

  // Verify fixture actually carries EXIF + orientation before normalization
  const beforeMeta = await sharp(exifJpeg).metadata();
  assert.ok(beforeMeta.exif, 'Fixture must contain EXIF data');
  assert.equal(beforeMeta.orientation, 6);

  const r1 = await decodeAndNormalizeImage(exifJpeg.toString('base64'), 'image/jpeg');
  const r2 = await decodeAndNormalizeImageDataUrl(
    `data:image/jpeg;base64,${exifJpeg.toString('base64')}`
  );
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  if (!r1.ok || !r2.ok) return;

  // Deterministic output & SHA-256 across both entry points
  assert.equal(r1.sha256, r2.sha256);
  assert.equal(r1.base64, r2.base64);

  // Orientation 6 swaps 64x32 -> 32x64
  assert.equal(r1.width, 32);
  assert.equal(r1.height, 64);

  // Output metadata must have NO EXIF/GPS/orientation tag
  const afterMeta = await sharp(Buffer.from(r1.base64, 'base64')).metadata();
  assert.equal(afterMeta.exif, undefined, 'EXIF metadata must be stripped');
  assert.equal(afterMeta.orientation, undefined, 'Orientation tag must be normalized away');
  assert.equal(afterMeta.width, 32);
  assert.equal(afterMeta.height, 64);
});

test('Phase 3 end-to-end: EXIF-laden photo passes /api/analyze-report -> /api/reports, stores normalized EXIF-stripped photo, and rejects swapped bytes', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-phase3-e2e-'));
  const adminPassword = 'StrongPassword!123';
  let seenMime = '';
  let seenPhotoHasExif = true;

  const { app } = await createApp({
    dataDir: tmpDir,
    skipVite: true,
    failedLoginDelayMs: 0,
    env: {
      ADMIN_USERNAME: 'admin',
      ADMIN_PASSWORD: adminPassword,
      TOKEN_SECRET: 'phase3-secret-token-0123456789abcdef',
    },
    geminiAnalyzeOverride: async (input) => {
      seenMime = input.mimeType;
      const meta = await sharp(Buffer.from(input.imageBase64, 'base64')).metadata();
      seenPhotoHasExif = Boolean(meta.exif);
      return {
        issue: 'Coastal Plastic Debris',
        severity: 'medium',
        summary: 'Plastic bottles scattered along the mangrove shoreline.',
        suggestedAction: 'Remove carefully during low tide.',
      };
    },
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    const exifJpeg = await makeExifJpeg({ width: 80, height: 40, orientation: 6 });
    const exifBase64 = exifJpeg.toString('base64');
    const exifDataUrl = `data:image/jpeg;base64,${exifBase64}`;

    // 1. Analyze EXIF-laden photo
    const analyzeRes = await fetch(`${baseUrl}/api/analyze-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        mimeType: 'image/jpeg',
        imageBase64: exifBase64,
        note: 'Private visitor note',
        language: 'en',
        privacyConsent: true,
      }),
    });
    assert.equal(analyzeRes.status, 200);
    assert.equal(seenMime, 'image/jpeg');
    assert.equal(seenPhotoHasExif, false, 'Gemini must receive EXIF-stripped image bytes');

    const analyzed = (await analyzeRes.json()) as {
      assessmentSource: string;
      assessmentToken: string;
    };
    assert.equal(analyzed.assessmentSource, 'gemini');

    // 2. Submit the exact same original EXIF-laden photo + signed token to /api/reports
    const submitRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        photoDataUrl: exifDataUrl,
        note: 'Private visitor note',
        location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
        language: 'en',
        privacyConsent: true,
        assessmentToken: analyzed.assessmentToken,
      }),
    });
    assert.equal(submitRes.status, 201);
    const created = (await submitRes.json()) as {
      report: { id: string; assessmentSource: string; usedFallback: boolean };
    };
    assert.equal(created.report.assessmentSource, 'gemini');
    assert.equal(created.report.usedFallback, false);

    // 3. Log in as admin and verify GET /api/reports/:id/photo serves the EXIF-stripped, oriented photo
    const loginRes = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: adminPassword }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = (await loginRes.json()) as { token: string };

    const photoRes = await fetch(`${baseUrl}/api/reports/${created.report.id}/photo`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(photoRes.status, 200);
    const { photoDataUrl: storedDataUrl } = (await photoRes.json()) as { photoDataUrl: string };
    const storedBase64 = storedDataUrl.replace(/^data:image\/jpeg;base64,/, '');
    const storedMeta = await sharp(Buffer.from(storedBase64, 'base64')).metadata();
    assert.equal(storedMeta.exif, undefined, 'Stored/served photo must not contain EXIF/GPS');
    assert.equal(storedMeta.orientation, undefined, 'Stored/served photo must be auto-oriented');
    assert.equal(storedMeta.width, 40);
    assert.equal(storedMeta.height, 80);

    // 4. Submitting a different image with the previous token fails hash verification -> fallback
    const differentJpeg = await makeExifJpeg({ width: 50, height: 50, orientation: 1 });
    const swapRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        issueType: 'litter',
        photoDataUrl: `data:image/jpeg;base64,${differentJpeg.toString('base64')}`,
        note: 'Private visitor note',
        location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
        language: 'en',
        privacyConsent: true,
        assessmentToken: analyzed.assessmentToken,
      }),
    });
    assert.equal(swapRes.status, 201);
    const swapped = (await swapRes.json()) as {
      report: { assessmentSource: string; usedFallback: boolean };
    };
    assert.equal(swapped.report.assessmentSource, 'fallback');
    assert.equal(swapped.report.usedFallback, true);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

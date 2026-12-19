import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleMapsUrl,
  formatReportTimestamp,
  resolveReportStatus,
  resolveVerificationStatus,
  validateReportInput,
} from './reportUtils.ts';
import { buildSampleReports } from './sampleReports.ts';

test('buildGoogleMapsUrl prefers coordinates when present', () => {
  const url = buildGoogleMapsUrl({
    label: 'Marawah Reserve',
    lat: 24.281234,
    lng: 53.265432,
  });
  assert.equal(
    url,
    'https://www.google.com/maps/search/?api=1&query=24.281234,53.265432'
  );
});

test('buildGoogleMapsUrl falls back to encoded text query when coordinates missing', () => {
  const url = buildGoogleMapsUrl({ label: 'Mirfa Mangrove Lagoon' });
  assert.equal(
    url,
    'https://www.google.com/maps/search/?api=1&query=Mirfa%20Mangrove%20Lagoon'
  );
});

test('validateReportInput requires photo and either coordinates or manual location', () => {
  assert.deepEqual(
    validateReportInput({
      issueType: 'litter',
      photoDataUrl: '',
      locationLabel: '',
    }),
    ['missing_photo', 'missing_location']
  );

  assert.deepEqual(
    validateReportInput({
      issueType: 'oil_sheen',
      photoDataUrl: 'data:image/jpeg;base64,abc',
      locationLabel: '',
      lat: 24.1,
      lng: 53.2,
    }),
    []
  );
});

test('resolveVerificationStatus and resolveReportStatus default cleanly', () => {
  assert.equal(resolveVerificationStatus({}), 'unverified');
  assert.equal(resolveVerificationStatus({ verificationStatus: 'verified' }), 'verified');
  assert.equal(resolveVerificationStatus({ verificationStatus: 'false_alarm' }), 'false_alarm');

  assert.equal(resolveReportStatus({}), 'open');
  assert.equal(
    resolveReportStatus({
      responders: [{ staffId: 's1', staffName: 'Ali', joinedAt: '2026-12-15T00:00:00Z' }],
    }),
    'responding'
  );
  assert.equal(resolveReportStatus({ status: 'cleared' }), 'cleared');
});

test('buildSampleReports generates 5 tagged open sample reports across 5 zones', () => {
  const samples = buildSampleReports('en');
  assert.equal(samples.length, 5);
  assert.equal(new Set(samples.map((s) => s.zoneId)).size, 5);
  for (const sample of samples) {
    assert.equal(sample.isSample, true);
    assert.equal(sample.status, 'open');
    assert.deepEqual(sample.responders, []);
  }
});

test('formatReportTimestamp uses Western Latin numerals (0-9) in Arabic locale', () => {
  const formatted = formatReportTimestamp('2026-12-19T09:23:00.000Z', 'ar');
  assert.match(formatted, /2026/);
  assert.match(formatted, /[0-9]/);
  assert.doesNotMatch(formatted, /[\u0660-\u0669\u06F0-\u06F9]/);
});

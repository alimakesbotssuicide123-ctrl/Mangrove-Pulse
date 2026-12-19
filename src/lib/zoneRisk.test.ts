import test from 'node:test';
import assert from 'node:assert/strict';
import zonesData from '../data/zones.json' with { type: 'json' };
import {
  buildZoneFallbackExplanation,
  buildZoneRanking,
  computeZoneRisk,
  countRecentLinkedReports,
  findNearestZone,
  getTopRiskFactors,
  resolveReportZoneId,
} from './zoneRisk.ts';
import type { MangroveReport, MangroveZone } from '../types/report.ts';

const TEST_ZONES = zonesData as MangroveZone[];

function makeReport(overrides: Partial<MangroveReport> = {}): MangroveReport {
  return {
    id: 'r-test',
    issueType: 'oil_sheen',
    photoDataUrl: 'data:image/jpeg;base64,abc',
    note: '',
    location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
    createdAt: '2026-12-10T10:00:00.000Z',
    assessment: {
      issue: 'Oil sheen',
      severity: 'high',
      summary: 'Oil sheen observed.',
      suggestedAction: 'Notify responders.',
    },
    usedFallback: false,
    ...overrides,
  };
}

test('zones.json contains 6 valid zones marked as simulated', () => {
  assert.equal(TEST_ZONES.length, 6);
  for (const zone of TEST_ZONES) {
    assert.ok(zone.id);
    assert.ok(zone.name);
    assert.equal(zone.provenance, 'simulated');
    assert.ok(Number.isFinite(zone.lat));
    assert.ok(Number.isFinite(zone.lng));
    assert.ok(zone.monthlySeries.length >= 12);
    assert.ok(zone.developmentProximityScore >= 0 && zone.developmentProximityScore <= 100);
  }
});

test('findNearestZone links coordinates within 25km, returns null beyond 25km, and does not default unmatched text', () => {
  const nearMirfa = findNearestZone({ label: 'GPS', lat: 24.105, lng: 53.485 });
  assert.equal(nearMirfa.zone?.id, 'mirfa-lagoon');

  const nearSila = findNearestZone({ label: 'GPS', lat: 24.06, lng: 51.78 });
  assert.equal(nearSila.zone?.id, 'sila-inlet');

  // Abu Dhabi city (~120km away from Al Dhafra zones) -> outside monitored zones
  const farAway = findNearestZone({ label: 'GPS', lat: 24.4539, lng: 54.3773 });
  assert.equal(farAway.zone, null);
  assert.ok((farAway.distanceKm ?? 0) > 25);

  const textMarawah = findNearestZone({ label: 'Near Marawah Reserve' });
  assert.equal(textMarawah.zone?.id, 'marawah-east');

  const unmatchedText = findNearestZone({ label: 'Random desert road' });
  assert.equal(unmatchedText.zone, null);

  const unlinkedReport = makeReport({
    zoneId: null,
    location: { label: 'Random desert road' },
  });
  assert.equal(resolveReportZoneId(unlinkedReport), null);
});

test('countRecentLinkedReports applies severity, verification, and excludes cleared & false_alarm reports', () => {
  const mirfa = TEST_ZONES.find((z) => z.id === 'mirfa-lagoon')!;
  const now = Date.parse('2026-12-15T12:00:00.000Z');

  const baselineRisk = computeZoneRisk(mirfa, [], now);
  assert.equal(baselineRisk.linkedReports90dCount, 0);
  assert.equal(baselineRisk.linkedReports90dRawCount, 0);
  assert.equal(baselineRisk.communityScore, 0);

  const reports: MangroveReport[] = [
    // high (1.5) * verified (1.0) = 1.5
    makeReport({
      id: 'r-high-verified',
      issueType: 'oil_sheen',
      status: 'open',
      verificationStatus: 'verified',
      createdAt: '2026-12-10T10:00:00.000Z',
      assessment: {
        issue: 'Oil sheen',
        severity: 'high',
        summary: 'Oil sheen.',
        suggestedAction: 'Alert.',
      },
    }),
    // medium (1.0) * default unverified (0.7) = 0.7 (responding reports still count!)
    makeReport({
      id: 'r-med-responding',
      issueType: 'litter',
      status: 'responding',
      createdAt: '2026-11-15T10:00:00.000Z',
      assessment: {
        issue: 'Litter',
        severity: 'medium',
        summary: 'Litter.',
        suggestedAction: 'Clean.',
      },
    }),
    // low (0.5) * verified (1.0) = 0.5
    makeReport({
      id: 'r-low-verified',
      issueType: 'vehicle_tracks',
      verificationStatus: 'verified',
      createdAt: '2026-11-01T10:00:00.000Z',
      assessment: {
        issue: 'Tracks',
        severity: 'low',
        summary: 'Tracks.',
        suggestedAction: 'Monitor.',
      },
    }),
    // cleared -> excluded (0)
    makeReport({
      id: 'r-cleared',
      issueType: 'oil_sheen',
      status: 'cleared',
      verificationStatus: 'verified',
      clearedBy: 'Admin',
      clearedAt: '2026-12-12T10:00:00.000Z',
      clearNote: 'Cleaned up.',
      createdAt: '2026-12-11T10:00:00.000Z',
      assessment: {
        issue: 'Oil sheen',
        severity: 'high',
        summary: 'Oil sheen.',
        suggestedAction: 'Cleaned.',
      },
    }),
    // false_alarm -> excluded (0)
    makeReport({
      id: 'r-false-alarm',
      issueType: 'oil_sheen',
      verificationStatus: 'false_alarm',
      createdAt: '2026-12-11T10:00:00.000Z',
      assessment: {
        issue: 'Oil sheen',
        severity: 'high',
        summary: 'False sighting.',
        suggestedAction: 'Dismiss.',
      },
    }),
    // healthy_regrowth -> excluded (0)
    makeReport({
      id: 'r-healthy',
      issueType: 'healthy_regrowth',
      verificationStatus: 'verified',
      createdAt: '2026-12-12T10:00:00.000Z',
      assessment: {
        issue: 'Healthy regrowth',
        severity: 'high',
        summary: 'Healthy shoots.',
        suggestedAction: 'Leave undisturbed.',
      },
    }),
    // stale (>90 days) -> excluded (0)
    makeReport({
      id: 'r-old',
      issueType: 'litter',
      verificationStatus: 'verified',
      createdAt: '2026-01-10T10:00:00.000Z',
    }),
  ];

  // Expected weighted sum = 1.5 + 0.7 + 0.5 = 2.7 -> communityScore = round(2.7 * 25) = 68
  const weightedCount = countRecentLinkedReports('mirfa-lagoon', reports, now);
  assert.equal(weightedCount, 2.7);

  const updatedRisk = computeZoneRisk(mirfa, reports, now);
  assert.equal(updatedRisk.linkedReports90dCount, 2.7);
  assert.equal(updatedRisk.linkedReports90dRawCount, 3);
  assert.equal(updatedRisk.communityScore, 68);
  assert.ok(updatedRisk.totalScore > baselineRisk.totalScore);
  assert.ok(updatedRisk.totalScore >= 0 && updatedRisk.totalScore <= 100);
});

test('buildZoneRanking and getTopRiskFactors sort zones and risk drivers correctly', () => {
  const now = Date.parse('2026-12-15T12:00:00.000Z');
  const ranking = buildZoneRanking(TEST_ZONES, [], now);
  assert.equal(ranking.length, 6);
  for (let i = 1; i < ranking.length; i += 1) {
    assert.ok(ranking[i - 1].risk.totalScore >= ranking[i].risk.totalScore);
  }

  const top = ranking[0];
  const topFactors = getTopRiskFactors(top.risk, 2);
  assert.equal(topFactors.length, 2);
  assert.ok(topFactors[0].weightedPoints >= topFactors[1].weightedPoints);

  const explanation = buildZoneFallbackExplanation(top.zone, top.risk, 'en');
  assert.ok(explanation.includes(String(top.risk.totalScore)));
  assert.ok(explanation.includes(top.risk.latestDate));

  const arExplanation = buildZoneFallbackExplanation(top.zone, top.risk, 'ar');
  assert.ok(arExplanation.includes(`\u2066\u200E${top.risk.latestDate}\u200E\u2069`));
  assert.ok(arExplanation.includes(`\u2066\u200E${top.risk.totalScore}\u200E\u2069`));
  assert.doesNotMatch(arExplanation, /[\u0660-\u0669\u06F0-\u06F9]/);
});

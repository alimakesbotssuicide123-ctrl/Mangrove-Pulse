import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackAssessment,
  normalizeAiAssessment,
  parseStrictAiJson,
} from './aiSchema.ts';

test('parseStrictAiJson parses valid JSON with strict severity enum', () => {
  const input = JSON.stringify({
    issue: 'Plastic bottles near roots',
    severity: 'medium',
    summary: 'Several bottles are trapped along the mangrove shoreline.',
    suggestedAction: 'Collect reachable litter safely and share coordinates.',
  });

  const parsed = parseStrictAiJson(input, 'litter', 'en');
  assert.deepEqual(parsed, {
    issue: 'Plastic bottles near roots',
    severity: 'medium',
    summary: 'Several bottles are trapped along the mangrove shoreline.',
    suggestedAction: 'Collect reachable litter safely and share coordinates.',
  });
});

test('parseStrictAiJson strips markdown fences and normalizes uppercase severity', () => {
  const input = '```json\n{"issue":"Oil sheen","severity":"HIGH","summary":"Dark film on water.","suggestedAction":"Notify responders."}\n```';
  const parsed = parseStrictAiJson(input, 'oil_sheen', 'en');
  assert.equal(parsed?.severity, 'high');
  assert.equal(parsed?.issue, 'Oil sheen');
});

test('normalizeAiAssessment returns null when required fields are empty', () => {
  assert.equal(normalizeAiAssessment({ issue: 'x', severity: 'low' }, 'fallback'), null);
  assert.equal(normalizeAiAssessment(null, 'fallback'), null);
});

test('buildFallbackAssessment returns localized Arabic fallback with note appended', () => {
  const fallback = buildFallbackAssessment('vehicle_tracks', 'قرب الشاطئ', 'ar');
  assert.equal(fallback.severity, 'medium');
  assert.ok(fallback.issue.length > 0);
  assert.ok(fallback.summary.includes('قرب الشاطئ'));
  assert.ok(fallback.suggestedAction.length > 0);
});

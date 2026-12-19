import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASSESSMENT_TOKEN_TTL_MS,
  TOKEN_TTL_MS,
  createIpRateLimiter,
  hashNoteText,
  hashPassword,
  signAssessmentToken,
  signAuthToken,
  verifyAssessmentToken,
  verifyAuthToken,
  verifyPassword,
} from './auth.ts';

test('hashPassword and verifyPassword use unique salts and verify accurately', async () => {
  const { salt, hash } = await hashPassword('coastal-secret-99');
  assert.ok(salt.length >= 16);
  assert.ok(hash.length >= 64);

  assert.equal(await verifyPassword('coastal-secret-99', salt, hash), true);
  assert.equal(await verifyPassword('wrong-password', salt, hash), false);
  assert.equal(await verifyPassword('', salt, hash), false);
});

test('signAuthToken and verifyAuthToken enforce HMAC signature, tokenVersion, and 12h max expiry', () => {
  const secret = 'test-signing-secret-123';
  const now = Date.parse('2026-12-15T10:00:00.000Z');
  const token = signAuthToken(
    { id: 'staff-1', username: 'ranger', role: 'staff', tokenVersion: 3 },
    secret,
    now
  );

  const valid = verifyAuthToken(token, secret, now + 60_000);
  assert.ok(valid);
  assert.equal(valid.sub, 'staff-1');
  assert.equal(valid.role, 'staff');
  assert.equal(valid.tv, 3);
  assert.ok(valid.sid.length > 0);

  const secondToken = signAuthToken(
    { id: 'staff-1', username: 'ranger', role: 'staff', tokenVersion: 3 },
    secret,
    now
  );
  const secondValid = verifyAuthToken(secondToken, secret, now + 60_000);
  assert.ok(secondValid);
  assert.notEqual(secondValid.sid, valid.sid);

  // Tampered token rejected
  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(verifyAuthToken(tampered, secret, now + 60_000), null);

  // Wrong secret rejected
  assert.equal(verifyAuthToken(token, 'other-secret', now + 60_000), null);

  // Expired after 12h rejected
  assert.equal(verifyAuthToken(token, secret, now + TOKEN_TTL_MS + 1), null);

  // Requesting TTL above 12h is clamped to TOKEN_TTL_MS
  const clamped = signAuthToken(
    { id: 'staff-1', username: 'ranger', role: 'staff' },
    secret,
    now,
    TOKEN_TTL_MS * 10
  );
  const clampedPayload = verifyAuthToken(clamped, secret, now + 1000);
  assert.ok(clampedPayload);
  assert.equal(clampedPayload.exp - clampedPayload.iat, TOKEN_TTL_MS);
  assert.equal(verifyAuthToken(clamped, secret, now + TOKEN_TTL_MS + 1), null);

  // Future iat rejected
  assert.equal(verifyAuthToken(token, secret, now - 120_000), null);
});

test('signAssessmentToken and verifyAssessmentToken bind to issueType, photoHash, noteHash, domain, and expiry', () => {
  const secret = 'assessment-signing-secret-abc';
  const now = Date.parse('2026-12-15T10:00:00.000Z');
  const noteHash = hashNoteText('Plastic near boardwalk');
  const alteredNoteHash = hashNoteText('Different note text');
  const assessment = {
    issue: 'Plastic debris',
    severity: 'medium' as const,
    summary: 'Plastic bottles scattered near roots.',
    suggestedAction: 'Document and remove safely.',
  };

  const token = signAssessmentToken(
    { issueType: 'litter', photoHash: 'sha256-photo-a', noteHash, assessment },
    secret,
    now
  );

  // Valid round-trip
  const verified = verifyAssessmentToken(
    token,
    secret,
    { issueType: 'litter', photoHash: 'sha256-photo-a', noteHash },
    now + 10_000
  );
  assert.deepEqual(verified, assessment);

  // Wrong photo hash rejected
  assert.equal(
    verifyAssessmentToken(
      token,
      secret,
      { issueType: 'litter', photoHash: 'sha256-photo-b', noteHash },
      now + 10_000
    ),
    null
  );

  // Modified note hash rejected
  assert.equal(
    verifyAssessmentToken(
      token,
      secret,
      { issueType: 'litter', photoHash: 'sha256-photo-a', noteHash: alteredNoteHash },
      now + 10_000
    ),
    null
  );

  // Wrong issueType rejected
  assert.equal(
    verifyAssessmentToken(
      token,
      secret,
      { issueType: 'oil_sheen', photoHash: 'sha256-photo-a', noteHash },
      now + 10_000
    ),
    null
  );

  // Expired token rejected
  assert.equal(
    verifyAssessmentToken(
      token,
      secret,
      { issueType: 'litter', photoHash: 'sha256-photo-a', noteHash },
      now + ASSESSMENT_TOKEN_TTL_MS + 1
    ),
    null
  );

  // Auth token cannot be accepted as assessment token (domain separation)
  const authToken = signAuthToken(
    { id: 'staff-1', username: 'ranger', role: 'staff' },
    secret,
    now
  );
  assert.equal(
    verifyAssessmentToken(
      authToken,
      secret,
      { issueType: 'litter', photoHash: 'sha256-photo-a', noteHash },
      now + 1000
    ),
    null
  );
});

test('createIpRateLimiter enforces limits per IP and prunes old keys when bounded', () => {
  const limiter = createIpRateLimiter(5, 10 * 60 * 1000, 3);
  const t0 = 1_700_000_000_000;

  for (let i = 0; i < 5; i += 1) {
    const res = limiter.checkAndRecord('1.2.3.4', t0 + i * 1000);
    assert.equal(res.allowed, true);
  }

  // 6th request within 10 minutes blocked
  const blocked = limiter.checkAndRecord('1.2.3.4', t0 + 10_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);

  // Different IP is still allowed
  assert.equal(limiter.checkAndRecord('5.6.7.8', t0 + 10_000).allowed, true);

  // Adding more distinct keys than maxTrackedKeys does not throw
  assert.equal(limiter.checkAndRecord('9.9.9.1', t0 + 10_000).allowed, true);
  assert.equal(limiter.checkAndRecord('9.9.9.2', t0 + 10_000).allowed, true);

  // After 10 minutes + 1ms, window resets
  assert.equal(limiter.checkAndRecord('1.2.3.4', t0 + 10 * 60 * 1000 + 1).allowed, true);
});

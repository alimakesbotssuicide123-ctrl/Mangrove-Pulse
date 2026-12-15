import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOKEN_TTL_MS,
  createIpRateLimiter,
  hashPassword,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
} from './auth.ts';

test('hashPassword and verifyPassword use unique salts and verify accurately', async () => {
  const { salt, hash } = await hashPassword('coastal-secret-99');
  assert.ok(salt.length >= 16);
  assert.ok(hash.length >= 64);

  assert.equal(await verifyPassword('coastal-secret-99', salt, hash), true);
  assert.equal(await verifyPassword('wrong-password', salt, hash), false);
});

test('signAuthToken and verifyAuthToken enforce HMAC signature and 12h expiry', () => {
  const secret = 'test-signing-secret-123';
  const now = Date.parse('2026-12-15T10:00:00.000Z');
  const token = signAuthToken(
    { id: 'staff-1', username: 'ranger', role: 'staff' },
    secret,
    now
  );

  const valid = verifyAuthToken(token, secret, now + 60_000);
  assert.ok(valid);
  assert.equal(valid.sub, 'staff-1');
  assert.equal(valid.role, 'staff');
  assert.ok(valid.sid.length > 0);

  const secondToken = signAuthToken(
    { id: 'staff-1', username: 'ranger', role: 'staff' },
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
});

test('createIpRateLimiter enforces 5 requests per IP per 10 minutes', () => {
  const limiter = createIpRateLimiter(5, 10 * 60 * 1000);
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

  // After 10 minutes + 1ms, window resets
  assert.equal(limiter.checkAndRecord('1.2.3.4', t0 + 10 * 60 * 1000 + 1).allowed, true);
});

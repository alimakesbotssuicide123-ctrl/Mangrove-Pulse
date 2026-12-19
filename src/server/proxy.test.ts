import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../../server.ts';
import {
  parseTrustProxySetting,
  TrustProxyConfigError,
} from './proxyConfig.ts';

function startServer(app: Awaited<ReturnType<typeof createApp>>['app']) {
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        throw new Error('Unexpected server address');
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function closeServer(server: http.Server) {
  return new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('parseTrustProxySetting defaults to false and validates booleans, hops, IPs, CIDRs, and keywords', () => {
  assert.equal(parseTrustProxySetting(undefined), false);
  assert.equal(parseTrustProxySetting(''), false);
  assert.equal(parseTrustProxySetting('   '), false);
  assert.equal(parseTrustProxySetting('false'), false);
  assert.equal(parseTrustProxySetting('FALSE'), false);
  assert.equal(parseTrustProxySetting('0'), false);
  assert.equal(parseTrustProxySetting('true'), true);
  assert.equal(parseTrustProxySetting('TRUE'), true);
  assert.equal(parseTrustProxySetting('1'), 1);
  assert.equal(parseTrustProxySetting('2'), 2);
  assert.deepEqual(parseTrustProxySetting('loopback'), ['loopback']);
  assert.deepEqual(parseTrustProxySetting('Loopback, 10.0.0.0/8, 127.0.0.1'), [
    'loopback',
    '10.0.0.0/8',
    '127.0.0.1',
  ]);
  assert.deepEqual(parseTrustProxySetting('::1, 2001:db8::/32, linklocal'), [
    '::1',
    '2001:db8::/32',
    'linklocal',
  ]);

  const invalidValues = [
    'invalid',
    '-1',
    '1.5',
    '999.999.1.1',
    '10.0.0.0/33',
    '2001:db8::/129',
    '10.0.0.0/abc',
    '10.0.0.0/8/16',
    '127.0.0.1,',
    ',127.0.0.1',
  ];
  for (const bad of invalidValues) {
    assert.throws(
      () => parseTrustProxySetting(bad),
      TrustProxyConfigError,
      `Expected invalid TRUST_PROXY value "${bad}" to throw`
    );
  }
});

test('TRUST_PROXY defaults to untrusted (forged X-Forwarded-For cannot bypass rate limiting)', async () => {
  const dataDir = makeTempDir('mangrove-proxy-default-');
  try {
    const { app } = await createApp({
      dataDir,
      skipVite: true,
      failedLoginDelayMs: 0,
      loginRateLimit: { maxRequests: 2, windowMs: 60_000 },
      env: {
        NODE_ENV: 'test',
        ADMIN_USERNAME: 'admin',
        ADMIN_PASSWORD: 'StrongPassword!123',
        TOKEN_SECRET: 'test-secret-0123456789abcdef0123456789abcdef',
      },
    });
    const { server, baseUrl } = await startServer(app);
    try {
      const attempt = (xff: string) =>
        fetch(`${baseUrl}/api/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': xff,
          },
          body: JSON.stringify({ username: 'admin', password: 'wrong' }),
        });

      const r1 = await attempt('198.51.100.1');
      const r2 = await attempt('198.51.100.2');
      const r3 = await attempt('198.51.100.3');
      assert.equal(r1.status, 401);
      assert.equal(r2.status, 401);
      // Must be rate-limited even though X-Forwarded-For changed on every request
      assert.equal(r3.status, 429);
    } finally {
      await closeServer(server);
    }
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('TRUST_PROXY=1 separates distinct clients and resists leftmost spoofed X-Forwarded-For entries', async () => {
  const dataDir = makeTempDir('mangrove-proxy-hop-');
  try {
    const { app } = await createApp({
      dataDir,
      skipVite: true,
      failedLoginDelayMs: 0,
      loginRateLimit: { maxRequests: 2, windowMs: 60_000 },
      env: {
        NODE_ENV: 'test',
        TRUST_PROXY: '1',
        ADMIN_USERNAME: 'admin',
        ADMIN_PASSWORD: 'StrongPassword!123',
        TOKEN_SECRET: 'test-secret-0123456789abcdef0123456789abcdef',
      },
    });
    const { server, baseUrl } = await startServer(app);
    try {
      const attempt = (xff: string) =>
        fetch(`${baseUrl}/api/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': xff,
          },
          body: JSON.stringify({ username: 'admin', password: 'wrong' }),
        });

      // Client A hits limit (even when spoofing different leftmost XFF entries)
      assert.equal((await attempt('10.1.1.1, 203.0.113.10')).status, 401);
      assert.equal((await attempt('10.2.2.2, 203.0.113.10')).status, 401);
      assert.equal((await attempt('10.3.3.3, 203.0.113.10')).status, 429);

      // Client B has an independent bucket
      assert.equal((await attempt('203.0.113.20')).status, 401);
    } finally {
      await closeServer(server);
    }
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('TRUST_PROXY subnet/keyword trusts configured proxy and invalid TRUST_PROXY fails startup cleanly', async () => {
  const dataDir = makeTempDir('mangrove-proxy-subnet-');
  try {
    // Valid loopback proxy keyword
    const { app } = await createApp({
      dataDir,
      skipVite: true,
      failedLoginDelayMs: 0,
      loginRateLimit: { maxRequests: 1, windowMs: 60_000 },
      env: {
        NODE_ENV: 'test',
        TRUST_PROXY: 'loopback',
        ADMIN_USERNAME: 'admin',
        ADMIN_PASSWORD: 'StrongPassword!123',
        TOKEN_SECRET: 'test-secret-0123456789abcdef0123456789abcdef',
      },
    });
    const { server, baseUrl } = await startServer(app);
    try {
      const attempt = (xff: string) =>
        fetch(`${baseUrl}/api/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': xff,
          },
          body: JSON.stringify({ username: 'admin', password: 'wrong' }),
        });

      assert.equal((await attempt('198.51.100.41')).status, 401);
      assert.equal((await attempt('198.51.100.41')).status, 429);
      assert.equal((await attempt('198.51.100.42')).status, 401);
    } finally {
      await closeServer(server);
    }

    // Non-matching CIDR allowlist must ignore X-Forwarded-For from 127.0.0.1
    const untrustedDataDir = makeTempDir('mangrove-proxy-nomatch-');
    try {
      const { app: untrustedApp } = await createApp({
        dataDir: untrustedDataDir,
        skipVite: true,
        failedLoginDelayMs: 0,
        loginRateLimit: { maxRequests: 1, windowMs: 60_000 },
        env: {
          NODE_ENV: 'test',
          TRUST_PROXY: '10.0.0.0/8',
          ADMIN_USERNAME: 'admin',
          ADMIN_PASSWORD: 'StrongPassword!123',
          TOKEN_SECRET: 'test-secret-0123456789abcdef0123456789abcdef',
        },
      });
      const { server: s2, baseUrl: url2 } = await startServer(untrustedApp);
      try {
        const attempt2 = (xff: string) =>
          fetch(`${url2}/api/login`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Forwarded-For': xff,
            },
            body: JSON.stringify({ username: 'admin', password: 'wrong' }),
          });
        assert.equal((await attempt2('198.51.100.51')).status, 401);
        assert.equal((await attempt2('198.51.100.52')).status, 429);
      } finally {
        await closeServer(s2);
      }
    } finally {
      fs.rmSync(untrustedDataDir, { recursive: true, force: true });
    }

    // Invalid TRUST_PROXY rejects startup with a descriptive error
    await assert.rejects(
      () =>
        createApp({
          dataDir,
          skipVite: true,
          env: {
            NODE_ENV: 'test',
            TRUST_PROXY: 'not-a-valid-proxy',
          },
        }),
      TrustProxyConfigError
    );
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

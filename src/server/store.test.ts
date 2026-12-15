import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../server.ts';
import {
  clearReportRecord,
  ensureAdminFromEnv,
  loadReportsFile,
  reopenReportRecord,
  sanitizeUser,
  saveReportsFile,
  toggleReportResponder,
  validateAndBuildNewReport,
} from './store.ts';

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

test('validateAndBuildNewReport rejects payloads over 1.5MB and enforces valid compressed image + fields', () => {
  const tinyJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  const valid = validateAndBuildNewReport({
    issueType: 'litter',
    photoDataUrl: tinyJpeg,
    note: 'Plastic near shore',
    location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
    assessment: {
      issue: 'Litter',
      severity: 'medium',
      summary: 'Plastic waste near roots.',
      suggestedAction: 'Remove carefully.',
    },
    usedFallback: false,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.report.status, 'open');
    assert.deepEqual(valid.report.responders, []);
    assert.equal(valid.report.zoneId, 'mirfa-lagoon');
  }

  const oversizedBase64 = 'A'.repeat(1_600_000);
  const tooLarge = validateAndBuildNewReport({
    issueType: 'litter',
    photoDataUrl: `data:image/jpeg;base64,${oversizedBase64}`,
    note: '',
    location: { label: 'Mirfa Lagoon' },
    assessment: {
      issue: 'Litter',
      severity: 'medium',
      summary: 'Waste.',
      suggestedAction: 'Clean.',
    },
  });
  assert.equal(tooLarge.ok, false);
  if (!tooLarge.ok) {
    assert.equal(tooLarge.statusCode, 413);
  }
});

test('respond, clear, and reopen transitions update report status cleanly', () => {
  const built = validateAndBuildNewReport({
    issueType: 'oil_sheen',
    photoDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    note: 'Oil spotted',
    location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
    assessment: {
      issue: 'Oil Sheen',
      severity: 'high',
      summary: 'Sheen near roots.',
      suggestedAction: 'Alert team.',
    },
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

test('end-to-end API routes enforce RBAC, persistence, rate limits, staff management, and demo mode', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-pulse-test-'));
  const { app } = await createApp({
    dataDir: tmpDir,
    skipVite: true,
    failedLoginDelayMs: 10,
    env: {
      ADMIN_USERNAME: 'chief_admin',
      ADMIN_PASSWORD: 'admin-password-123',
      TOKEN_SECRET: 'integration-secret-token-xyz',
    },
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Public GET /api/reports works
    const initialRes = await fetch(`${baseUrl}/api/reports`);
    assert.equal(initialRes.status, 200);
    const initialData = (await initialRes.json()) as { reports: unknown[] };
    assert.equal(initialData.reports.length, 0);

    // 2. Public cannot access staff, admin, or simulated demo routes
    assert.equal(
      (await fetch(`${baseUrl}/api/staff`)).status,
      401
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/demo/mode`)).status,
      401
    );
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
    assert.equal(
      (await fetch(`${baseUrl}/api/demo/zones`)).status,
      401
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/demo/load`, { method: 'POST' })).status,
      401
    );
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

    // 4. Admin login succeeds, returns demoEnabled: false by default, and no password fields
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

    // 4b. When Demo Data is OFF, even admin gets 403 on demo endpoints
    const authMeOff = (await (
      await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${adminLogin.token}` },
      })
    ).json()) as { demoEnabled: boolean };
    assert.equal(authMeOff.demoEnabled, false);

    assert.equal(
      (
        await fetch(`${baseUrl}/api/demo/zones`, {
          headers: { Authorization: `Bearer ${adminLogin.token}` },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/demo/load`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminLogin.token}` },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/explain-zone`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminLogin.token}`,
          },
          body: JSON.stringify({ zoneName: 'Mirfa', metrics: {} }),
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
    assert.equal(staffCreated.user.role, 'staff');
    assert.equal(staffCreated.user.active, true);

    // 6. Staff login succeeds, and staff passes staff checks but NOT admin checks (403)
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

    const staffBlockedAdmin = await fetch(`${baseUrl}/api/staff`, {
      headers: { Authorization: `Bearer ${staffLogin.token}` },
    });
    assert.equal(staffBlockedAdmin.status, 403);

    const staffBlockedDemoMode = await fetch(`${baseUrl}/api/demo/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffLogin.token}`,
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(staffBlockedDemoMode.status, 403);

    const staffBlockedDemo = await fetch(`${baseUrl}/api/demo/load`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${staffLogin.token}` },
    });
    assert.equal(staffBlockedDemo.status, 403);

    const staffBlockedDemoZones = await fetch(`${baseUrl}/api/demo/zones`, {
      headers: { Authorization: `Bearer ${staffLogin.token}` },
    });
    assert.equal(staffBlockedDemoZones.status, 403);

    const staffBlockedExplainZone = await fetch(`${baseUrl}/api/explain-zone`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffLogin.token}`,
      },
      body: JSON.stringify({ zoneName: 'Mirfa', metrics: {} }),
    });
    assert.equal(staffBlockedExplainZone.status, 403);

    // 7. Public submits a report and rate limiter caps at 5 per 10 mins
    const reportPayload = {
      issueType: 'litter',
      photoDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      note: 'Nets on shore',
      location: { label: 'Mirfa Lagoon', lat: 24.104, lng: 53.486 },
      assessment: {
        issue: 'Coastal Litter',
        severity: 'medium',
        summary: 'Plastic waste spotted.',
        suggestedAction: 'Clear safely.',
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
      if (i === 0) {
        const created = (await postRes.json()) as { report: { id: string } };
        createdReportId = created.report.id;
      }
    }

    const sixthRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reportPayload),
    });
    assert.equal(sixthRes.status, 429);

    // 8. Staff responds, verifies, clears, and reopens report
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

    const reopenRes = await fetch(`${baseUrl}/api/reports/${createdReportId}/reopen`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${staffLogin.token}` },
    });
    assert.equal(reopenRes.status, 200);
    const reopened = (await reopenRes.json()) as { report: { status: string } };
    assert.equal(reopened.report.status, 'open');

    // 9. Admin switches Demo Data ON, accesses simulated zones, and loads sample reports
    const toggleOnRes = await fetch(`${baseUrl}/api/demo/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminLogin.token}`,
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(toggleOnRes.status, 200);
    assert.equal(((await toggleOnRes.json()) as { enabled: boolean }).enabled, true);

    const authMeOn = (await (
      await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${adminLogin.token}` },
      })
    ).json()) as { demoEnabled: boolean };
    assert.equal(authMeOn.demoEnabled, true);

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
    const loadedDemo = (await demoLoadRes.json()) as { reports: unknown[] };
    assert.equal(loadedDemo.reports.length, 10);

    // Public and staff GET /api/reports must NOT receive demo sample reports
    const publicReportsWhileDemoLoaded = (await (
      await fetch(`${baseUrl}/api/reports`)
    ).json()) as { reports: unknown[] };
    assert.equal(publicReportsWhileDemoLoaded.reports.length, 5);

    const staffReportsWhileDemoLoaded = (await (
      await fetch(`${baseUrl}/api/reports`, {
        headers: { Authorization: `Bearer ${staffLogin.token}` },
      })
    ).json()) as { reports: unknown[] };
    assert.equal(staffReportsWhileDemoLoaded.reports.length, 5);

    // Admin with Demo Data ON DOES receive sample reports alongside real reports
    const adminReportsWhileDemoLoaded = (await (
      await fetch(`${baseUrl}/api/reports`, {
        headers: { Authorization: `Bearer ${adminLogin.token}` },
      })
    ).json()) as { reports: unknown[] };
    assert.equal(adminReportsWhileDemoLoaded.reports.length, 10);

    // A fresh admin login ALWAYS defaults to Demo Data OFF even while another session is ON
    const freshAdminRes = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'chief_admin',
        password: 'admin-password-123',
      }),
    });
    assert.equal(freshAdminRes.status, 200);
    const freshAdmin = (await freshAdminRes.json()) as {
      token: string;
      demoEnabled: boolean;
    };
    assert.equal(freshAdmin.demoEnabled, false);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/demo/zones`, {
          headers: { Authorization: `Bearer ${freshAdmin.token}` },
        })
      ).status,
      403
    );

    // Switching Demo Data OFF hides zones and sample reports WITHOUT deleting them on disk
    const toggleOffRes = await fetch(`${baseUrl}/api/demo/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminLogin.token}`,
      },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(toggleOffRes.status, 200);
    assert.equal(((await toggleOffRes.json()) as { enabled: boolean }).enabled, false);

    assert.equal(
      (
        await fetch(`${baseUrl}/api/demo/zones`, {
          headers: { Authorization: `Bearer ${adminLogin.token}` },
        })
      ).status,
      403
    );
    const adminReportsWhileDemoOff = (await (
      await fetch(`${baseUrl}/api/reports`, {
        headers: { Authorization: `Bearer ${adminLogin.token}` },
      })
    ).json()) as { reports: unknown[] };
    assert.equal(adminReportsWhileDemoOff.reports.length, 5);

    // Switching back ON restores visibility of intact sample reports and allows clearing them
    await fetch(`${baseUrl}/api/demo/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminLogin.token}`,
      },
      body: JSON.stringify({ enabled: true }),
    });
    const adminReportsAfterReEnable = (await (
      await fetch(`${baseUrl}/api/reports`, {
        headers: { Authorization: `Bearer ${adminLogin.token}` },
      })
    ).json()) as { reports: unknown[] };
    assert.equal(adminReportsAfterReEnable.reports.length, 10);

    const demoClearRes = await fetch(`${baseUrl}/api/demo/clear`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminLogin.token}` },
    });
    assert.equal(demoClearRes.status, 200);
    const clearedDemo = (await demoClearRes.json()) as { reports: unknown[] };
    assert.equal(clearedDemo.reports.length, 5);

    // 10. Admin disables staff account -> staff token is rejected immediately
    const disableRes = await fetch(`${baseUrl}/api/staff/${staffCreated.user.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminLogin.token}`,
      },
      body: JSON.stringify({ active: false }),
    });
    assert.equal(disableRes.status, 200);

    const revokedStaffTry = await fetch(`${baseUrl}/api/reports/${createdReportId}/respond`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${staffLogin.token}` },
    });
    assert.equal(revokedStaffTry.status, 401);

    // Verify persisted JSON file on disk matches reports
    const diskReports = loadReportsFile(path.join(tmpDir, 'reports.json'));
    assert.equal(diskReports.length, 5);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('saveReportsFile and loadReportsFile round-trip on disk', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-disk-'));
  const filePath = path.join(tmpDir, 'reports.json');
  const built = validateAndBuildNewReport({
    issueType: 'litter',
    photoDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    note: 'Disk test',
    location: { label: 'Mirfa Lagoon' },
    assessment: {
      issue: 'Litter',
      severity: 'low',
      summary: 'Small wrapper.',
      suggestedAction: 'Pick up.',
    },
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

test('admin Demo Data ON/OFF preference persists on disk across server restarts', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangrove-demo-persist-'));
  const env = {
    ADMIN_USERNAME: 'chief_admin',
    ADMIN_PASSWORD: 'admin-password-123',
    TOKEN_SECRET: 'persist-secret-token-xyz',
  };

  let token = '';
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
      const loginRes = await fetch(`${baseUrl}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'chief_admin',
          password: 'admin-password-123',
        }),
      });
      const loginData = (await loginRes.json()) as { token: string; demoEnabled: boolean };
      assert.equal(loginData.demoEnabled, false);
      token = loginData.token;

      const onRes = await fetch(`${baseUrl}/api/demo/mode`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ enabled: true }),
      });
      assert.equal(onRes.status, 200);
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  // Recreate app against same dataDir to simulate restart / refresh persistence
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
      const meData = (await (
        await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).json()) as { demoEnabled: boolean };
      assert.equal(meData.demoEnabled, true);

      const zonesRes = await fetch(`${baseUrl}/api/demo/zones`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(zonesRes.status, 200);
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

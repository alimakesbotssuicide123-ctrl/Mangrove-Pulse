import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { MangroveReport, StoredUser } from '../types/report.ts';
import {
  normalizeReportRecord,
  type DemoSessionRecord,
} from './store.ts';

export type RevokedSessionsMap = Record<string, number>;

export interface PulseStoreMetadata {
  backend: 'json-file';
  durableForMultiInstance: boolean;
  dataDir: string;
}

export interface PulseStore {
  readonly metadata: PulseStoreMetadata;
  readonly reportsFile: string;
  readonly usersFile: string;
  readonly demoSessionsFile: string;
  readonly revokedSessionsFile: string;

  getReports(): Promise<MangroveReport[]>;
  saveReports(reports: MangroveReport[]): Promise<void>;
  mutateReports<T>(
    mutator: (current: MangroveReport[]) => Promise<{ next: MangroveReport[]; result: T }> | { next: MangroveReport[]; result: T }
  ): Promise<T>;

  getUsers(): Promise<StoredUser[]>;
  saveUsers(users: StoredUser[]): Promise<void>;
  mutateUsers<T>(
    mutator: (current: StoredUser[]) => Promise<{ next: StoredUser[]; result: T }> | { next: StoredUser[]; result: T }
  ): Promise<T>;

  getDemoSessions(): Promise<Record<string, DemoSessionRecord>>;
  saveDemoSessions(sessions: Record<string, DemoSessionRecord>, nowMs?: number): Promise<void>;
  mutateDemoSessions<T>(
    mutator: (current: Record<string, DemoSessionRecord>) => { next: Record<string, DemoSessionRecord>; result: T },
    nowMs?: number
  ): Promise<T>;

  getRevokedSessions(): Promise<RevokedSessionsMap>;
  saveRevokedSessions(revoked: RevokedSessionsMap, nowMs?: number): Promise<void>;
  mutateRevokedSessions<T>(
    mutator: (current: RevokedSessionsMap) => { next: RevokedSessionsMap; result: T },
    nowMs?: number
  ): Promise<T>;
}

function quarantineCorruptFile(filePath: string, reason: unknown): void {
  const backupPath = `${filePath}.corrupt-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  try {
    if (fs.existsSync(filePath)) {
      fs.copyFileSync(filePath, backupPath);
      console.error(
        `[Mangrove Pulse Storage] Corrupt JSON detected in ${filePath}. Backed up to ${backupPath}. Error:`,
        reason instanceof Error ? reason.message : String(reason)
      );
    }
  } catch (backupErr) {
    console.error(
      `[Mangrove Pulse Storage] Failed to back up corrupt file ${filePath}:`,
      backupErr instanceof Error ? backupErr.message : String(backupErr)
    );
  }
}

function readJsonFileStrict<T>(
  filePath: string,
  emptyValue: T,
  validator: (raw: unknown) => T | null
): T {
  if (!fs.existsSync(filePath)) {
    return emptyValue;
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  if (!raw.trim()) {
    return emptyValue;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    quarantineCorruptFile(filePath, err);
    throw new Error(`Storage file ${path.basename(filePath)} contains corrupted JSON.`);
  }
  const validated = validator(parsed);
  if (validated === null) {
    const err = new Error(`Unexpected root structure in ${path.basename(filePath)}.`);
    quarantineCorruptFile(filePath, err);
    throw err;
  }
  return validated;
}

function writeJsonFileAtomic(filePath: string, payload: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  const serialized = JSON.stringify(payload, null, 2);

  let fd: number | null = null;
  try {
    fd = fs.openSync(tempPath, 'w', 0o600);
    fs.writeFileSync(fd, serialized, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tempPath, filePath);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
    try {
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export class JsonFileStore implements PulseStore {
  readonly metadata: PulseStoreMetadata;
  readonly reportsFile: string;
  readonly usersFile: string;
  readonly demoSessionsFile: string;
  readonly revokedSessionsFile: string;

  private reportsQueue: Promise<unknown> = Promise.resolve();
  private usersQueue: Promise<unknown> = Promise.resolve();
  private demoQueue: Promise<unknown> = Promise.resolve();
  private revokedQueue: Promise<unknown> = Promise.resolve();

  constructor(dataDir: string) {
    this.metadata = {
      backend: 'json-file',
      durableForMultiInstance: false,
      dataDir,
    };
    this.reportsFile = path.join(dataDir, 'reports.json');
    this.usersFile = path.join(dataDir, 'users.json');
    this.demoSessionsFile = path.join(dataDir, 'demo-sessions.json');
    this.revokedSessionsFile = path.join(dataDir, 'revoked-sessions.json');
  }

  private enqueue<T>(queueKey: 'reports' | 'users' | 'demo' | 'revoked', task: () => Promise<T>): Promise<T> {
    const prop =
      queueKey === 'reports'
        ? 'reportsQueue'
        : queueKey === 'users'
        ? 'usersQueue'
        : queueKey === 'demo'
        ? 'demoQueue'
        : 'revokedQueue';

    const next = this[prop].then(task, task);
    this[prop] = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private readReportsSync(): MangroveReport[] {
    return readJsonFileStrict<MangroveReport[]>(this.reportsFile, [], (raw) =>
      Array.isArray(raw) ? raw.map((item) => normalizeReportRecord(item as MangroveReport)) : null
    );
  }

  private readUsersSync(): StoredUser[] {
    return readJsonFileStrict<StoredUser[]>(this.usersFile, [], (raw) => {
      if (!Array.isArray(raw)) return null;
      return raw.filter(
        (u): u is StoredUser =>
          Boolean(u) &&
          typeof u === 'object' &&
          typeof (u as Partial<StoredUser>).id === 'string' &&
          typeof (u as Partial<StoredUser>).username === 'string' &&
          typeof (u as Partial<StoredUser>).displayName === 'string' &&
          ((u as Partial<StoredUser>).role === 'staff' || (u as Partial<StoredUser>).role === 'admin') &&
          typeof (u as Partial<StoredUser>).passwordHash === 'string' &&
          typeof (u as Partial<StoredUser>).salt === 'string' &&
          typeof (u as Partial<StoredUser>).active === 'boolean' &&
          typeof (u as Partial<StoredUser>).createdAt === 'string'
      );
    });
  }

  private readDemoSessionsSync(nowMs: number = Date.now()): Record<string, DemoSessionRecord> {
    return readJsonFileStrict<Record<string, DemoSessionRecord>>(this.demoSessionsFile, {}, (raw) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      const out: Record<string, DemoSessionRecord> = {};
      for (const [sid, value] of Object.entries(raw as Record<string, unknown>)) {
        if (
          sid &&
          value &&
          typeof value === 'object' &&
          typeof (value as Partial<DemoSessionRecord>).demoEnabled === 'boolean' &&
          typeof (value as Partial<DemoSessionRecord>).exp === 'number' &&
          (value as Partial<DemoSessionRecord>).exp! > nowMs
        ) {
          out[sid] = {
            demoEnabled: Boolean((value as Partial<DemoSessionRecord>).demoEnabled),
            exp: Number((value as Partial<DemoSessionRecord>).exp),
          };
        }
      }
      return out;
    });
  }

  private readRevokedSessionsSync(nowMs: number = Date.now()): RevokedSessionsMap {
    return readJsonFileStrict<RevokedSessionsMap>(this.revokedSessionsFile, {}, (raw) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      const out: RevokedSessionsMap = {};
      for (const [sid, exp] of Object.entries(raw as Record<string, unknown>)) {
        if (sid && typeof exp === 'number' && Number.isFinite(exp) && exp > nowMs) {
          out[sid] = exp;
        }
      }
      return out;
    });
  }

  async getReports(): Promise<MangroveReport[]> {
    return this.enqueue('reports', async () => this.readReportsSync());
  }

  async saveReports(reports: MangroveReport[]): Promise<void> {
    await this.enqueue('reports', async () => {
      writeJsonFileAtomic(this.reportsFile, reports.map(normalizeReportRecord));
    });
  }

  async mutateReports<T>(
    mutator: (current: MangroveReport[]) => Promise<{ next: MangroveReport[]; result: T }> | { next: MangroveReport[]; result: T }
  ): Promise<T> {
    return this.enqueue('reports', async () => {
      const current = this.readReportsSync();
      const { next, result } = await mutator(current);
      writeJsonFileAtomic(this.reportsFile, next.map(normalizeReportRecord));
      return result;
    });
  }

  async getUsers(): Promise<StoredUser[]> {
    return this.enqueue('users', async () => this.readUsersSync());
  }

  async saveUsers(users: StoredUser[]): Promise<void> {
    await this.enqueue('users', async () => {
      writeJsonFileAtomic(this.usersFile, users);
    });
  }

  async mutateUsers<T>(
    mutator: (current: StoredUser[]) => Promise<{ next: StoredUser[]; result: T }> | { next: StoredUser[]; result: T }
  ): Promise<T> {
    return this.enqueue('users', async () => {
      const current = this.readUsersSync();
      const { next, result } = await mutator(current);
      writeJsonFileAtomic(this.usersFile, next);
      return result;
    });
  }

  async getDemoSessions(): Promise<Record<string, DemoSessionRecord>> {
    return this.enqueue('demo', async () => this.readDemoSessionsSync());
  }

  async saveDemoSessions(sessions: Record<string, DemoSessionRecord>, nowMs: number = Date.now()): Promise<void> {
    await this.enqueue('demo', async () => {
      const pruned: Record<string, DemoSessionRecord> = {};
      for (const [sid, rec] of Object.entries(sessions)) {
        if (rec.demoEnabled && rec.exp > nowMs) {
          pruned[sid] = rec;
        }
      }
      writeJsonFileAtomic(this.demoSessionsFile, pruned);
    });
  }

  async mutateDemoSessions<T>(
    mutator: (current: Record<string, DemoSessionRecord>) => { next: Record<string, DemoSessionRecord>; result: T },
    nowMs: number = Date.now()
  ): Promise<T> {
    return this.enqueue('demo', async () => {
      const current = this.readDemoSessionsSync(nowMs);
      const { next, result } = mutator(current);
      const pruned: Record<string, DemoSessionRecord> = {};
      for (const [sid, rec] of Object.entries(next)) {
        if (rec.demoEnabled && rec.exp > nowMs) {
          pruned[sid] = rec;
        }
      }
      writeJsonFileAtomic(this.demoSessionsFile, pruned);
      return result;
    });
  }

  async getRevokedSessions(): Promise<RevokedSessionsMap> {
    return this.enqueue('revoked', async () => this.readRevokedSessionsSync());
  }

  async saveRevokedSessions(revoked: RevokedSessionsMap, nowMs: number = Date.now()): Promise<void> {
    await this.enqueue('revoked', async () => {
      const pruned: RevokedSessionsMap = {};
      for (const [sid, exp] of Object.entries(revoked)) {
        if (sid && typeof exp === 'number' && Number.isFinite(exp) && exp > nowMs) {
          pruned[sid] = exp;
        }
      }
      writeJsonFileAtomic(this.revokedSessionsFile, pruned);
    });
  }

  async mutateRevokedSessions<T>(
    mutator: (current: RevokedSessionsMap) => { next: RevokedSessionsMap; result: T },
    nowMs: number = Date.now()
  ): Promise<T> {
    return this.enqueue('revoked', async () => {
      const current = this.readRevokedSessionsSync(nowMs);
      const { next, result } = mutator(current);
      const pruned: RevokedSessionsMap = {};
      for (const [sid, exp] of Object.entries(next)) {
        if (sid && typeof exp === 'number' && Number.isFinite(exp) && exp > nowMs) {
          pruned[sid] = exp;
        }
      }
      writeJsonFileAtomic(this.revokedSessionsFile, pruned);
      return result;
    });
  }
}

export function createPulseStore(
  dataDir: string,
  env: Record<string, string | undefined> = process.env
): PulseStore {
  const configured = (env.STORAGE_BACKEND ?? 'json').trim().toLowerCase();
  if (configured === '' || configured === 'json' || configured === 'json-file') {
    const resolvedDir = env.DATA_DIR?.trim() ? path.resolve(env.DATA_DIR.trim()) : dataDir;
    return new JsonFileStore(resolvedDir);
  }
  throw new Error(
    `Unsupported or unconfigured STORAGE_BACKEND "${configured}". Only "json" (local development/single-node) is currently installed. Configure a database adapter (see DEPLOYMENT.md) before enabling an external backend.`
  );
}

import type { BackupOverview } from '@books/shared';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import { DEMO_PASSWORD, demoEmail } from './helpers/live-env.js';
import { readyTestApp } from './helpers/test-app.js';
import { env } from '../../src/config/env.js';
import type { BackupSettings } from '../../src/modules/backups/backups.service.js';

/** T-6001: the admin portal's backups page, with the real queue, worker, pg_dump and files. */
let settings: BackupSettings | null = null;
vi.mock('../../src/modules/backups/backups.settings.js', () => ({ backupSettings: () => settings }));

const { buildApp } = await import('../../src/app.js');
const { startBackupWorker } = await import('../../src/jobs/workers/backup.worker.js');
const { BACKUP_SCHEDULER_ID, backupQueue, redisConnection } = await import('../../src/jobs/queues.js');

const app = buildApp();
let work: string;
let worker: ReturnType<typeof startBackupWorker> = null;
let admin: string;

const signIn = async (slug: string) => (await request(app.server).post('/api/v1/auth/login').send({ email: demoEmail(slug), password: DEMO_PASSWORD })).body.accessToken as string;
const call = (method: 'get' | 'post', path: string, token: string) => request(app.server)[method](`/api/v1/platform/backups${path}`).set('Authorization', `Bearer ${token}`);
const reasonOf = (res: request.Response): string => res.body.error.reason;

async function settled(): Promise<BackupOverview> {
  for (let i = 0; i < 200; i += 1) {
    const now = (await call('get', '', admin)).body as BackupOverview;
    if (!now.running && !now.backups.some((b) => b.checking)) return now;
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new Error('The backup did not end.');
}

beforeAll(async () => {
  await readyTestApp(app);
  await redisConnection.del('backups:last-run', 'backups:checks');
  work = await mkdtemp(join(tmpdir(), 'books-backup-admin-'));
  await mkdir(join(work, 'storage'));
  await writeFile(join(work, 'storage', 'bill.pdf'), 'a bill');
  admin = await signIn('platform-admin');
});

afterAll(async () => {
  await worker?.close();
  await backupQueue.removeJobScheduler(BACKUP_SCHEDULER_ID);
  await redisConnection.del('backups:last-run', 'backups:checks');
  await app.close();
  await rm(work, { recursive: true, force: true });
});

it('says backups are off and refuses to start one', async () => {
  const res = await call('get', '', admin);
  expect([res.status, res.body.on, res.body.backups]).toEqual([200, false, []]);
  expect(reasonOf(await call('post', '', admin))).toBe('BACKUP_OFF');
});

it('makes a backup on request, checks it, and shows a damaged one as such', async () => {
  settings = { dir: join(work, 'backups'), key: 'a-long-test-secret-that-is-not-real-0002', keep: 3, databaseUrl: env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL, storageRoot: join(work, 'storage'), pgBin: env.PG_BIN_PATH };
  worker = startBackupWorker();
  const [first, second] = await Promise.all([call('post', '', admin), call('post', '', admin)]);
  expect([first.status, second.status]).toEqual([202, 202]);
  let now = await settled();
  expect(now.lastRun).toMatchObject({ startedBy: 'person', problem: null });
  expect(now.nextRunAt).toMatch(/T20:00:00/);
  expect(now.backups).toHaveLength(1);
  const { name, bytes, lastCheck } = now.backups[0]!;
  expect(bytes).toBeGreaterThan(1000);
  expect(lastCheck).toBeNull();

  expect((await call('post', `/${name}/check`, admin)).status).toBe(202);
  now = await settled();
  expect(now.backups[0]!.lastCheck).toMatchObject({ problem: null });

  await writeFile(join(settings.dir, 'books-20260101-000000.bkp'), 'not a backup');
  await call('post', '/books-20260101-000000.bkp/check', admin);
  now = await settled();
  expect(now.backups.map((b) => b.lastCheck?.problem)).toEqual([null, 'unreadable']);
  expect(JSON.stringify(now)).not.toContain(work);
}, 60_000);

it('refuses a file that is not there or not a backup', async () => {
  expect(reasonOf(await call('post', '/books-20250101-000000.bkp/check', admin))).toBe('BACKUP_NOT_FOUND');
  expect((await call('post', `/${encodeURIComponent('../../etc/passwd')}/check`, admin)).status).toBeGreaterThanOrEqual(400);
});

it('shows why a backup failed and keeps the older ones', async () => {
  const before = await readdir(settings!.dir);
  settings!.pgBin = join(work, 'nowhere');
  await call('post', '', admin);
  const now = await settled();
  expect(now.lastRun?.problem).toBe('tools_missing');
  expect(await readdir(settings!.dir)).toEqual(before);
}, 60_000);

it('is for the platform only', async () => {
  const partner = await signIn('partner-admin');
  expect((await call('get', '', partner)).status).toBe(403);
});

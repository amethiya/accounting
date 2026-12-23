import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// First, before anything that reads src/config/env.ts: see helpers/live-env.ts's doc comment.
import './helpers/live-env.js';
import { env } from '../../src/config/env.js';
import { checkBackup, listBackups, restoreBackup, runBackup } from '../../src/modules/backups/backups.service.js';
import type { BackupSettings } from '../../src/modules/backups/backups.service.js';

/** T-2105: a real dump of the test database goes out encrypted and comes back into a new database, row for row. */
const KEY = 'a-long-test-secret-that-is-not-real-0001';
const source = env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL;
const restoredName = `books_restore_test_${process.pid}`;
const restoredUrl = (() => {
  const u = new URL(source);
  u.pathname = `/${restoredName}`;
  return u.toString();
})();

let work: string;
let settings: BackupSettings;
let admin: pg.Client;

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'books-backup-'));
  settings = { dir: join(work, 'backups'), key: KEY, keep: 2, databaseUrl: source, storageRoot: join(work, 'storage'), pgBin: env.PG_BIN_PATH };
  await mkdir(join(settings.storageRoot, 'company/bills'), { recursive: true });
  await mkdir(join(settings.storageRoot, 'mail-outbox'), { recursive: true });
  await writeFile(join(settings.storageRoot, 'company/bills/one.pdf'), 'a bill');
  await writeFile(join(settings.storageRoot, 'mail-outbox/invite.eml'), 'one-time link');
  admin = new pg.Client({ connectionString: source });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${restoredName}`);
});

afterAll(async () => {
  await admin.query(`DROP DATABASE IF EXISTS ${restoredName}`);
  await admin.end();
  await rm(work, { recursive: true, force: true });
});

const tables = async (client: pg.Client): Promise<Record<string, string>> => {
  const { rows } = await client.query<{ name: string }>("SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1");
  const { rows: counts } = await client.query<{ name: string; n: string }>(rows.map((r) => `SELECT '${r.name}' AS name, count(*)::text AS n FROM ${r.name}`).join(' UNION ALL '));
  return Object.fromEntries(counts.map((r) => [r.name, r.n]));
};

describe('backup and restore', () => {
  let file: string;

  it('writes one encrypted file that reads back complete, without outgoing mail', async () => {
    const done = await runBackup(settings, new Date('2026-01-01T00:00:00Z'));
    file = done.file;
    expect(done.files).toBe(1);
    expect(await checkBackup(file, KEY)).toMatchObject({ files: 1 });
    expect((await readFile(file)).includes('a bill')).toBe(false);
    await expect(checkBackup(file, 'another-secret-that-is-long-enough-too')).rejects.toThrow('The key is wrong');
  });

  it('restores every table, its protection and the uploaded files into an empty place', async () => {
    const folder = join(work, 'restored');
    expect(await restoreBackup(file, KEY, { databaseUrl: restoredUrl, storageRoot: folder, pgBin: env.PG_BIN_PATH })).toEqual({ files: 1 });
    expect(await readFile(join(folder, 'company/bills/one.pdf'), 'utf8')).toBe('a bill');
    expect(await readdir(folder)).toEqual(['company']);

    const copy = new pg.Client({ connectionString: restoredUrl });
    await copy.connect();
    try {
      expect(await tables(copy)).toEqual(await tables(admin));
      const policies = 'SELECT count(*)::int AS n FROM pg_policies';
      const forced = 'SELECT count(*)::int AS n FROM pg_class WHERE relforcerowsecurity';
      for (const q of [policies, forced]) expect((await copy.query(q)).rows).toEqual((await admin.query(q)).rows);
    } finally {
      await copy.end();
    }
  }, 60_000);

  it('never restores over existing books or files', async () => {
    await expect(restoreBackup(file, KEY, { databaseUrl: source, storageRoot: join(work, 'other'), pgBin: env.PG_BIN_PATH })).rejects.toThrow('already has tables');
    await expect(restoreBackup(file, KEY, { databaseUrl: restoredUrl, storageRoot: settings.storageRoot, pgBin: env.PG_BIN_PATH })).rejects.toThrow('not empty');
  });

  it('keeps the newest backups, other files in the folder, and the old ones when a new one fails', async () => {
    await writeFile(join(settings.dir, 'notes.txt'), 'mine');
    await runBackup(settings, new Date('2026-01-02T00:00:00Z'));
    const third = await runBackup(settings, new Date('2026-01-03T00:00:00Z'));
    expect(third.deleted).toBe(1);
    const kept = ['books-20260103-000000.bkp', 'books-20260102-000000.bkp'];
    expect(await listBackups(settings.dir)).toEqual(kept);

    const broken = new URL(source);
    broken.pathname = '/no_such_database';
    await expect(runBackup({ ...settings, databaseUrl: broken.toString() }, new Date('2026-01-04T00:00:00Z'))).rejects.toThrow('pg_dump failed');
    expect((await readdir(settings.dir)).sort()).toEqual([...kept, 'notes.txt'].sort());
  }, 60_000);
});

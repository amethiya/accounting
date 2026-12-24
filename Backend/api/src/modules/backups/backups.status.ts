import { backupCheck, backupRun } from '@books/shared';
import type { BackupCheck, BackupProblem, BackupRun } from '@books/shared';

import { BackupFileError } from './backups.crypto.js';
import { redisConnection } from '../../jobs/queues.js';

/**
 * T-6001: how the last backup and the checks went, for the admin portal. Kept in Redis, not in the database that is being
 * backed up; losing it only empties a few cells on the page, since the files themselves are listed from the folder.
 */
const RUN_KEY = 'backups:last-run';
const CHECKS_KEY = 'backups:checks';

export async function saveRun(run: BackupRun): Promise<void> {
  await redisConnection.set(RUN_KEY, JSON.stringify(run));
}

export async function lastRun(): Promise<BackupRun | null> {
  const raw = await redisConnection.get(RUN_KEY);
  return raw === null ? null : (backupRun.safeParse(JSON.parse(raw)).data ?? null);
}

export async function saveCheck(name: string, check: BackupCheck): Promise<void> {
  await redisConnection.hset(CHECKS_KEY, name, JSON.stringify(check));
}

/** The checks of the backups that still exist; the others are forgotten. */
export async function checksOf(names: readonly string[]): Promise<Map<string, BackupCheck>> {
  const found = new Map<string, BackupCheck>();
  for (const [name, raw] of Object.entries(await redisConnection.hgetall(CHECKS_KEY))) {
    const check = backupCheck.safeParse(JSON.parse(raw)).data;
    if (check && names.includes(name)) found.set(name, check);
    else await redisConnection.hdel(CHECKS_KEY, name);
  }
  return found;
}

/** Sorts a failure into what someone can do about it. The full message goes to the server's log only. */
export function problemOf(error: unknown): BackupProblem {
  if (error instanceof BackupFileError) return 'unreadable';
  const code = (error as NodeJS.ErrnoException).code;
  const message = error instanceof Error ? error.message : '';
  if (code === 'ENOSPC' || code === 'EDQUOT') return 'no_space';
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS' || code === 'ENOENT' || code === 'ENOTDIR') return 'folder';
  if (/was not found|server version mismatch/.test(message)) return 'tools_missing';
  if (/permission denied|row-level security|authentication failed/.test(message)) return 'no_right';
  return 'other';
}

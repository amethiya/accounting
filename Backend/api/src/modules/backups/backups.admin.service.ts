import type { BackupOverview } from '@books/shared';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { PoolClient } from 'pg';

import { listBackups } from './backups.service.js';
import type { BackupSettings } from './backups.service.js';
import { backupSettings } from './backups.settings.js';
import { checksOf, lastRun } from './backups.status.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import { BACKUP_SCHEDULER_ID, backupQueue } from '../../jobs/queues.js';
import { recordOn } from '../audit/audit.service.js';

/**
 * T-6001: what the admin portal shows and does with backups. The work itself runs in the backup worker. Restoring stays on
 * the server's command line on purpose: it needs a new, empty database (docs/backups.md).
 */
export interface BackupAdminCtx {
  client: PoolClient;
  actor: { userId: string; ip: string; requestId: string };
}

/** A fixed id, so pressing twice, or two people pressing, makes one backup. */
const PERSON_JOB = 'by-person';
const checkJob = (name: string): string => `check-${name}`;

/** `books-20261223-013000.bkp` was made at 01:30:00 UTC on 23 December 2026. */
function madeAt(name: string): string {
  const [, y, mo, d, h, mi, s] = /^books-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)/.exec(name)!;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}.000Z`;
}

/** A backup may be pruned between listing and reading it. */
const sizeOf = async (path: string): Promise<number | null> => (await stat(path).catch(() => null))?.size ?? null;

/** Names in the folder. A folder that is not there yet holds none: the first backup makes it. */
async function namesIn(settings: BackupSettings): Promise<string[] | null> {
  try {
    return await listBackups(settings.dir);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? [] : null;
  }
}

export async function getOverview(): Promise<BackupOverview> {
  const settings = backupSettings();
  if (!settings) return { on: false, keep: env.BACKUP_KEEP, nextRunAt: null, running: false, lastRun: null, folderProblem: false, backups: [] };
  const names = await namesIn(settings);
  const [run, checks, jobs, next] = await Promise.all([
    lastRun(),
    checksOf(names ?? []),
    backupQueue.getJobs(['active', 'waiting', 'prioritized']),
    backupQueue.getJobScheduler(BACKUP_SCHEDULER_ID),
  ]);
  // getJobs may hold an empty place for a job that ended meanwhile.
  const waiting = jobs.filter(Boolean).map((job) => job.data);
  const running = waiting.some((job) => !job.check);
  const checking = new Set(waiting.map((job) => job.check));
  const backups = [];
  for (const name of names ?? []) {
    const bytes = await sizeOf(join(settings.dir, name));
    if (bytes !== null) backups.push({ name, madeAt: madeAt(name), bytes, checking: checking.has(name), lastCheck: checks.get(name) ?? null });
  }
  return {
    on: true,
    keep: settings.keep,
    nextRunAt: next?.next ? new Date(next.next).toISOString() : null,
    running,
    // A server that stopped in the middle left its run open; with nothing in the queue it did not finish.
    lastRun: run && run.finishedAt === null && !running ? { ...run, finishedAt: run.startedAt, problem: 'other' } : run,
    folderProblem: names === null,
    backups,
  };
}

function settingsOrRefuse(): BackupSettings {
  const settings = backupSettings();
  if (!settings) throw new AppError('BACKUP_OFF');
  return settings;
}

export async function startBackup(ctx: BackupAdminCtx): Promise<BackupOverview> {
  settingsOrRefuse();
  await recordOn(ctx.client, { action: AUDIT_ACTIONS.BACKUP_STARTED, scopeType: 'platform', scopeId: null, entityType: 'backup' }, ctx.actor);
  // Tried once: the person sees the outcome and can press again.
  await backupQueue.add('backup', { byPerson: true }, { jobId: PERSON_JOB, attempts: 1 });
  return getOverview();
}

export async function startCheck(name: string): Promise<BackupOverview> {
  const settings = settingsOrRefuse();
  if (!(await namesIn(settings))?.includes(name)) throw new AppError('BACKUP_NOT_FOUND');
  await backupQueue.add('check', { check: name }, { jobId: checkJob(name), attempts: 1 });
  return getOverview();
}

import { Worker } from 'bullmq';
import { join } from 'node:path';

import { checkBackup, runBackup } from '../../modules/backups/backups.service.js';
import type { BackupSettings } from '../../modules/backups/backups.service.js';
import { backupSettings } from '../../modules/backups/backups.settings.js';
import { problemOf, saveCheck, saveRun } from '../../modules/backups/backups.status.js';
import { BACKUP_SCHEDULER_ID, QUEUE_NAMES, backupQueue, redisConnection } from '../queues.js';
import type { BackupJobData } from '../queues.js';

/**
 * Nightly encrypted backup (T-2105), 01:30 Asia/Kolkata, before the 03:30 file purge. Off until `BACKUP_PATH` and `BACKUP_KEY`
 * are set. Concurrency 1: a backup that runs long is never joined by a second one. Backups and checks asked for in the
 * admin portal (T-6001) wait in the same line.
 */
async function back(settings: BackupSettings, startedBy: 'schedule' | 'person'): Promise<void> {
  const started = Date.now();
  const run = { startedAt: new Date(started).toISOString(), finishedAt: null, startedBy, problem: null };
  const finish = (error?: unknown) => saveRun({ ...run, finishedAt: new Date().toISOString(), problem: error === undefined ? null : problemOf(error) });
  await saveRun(run);
  try {
    const done = await runBackup(settings);
    console.warn(`backup: ${done.file}, ${done.bytes} bytes, ${done.files} uploaded files, ${done.deleted} old backups removed, ${Date.now() - started} ms.`);
  } catch (error) {
    await finish(error);
    throw error;
  }
  await finish();
}

async function check(settings: BackupSettings, name: string): Promise<void> {
  let problem = null;
  try {
    await checkBackup(join(settings.dir, name), settings.key);
  } catch (error) {
    problem = problemOf(error);
    console.error(`backup: the check of ${name} failed. ${error instanceof Error ? error.message : 'error'}`);
  }
  await saveCheck(name, { at: new Date().toISOString(), problem });
}

export function startBackupWorker(): Worker<BackupJobData> | null {
  const settings = backupSettings();
  if (!settings) {
    console.warn('backup: off. Set BACKUP_PATH and BACKUP_KEY to turn on nightly encrypted backups.');
    // A schedule left from when backups were on would only fill the queue.
    void backupQueue.removeJobScheduler(BACKUP_SCHEDULER_ID).catch(() => undefined);
    return null;
  }
  const worker = new Worker<BackupJobData>(
    QUEUE_NAMES.backup,
    async (job) => (job.data.check ? check(settings, job.data.check) : back(settings, job.data.byPerson ? 'person' : 'schedule')),
    { connection: redisConnection, concurrency: 1, lockDuration: 300_000 },
  );
  worker.on('failed', (_job, err) => {
    console.error(`backup: FAILED, no new backup was made. ${err.message}`);
  });
  void backupQueue
    .upsertJobScheduler(BACKUP_SCHEDULER_ID, { pattern: '0 30 1 * * *', tz: 'Asia/Kolkata' }, { name: 'backup' })
    .catch((err: unknown) => console.error(`backup: could not register the schedule: ${err instanceof Error ? err.name : 'error'}`));
  return worker;
}

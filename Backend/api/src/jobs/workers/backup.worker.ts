import { Worker } from 'bullmq';

import { runBackup } from '../../modules/backups/backups.service.js';
import { backupSettings } from '../../modules/backups/backups.settings.js';
import { QUEUE_NAMES, backupQueue, redisConnection } from '../queues.js';

/**
 * Nightly encrypted backup (T-2105), 01:30 Asia/Kolkata, before the 03:30 file purge. Off until `BACKUP_PATH` and `BACKUP_KEY`
 * are set. Concurrency 1: a backup that runs long is never joined by a second one.
 */
const SCHEDULER_ID = 'backup-nightly';

export function startBackupWorker(): Worker | null {
  const settings = backupSettings();
  if (!settings) {
    console.warn('backup: off. Set BACKUP_PATH and BACKUP_KEY to turn on nightly encrypted backups.');
    // A schedule left from when backups were on would only fill the queue.
    void backupQueue.removeJobScheduler(SCHEDULER_ID).catch(() => undefined);
    return null;
  }
  const worker = new Worker(
    QUEUE_NAMES.backup,
    async () => {
      const started = Date.now();
      const done = await runBackup(settings);
      console.warn(`backup: ${done.file}, ${done.bytes} bytes, ${done.files} uploaded files, ${done.deleted} old backups removed, ${Date.now() - started} ms.`);
    },
    { connection: redisConnection, concurrency: 1, lockDuration: 300_000 },
  );
  worker.on('failed', (_job, err) => {
    console.error(`backup: FAILED, no new backup was made. ${err.message}`);
  });
  void backupQueue
    .upsertJobScheduler(SCHEDULER_ID, { pattern: '0 30 1 * * *', tz: 'Asia/Kolkata' }, { name: 'backup' })
    .catch((err: unknown) => console.error(`backup: could not register the schedule: ${err instanceof Error ? err.name : 'error'}`));
  return worker;
}

import { Worker } from 'bullmq';

import { pool } from '../../db/client.js';
import { runPurge } from '../../modules/retention/retention.service.js';
import { purgeExpired } from '../../modules/website-leads/website-leads.service.js';
import { QUEUE_NAMES, fileRetentionQueue, redisConnection } from '../queues.js';

/**
 * Uploaded-file purge worker (T-4205 D5). The work is in `retention.service.ts`; this wires the queue to it.
 * At start-up it upserts the daily scheduler (03:30 Asia/Kolkata, never duplicated by a restart) and queues one
 * `startup` run for catch-up. The same daily run deletes website demo requests past their retention period (T-5002). Concurrency 1 here, plus an advisory lock in the service, so two runs never overlap.
 */
const SCHEDULER_ID = 'file-retention-daily';

async function registerSchedule(): Promise<void> {
  await fileRetentionQueue.upsertJobScheduler(SCHEDULER_ID, { pattern: '0 30 3 * * *', tz: 'Asia/Kolkata' }, { name: 'purge', data: { trigger: 'schedule' } });
  await fileRetentionQueue.add('purge', { trigger: 'startup' });
}

export function startFileRetentionWorker(): Worker {
  const worker = new Worker<{ trigger: 'schedule' | 'startup' }>(
    QUEUE_NAMES.fileRetention,
    async (job) => {
      const totals = await runPurge(pool, job.data.trigger);
      console.warn(`file-retention ${job.data.trigger}: ${totals ? JSON.stringify(totals) : 'another run holds the lock'}`);
      const leads = await purgeExpired(pool);
      if (leads > 0) console.warn(`website-leads: ${leads} expired request(s) deleted`);
    },
    { connection: redisConnection, concurrency: 1 },
  );
  worker.on('failed', (job, err) => {
    console.error(`file-retention job ${job?.id ?? '?'} failed: ${err.name}`);
  });
  void registerSchedule().catch((err: unknown) => {
    console.error(`file-retention: could not register the schedule: ${err instanceof Error ? err.name : 'error'}`);
  });
  return worker;
}

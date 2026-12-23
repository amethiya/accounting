import { Worker } from 'bullmq';

import { pool } from '../../db/client.js';
import { runScan } from '../../modules/tasks/tasks.rules.scan.js';
import { QUEUE_NAMES, firmTasksQueue, redisConnection } from '../queues.js';

/**
 * Repeating firm work (T-2602). All the work is in `tasks.rules.scan.ts`; this wires the queue to it: a daily job scheduler
 * (05:30 Asia/Kolkata, upserted so a restart never duplicates it) and one immediate `scan` to catch up after the process was
 * off. The scan is idempotent, so repeats are harmless. It only adds to-do items; it never touches a client's books.
 */
const SCHEDULER_ID = 'firm-tasks-daily';

async function registerSchedule(): Promise<void> {
  await firmTasksQueue.upsertJobScheduler(SCHEDULER_ID, { pattern: '0 30 5 * * *', tz: 'Asia/Kolkata' }, { name: 'scan', data: {} });
  await firmTasksQueue.add('scan', {});
}

export function startFirmTasksWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAMES.firmTasks,
    async () => {
      const counts = await runScan(pool);
      console.warn(`firm-tasks scan: ${JSON.stringify(counts)}`);
    },
    { connection: redisConnection },
  );
  worker.on('failed', (job, err) => {
    console.error(`firm-tasks job ${job?.id ?? '?'} failed: ${err.name}`);
  });
  void registerSchedule().catch((err: unknown) => {
    console.error(`firm-tasks: could not register the schedule: ${err instanceof Error ? err.name : 'error'}`);
  });
  return worker;
}

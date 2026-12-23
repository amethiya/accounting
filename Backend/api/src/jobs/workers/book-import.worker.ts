import { Worker, type Job } from 'bullmq';

import { processImport, sweepPending } from '../../modules/imports/imports.run.js';
import { QUEUE_NAMES, redisConnection, type BookImportJobData } from '../queues.js';

/**
 * Book-import worker (T-2101). All the work lives in `imports.run.ts`; this file only wires the queue to it and runs the
 * start-up sweep. One job at a time: an import holds one long transaction.
 */
export function startBookImportWorker(): Worker<BookImportJobData> {
  const worker = new Worker<BookImportJobData>(QUEUE_NAMES.bookImport, (job: Job<BookImportJobData>) => processImport(job), {
    connection: redisConnection,
    concurrency: 1,
    lockDuration: 5 * 60 * 1000,
  });
  worker.on('failed', (job, err) => {
    console.error(`book-import job ${job?.id ?? '?'} failed: ${err.message}`);
  });
  void sweepPending()
    .then((n) => console.warn(`book-import sweep: ${n} pending import(s) queued.`))
    .catch((err: unknown) => console.error(`book-import: start-up sweep failed: ${err instanceof Error ? err.name : 'error'}`));
  return worker;
}

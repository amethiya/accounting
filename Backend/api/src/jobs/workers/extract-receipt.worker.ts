import { Worker, type Job } from 'bullmq';

import { processReceipt, sweepPending } from '../../modules/expenses/expenses.receipts.ingest.js';
import { QUEUE_NAMES, redisConnection, type ExtractReceiptJobData } from '../queues.js';

/**
 * Receipt extraction worker (T-1505 D2). All the work lives in `expenses.receipts.ingest.ts`; this file only
 * wires the queue to it and runs the start-up sweep (D4).
 *
 * This is the ONLY caller of the parser client's `extractReceipt` (HANDOFF section 9.15). The job payload is
 * `{ companyId, receiptId }`: nothing else about the company or the file travels through Redis.
 */
export function startExtractReceiptWorker(): Worker<ExtractReceiptJobData> {
  const worker = new Worker<ExtractReceiptJobData>(QUEUE_NAMES.extractReceipt, (job: Job<ExtractReceiptJobData>) => processReceipt(job), {
    connection: redisConnection,
  });
  worker.on('failed', (job, err) => {
    console.error(`extract-receipt job ${job?.id ?? '?'} failed: ${err.name}`);
  });
  void sweepPending()
    .then((n) => console.warn(`extract-receipt sweep: ${n} pending receipt(s) queued.`))
    .catch((err: unknown) => console.error(`extract-receipt: start-up sweep failed: ${err instanceof Error ? err.name : 'error'}`));
  return worker;
}

import { Worker, type Job } from 'bullmq';

import { processUpload } from '../../modules/statement/statement.ingest.service.js';
import type { ParseStatementJobData } from '../../modules/statement/statement.types.js';
import { QUEUE_NAMES, redisConnection } from '../queues.js';

/**
 * Statement parsing worker (T-0402). All the work lives in
 * `statement.ingest.service.ts`; this file only wires the queue to it.
 *
 * Retries (5 attempts, exponential backoff starting at 2s) are the queue's
 * `defaultJobOptions` in jobs/queues.ts, per HANDOFF §6.4. Non-retryable
 * outcomes (the parser refusing the file, a needed column mapping, an ingest
 * failure) throw BullMQ's `UnrecoverableError` inside `processUpload`.
 *
 * This is the ONLY caller of the parser client's `extractStatement`
 * (HANDOFF §9.15). The job payload may carry a PDF password (M2-D11): it is
 * never logged here, and jobs are removed from Redis when they finish.
 */
async function processParseStatementJob(job: Job<ParseStatementJobData>): Promise<void> {
  await processUpload(job);
}

export function startParseStatementWorker(): Worker<ParseStatementJobData> {
  return new Worker<ParseStatementJobData>(QUEUE_NAMES.parseStatement, processParseStatementJob, {
    connection: redisConnection,
  });
}

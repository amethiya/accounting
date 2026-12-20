import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';
/**
 * Single shared Redis connection for every BullMQ queue/worker in the process.
 * `maxRetriesPerRequest: null` is required by BullMQ's blocking commands
 * (https://docs.bullmq.io) — do not remove it.
 */
export const redisConnection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
});
redisConnection.on('error', (err) => {
    // Redis being down is an expected, recoverable state in local dev (ioredis
    // keeps retrying on its own) — log it, don't crash the process over it.
    console.error('Redis connection error (jobs):', err.message);
});
export const QUEUE_NAMES = {
    parseStatement: 'parse-statement',
    mail: 'mail',
    salesRecurring: 'sales-recurring',
    extractReceipt: 'extract-receipt',
    expensesRecurring: 'expenses-recurring',
    fileRetention: 'file-retention',
    gst2bImport: 'gst-2b-import',
};
/**
 * BullMQ queue for statement parsing jobs (HANDOFF §6.4). Enqueued by
 * `modules/statement/statement.service.ts`, consumed by
 * `workers/parse-statement.worker.ts`.
 *
 * `removeOnComplete`/`removeOnFail` (M2-D11): a PDF password travels only in
 * the job payload, so a finished job must not linger in Redis.
 */
export const parseStatementQueue = new Queue(QUEUE_NAMES.parseStatement, {
    connection: redisConnection,
    defaultJobOptions: {
        // "Retries with exponential backoff (5 attempts, starting at 2s)" — HANDOFF §6.4.
        attempts: 5,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: true,
        removeOnFail: true,
    },
});
/**
 * BullMQ queue for outgoing mail (T-0703 D8). The payload carries the rendered
 * message, which includes a one-time link, so it lives in Redis only until the
 * job finishes (`removeOnComplete` / `removeOnFail`, as M2-D11) and is never logged.
 */
export const mailQueue = new Queue(QUEUE_NAMES.mail, {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: true,
        removeOnFail: true,
    },
});
/**
 * BullMQ queue for the recurring-invoice scan (T-1306 D5). Only one job kind, `scan`: the repeatable
 * daily one (06:00 Asia/Kolkata) and one at start-up for catch-up. The payload is empty; nothing
 * about a company or an invoice travels through Redis.
 */
export const salesRecurringQueue = new Queue(QUEUE_NAMES.salesRecurring, {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: true,
        removeOnFail: true,
    },
});
/**
 * BullMQ queue for receipt extraction (T-1505 D2). Enqueued after the upload commits and by the
 * start-up sweep; consumed only by `workers/extract-receipt.worker.ts`, the sole caller of `extractReceipt`.
 */
export const extractReceiptQueue = new Queue(QUEUE_NAMES.extractReceipt, {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: true,
        removeOnFail: true,
    },
});
/**
 * Queues one extraction job. The job id (`receipt:<id>:<round>`) makes a second enqueue of the same
 * round a no-op. Callers run it after the row is committed (`afterCommit`) or from the start-up sweep.
 */
export async function enqueueExtractReceipt(data, round) {
    await extractReceiptQueue.add('extract', data, { jobId: `receipt:${data.receiptId}:${round}` });
}
/**
 * BullMQ queue for the recurring-expense scan (T-1506 D5). Only one job kind, `scan`: the repeatable
 * daily one (06:10 Asia/Kolkata) and one at start-up for catch-up. The payload is empty; nothing about
 * a company or an expense travels through Redis.
 */
export const expensesRecurringQueue = new Queue(QUEUE_NAMES.expensesRecurring, {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: true,
        removeOnFail: true,
    },
});
/**
 * BullMQ queue for the uploaded-file purge (T-4205 D5): the daily job (03:30 Asia/Kolkata) and one at
 * start-up. The payload only says what triggered the run; nothing about a company or a file travels through Redis.
 */
export const fileRetentionQueue = new Queue(QUEUE_NAMES.fileRetention, {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: true,
        removeOnFail: true,
    },
});
/**
 * BullMQ queue for GSTR-2B imports (T-1905 D2). Enqueued after the upload (or retry) commits and by the start-up
 * sweep; consumed only by `workers/gst-2b-import.worker.ts`, the sole caller of `extractGstr2b` (HANDOFF 9.15).
 * Three attempts with backoff, then the upload is marked `failed`.
 */
export const gst2bImportQueue = new Queue(QUEUE_NAMES.gst2bImport, {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: true,
        removeOnFail: true,
    },
});
/** The job id (`gst2b:<id>:<round>`) makes a second enqueue of the same round a no-op. */
export async function enqueueGst2bImport(data, round) {
    await gst2bImportQueue.add('import', data, { jobId: `gst2b:${data.uploadId}:${round}` });
}
//# sourceMappingURL=queues.js.map
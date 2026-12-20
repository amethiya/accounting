import { Worker } from 'bullmq';
import { type ExtractReceiptJobData } from '../queues.js';
/**
 * Receipt extraction worker (T-1505 D2). All the work lives in `expenses.receipts.ingest.ts`; this file only
 * wires the queue to it and runs the start-up sweep (D4).
 *
 * This is the ONLY caller of the parser client's `extractReceipt` (HANDOFF section 9.15). The job payload is
 * `{ companyId, receiptId }`: nothing else about the company or the file travels through Redis.
 */
export declare function startExtractReceiptWorker(): Worker<ExtractReceiptJobData>;

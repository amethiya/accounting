import { receiptExtractionView, type ExpenseReceiptFailure, type ExtractReceiptResponse } from '@books/shared';
import { UnrecoverableError, type Job } from 'bullmq';
import type { Pool, PoolClient } from 'pg';

import * as repo from './expenses.receipts.repository.js';
import { AppError } from '../../common/errors.js';
import { RECEIPT_STALE_PROCESSING_MINUTES } from '../../config/constants.js';
import { pool } from '../../db/client.js';
import { enqueueExtractReceipt, type ExtractReceiptJobData } from '../../jobs/queues.js';
import { ParserRejectedError, extractReceipt } from '../../lib/parser-client.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/**
 * T-1505 D3/D4: the receipt extraction pipeline, called by `jobs/workers/extract-receipt.worker.ts` ONLY
 * (HANDOFF section 9.15). Three phases: claim (company-scoped transaction), extract (NO transaction open: the
 * parser call can take a while), store (company-scoped transaction). Logs carry ids, status, error codes and
 * timings only, never extracted values. No audit row for extraction (no human actor).
 */

const LOG = '[extract-receipt]';

/** One company-scoped transaction on its own connection; no user (the job carries none). */
async function withCompanyTx<T>(companyId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setSessionVars(client, { userId: null, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** D3 mapping from the parser's typed refusal to the stored failure code. */
export function failureCodeFor(error: ParserRejectedError): ExpenseReceiptFailure {
  switch (error.code) {
    case 'UNREADABLE_FILE':
      return 'RECEIPT_UNREADABLE';
    case 'NO_TEXT_FOUND':
      return 'RECEIPT_NO_TEXT';
    case 'OCR_UNAVAILABLE':
      return 'RECEIPT_OCR_UNAVAILABLE';
    case 'TOO_MANY_PAGES':
      return 'RECEIPT_TOO_MANY_PAGES';
    case 'PASSWORD_REQUIRED':
    case 'PASSWORD_INCORRECT':
      return 'RECEIPT_PASSWORD_PROTECTED';
    case 'CONTRACT_MISMATCH':
    case 'INVALID_REQUEST':
      return 'RECEIPT_CONTRACT_MISMATCH';
    default:
      // UNSUPPORTED_FILE_TYPE, FILE_NOT_FOUND and the statement-only codes: this file cannot be read as a receipt.
      return 'RECEIPT_UNSUPPORTED';
  }
}

/** The parser's camelCase-less response as the stored view (`vendor` becomes `vendorName`), validated with Zod. */
export function toExtractionView(response: ExtractReceiptResponse) {
  const { vendor, ...rest } = response;
  return receiptExtractionView.parse({ vendorName: vendor, ...rest });
}

const isLastAttempt = (job: Job<ExtractReceiptJobData>): boolean => job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

async function fail(data: ExtractReceiptJobData, code: ExpenseReceiptFailure): Promise<void> {
  await withCompanyTx(data.companyId, (client) => repo.markFailed(client, data.companyId, data.receiptId, code));
}

export async function processReceipt(job: Job<ExtractReceiptJobData>): Promise<void> {
  const data = job.data;
  const started = Date.now();

  // 1. Claim.
  const claimed = await withCompanyTx(data.companyId, async (client) => {
    const row = await repo.findLive(client, data.companyId, data.receiptId, null, true);
    if (!row || (row.status !== 'queued' && row.status !== 'processing')) return null;
    await repo.markProcessing(client, data.companyId, data.receiptId);
    return row;
  });
  if (!claimed) {
    console.warn(`${LOG} receipt ${data.receiptId}: nothing to do (removed or already finished).`);
    return;
  }

  // 2. Extract: no transaction open.
  let response: ExtractReceiptResponse;
  try {
    response = await extractReceipt({ filePath: claimed.storageKey, fileType: claimed.contentType === 'application/pdf' ? 'pdf' : 'image' });
  } catch (error) {
    if (error instanceof ParserRejectedError) {
      const code = failureCodeFor(error);
      await fail(data, code);
      console.warn(`${LOG} receipt ${data.receiptId}: failed ${code} (parser ${error.code}) after ${Date.now() - started} ms.`);
      throw new UnrecoverableError(`Parser rejected the receipt (${error.code}).`);
    }
    if (isLastAttempt(job)) {
      await fail(data, 'RECEIPT_PARSER_UNAVAILABLE').catch((e: unknown) => console.error(`${LOG} receipt ${data.receiptId}: could not mark failed: ${e instanceof Error ? e.name : 'error'}`));
      console.warn(`${LOG} receipt ${data.receiptId}: failed RECEIPT_PARSER_UNAVAILABLE after the last attempt.`);
    }
    // AppError PARSER_* (unreachable, bad response) and anything unexpected: retried by the queue.
    throw error instanceof AppError ? new Error(`Parser unavailable (${error.reason}).`) : error;
  }

  // 3. Store.
  try {
    const extraction = toExtractionView(response);
    await withCompanyTx(data.companyId, (client) => repo.markExtracted(client, data.companyId, data.receiptId, extraction));
  } catch (error) {
    // A response that passed the client's Zod check but not ours is drift; retrying cannot help.
    await fail(data, 'RECEIPT_CONTRACT_MISMATCH');
    console.error(`${LOG} receipt ${data.receiptId}: could not store the extraction: ${error instanceof Error ? error.name : 'error'}`);
    throw new UnrecoverableError('Receipt extraction could not be stored.');
  }
  console.warn(`${LOG} receipt ${data.receiptId}: extracted in ${Date.now() - started} ms.`);
}

/**
 * D4: at worker start-up, queue every live receipt that is `queued`, or `processing` for more than 10 minutes.
 * A platform-scope read of ids only; each job then runs company-scoped. Covers a laptop that was off or Redis
 * that was down at upload time. The job id makes a repeat enqueue of the same round a no-op.
 */
export async function sweepPending(db: Pool = pool): Promise<number> {
  const client = await db.connect();
  let pending: Awaited<ReturnType<typeof repo.listPending>>;
  try {
    await client.query('BEGIN');
    await tenancyService.openJobPlatformSession(client);
    pending = await repo.listPending(client, RECEIPT_STALE_PROCESSING_MINUTES);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  for (const p of pending) await enqueueExtractReceipt({ companyId: p.companyId, receiptId: p.id }, p.attempts);
  return pending.length;
}

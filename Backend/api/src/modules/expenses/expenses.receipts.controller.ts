import { expenseReceiptUploadFields, type expenseReceiptContentQuery, type ExpenseReceiptListQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { z } from 'zod';

import { expensesCtxOf } from './expenses.documents.controller.js';
import * as service from './expenses.receipts.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { uploadName } from '../../common/upload-name.js';
import { EXPENSE_RECEIPT_MAX_BYTES } from '../../config/constants.js';
import { resolveStorageKey } from '../../lib/file-storage.js';
import * as reviewService from '../review/review.service.js';

/** T-1505: HTTP translation for the receipt endpoints. Rules live in the service; no business logic here. */
interface IdParams {
  id: string;
}

const fileRequired = () => new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });

/**
 * `POST`: multipart, one file in field `file`, optional field `expenseId` which must come BEFORE the file
 * (the file is streamed straight to storage, never buffered). `expenses.create`; with `expenseId` also `expenses.edit`.
 */
export async function upload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  if (!request.isMultipart()) throw fileRequired();

  let expenseId: string | null = null;
  let outcome: service.UploadOutcome | null = null;
  try {
    for await (const part of request.parts({ limits: { fileSize: EXPENSE_RECEIPT_MAX_BYTES + 1, fields: 5 } })) {
      if (part.type === 'field') {
        if (part.fieldname !== 'expenseId') continue;
        if (outcome !== null || expenseId !== null) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { expenseId: [{ code: 'FORMAT_INVALID' }] } });
        const parsed = expenseReceiptUploadFields.safeParse({ expenseId: typeof part.value === 'string' && part.value !== '' ? part.value : undefined });
        if (!parsed.success) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { expenseId: [{ code: 'FORMAT_INVALID' }] } });
        if (parsed.data.expenseId) {
          reviewService.requireKey(ctx, 'expenses.edit');
          expenseId = parsed.data.expenseId;
        }
        continue;
      }
      if (part.fieldname !== 'file' || outcome !== null) {
        part.file.resume();
        throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_COUNT_INVALID' }] } });
      }
      const stream = part.file;
      try {
        outcome = await service.upload(ctx, { filename: uploadName(request, part.filename), stream, isTruncated: () => (stream as typeof stream & { truncated?: boolean }).truncated === true }, expenseId);
      } finally {
        stream.resume();
      }
    }
  } catch (error) {
    // The service stored the file but the request then failed: the transaction rolls back, so the file goes too.
    if (outcome !== null) await service.abandonUpload(outcome.storageKey, (m) => request.log.warn(m));
    if (error instanceof AppError) throw error;
    const code = (error as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') throw new AppError('EXPENSE_RECEIPT_TOO_LARGE', { maxBytes: EXPENSE_RECEIPT_MAX_BYTES });
    if (typeof code === 'string' && code.startsWith('FST_')) {
      throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FORMAT_INVALID' }] }, cause: error });
    }
    throw error;
  }
  if (outcome === null) throw fileRequired();
  await reply.status(HTTP_STATUS.ACCEPTED).send({ receipt: outcome.receipt });
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.list(ctx, request.query as ExpenseReceiptListQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send({ receipt: await service.get(ctx, (request.params as IdParams).id) });
}

/** D9: the stored file, never executed or rendered by the server: stored (sniffed) type, nosniff, sandboxed CSP, private no-store. */
export async function content(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  const { id } = request.params as IdParams;
  const { download } = request.query as z.infer<typeof expenseReceiptContentQuery>;
  const row = await service.getForContent(ctx, id);
  const path = resolveStorageKey(row.storageKey);
  try {
    await stat(path);
  } catch {
    request.log.error({ receiptId: id }, 'Expense receipt file missing from storage');
    throw new AppError('EXPENSE_RECEIPT_NOT_FOUND');
  }
  const disposition = download === '1' ? 'attachment' : 'inline';
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', row.contentType)
    .header('Content-Length', row.sizeBytes)
    .header('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(row.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'private, no-store')
    .header('Content-Security-Policy', "sandbox; default-src 'none'")
    .send(createReadStream(path));
}

export async function retry(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.ACCEPTED).send({ receipt: await service.retry(ctx, (request.params as IdParams).id) });
}

export async function unlink(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send({ receipt: await service.unlink(ctx, (request.params as IdParams).id) });
}

export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await service.remove(ctx, (request.params as IdParams).id);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

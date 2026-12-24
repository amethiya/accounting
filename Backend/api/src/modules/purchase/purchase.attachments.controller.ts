import type { PurchaseAttachmentContentQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';

import * as service from './purchase.attachments.service.js';
import { purchaseCtxOf } from './purchase.documents.controller.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { uploadName } from '../../common/upload-name.js';
import { resolveStorageKey } from '../../lib/file-storage.js';

/** HTTP translation for the attachment endpoints (T-1406). Rules live in the service. */
interface DocParams {
  id: string;
}
interface AttachmentParams extends DocParams {
  attachmentId: string;
}

const fileRequired = () => new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });

/** `POST`: multipart, one file in field `file`; streamed straight into the service, never buffered here. */
export async function upload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id } = request.params as DocParams;
  if (!request.isMultipart()) throw fileRequired();

  let outcome: service.UploadOutcome | null = null;
  try {
    for await (const part of request.parts({ limits: { fileSize: service.PURCHASE_ATTACHMENT_MAX_BYTES + 1 } })) {
      if (part.type === 'field') continue;
      if (part.fieldname !== 'file' || outcome !== null) {
        part.file.resume();
        throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_COUNT_INVALID' }] } });
      }
      const stream = part.file;
      try {
        outcome = await service.upload(ctx, id, {
          filename: uploadName(request, part.filename),
          stream,
          isTruncated: () => (stream as typeof stream & { truncated?: boolean }).truncated === true,
        });
      } finally {
        stream.resume();
      }
    }
  } catch (error) {
    // The service stored the file but the request then failed: the transaction rolls back, so the file goes too.
    if (outcome !== null) await service.abandonUpload(outcome.storageKey, (m) => request.log.warn(m));
    if (error instanceof AppError) throw error;
    const code = (error as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') {
      throw new AppError('PURCHASE_ATTACHMENT_TOO_LARGE', { maxBytes: service.PURCHASE_ATTACHMENT_MAX_BYTES });
    }
    if (typeof code === 'string' && code.startsWith('FST_')) {
      throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FORMAT_INVALID' }] }, cause: error });
    }
    throw error;
  }
  if (outcome === null) throw fileRequired();
  await reply.status(HTTP_STATUS.CREATED).send({ attachment: outcome.attachment });
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send({ items: await service.list(ctx, (request.params as DocParams).id) });
}

/** D5: the stored file, never executed or rendered by the server: sniffed type, nosniff, sandboxed CSP, private no-store. */
export async function content(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id, attachmentId } = request.params as AttachmentParams;
  const { download } = request.query as PurchaseAttachmentContentQuery;
  const row = await service.getForContent(ctx, id, attachmentId);
  const path = resolveStorageKey(row.storageKey);
  try {
    await stat(path);
  } catch {
    request.log.error({ attachmentId }, 'Purchase attachment file missing from storage');
    throw new AppError('PURCHASE_ATTACHMENT_NOT_FOUND');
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

export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id, attachmentId } = request.params as AttachmentParams;
  await service.remove(ctx, id, attachmentId);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

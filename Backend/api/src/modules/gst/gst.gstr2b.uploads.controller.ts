import { GST_2B_JSON_MAX_BYTES, type Gst2bRowListQuery, type Gst2bUploadListQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './gst.gstr2b.uploads.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { uploadName } from '../../common/upload-name.js';

/** T-1905: HTTP translation for the GSTR-2B upload endpoints. Rules live in the service; no business logic here. */
interface IdParams {
  id: string;
}

const fileRequired = () => new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });

/** `POST`: multipart, one file in field `file`, streamed straight to storage (never buffered). `gst.create`. */
export async function upload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = gstCtx(request);
  if (!request.isMultipart()) throw fileRequired();

  let outcome: service.UploadOutcome | null = null;
  try {
    for await (const part of request.parts({ limits: { fileSize: GST_2B_JSON_MAX_BYTES + 1, fields: 3 } })) {
      if (part.type === 'field') continue;
      if (part.fieldname !== 'file' || outcome !== null) {
        part.file.resume();
        throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_COUNT_INVALID' }] } });
      }
      const stream = part.file;
      try {
        outcome = await service.upload(ctx, { filename: uploadName(request, part.filename), stream, isTruncated: () => (stream as typeof stream & { truncated?: boolean }).truncated === true });
      } finally {
        stream.resume();
      }
    }
  } catch (error) {
    // The service stored the file but the request then failed: the transaction rolls back, so the file goes too.
    if (outcome !== null) await service.abandonUpload(outcome.storageKey, (m) => request.log.warn(m));
    if (error instanceof AppError) throw error;
    const code = (error as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') throw new AppError('GST_2B_FILE_TOO_LARGE', { maxBytes: GST_2B_JSON_MAX_BYTES });
    if (typeof code === 'string' && code.startsWith('FST_')) {
      throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FORMAT_INVALID' }] }, cause: error });
    }
    throw error;
  }
  if (outcome === null) throw fileRequired();
  await reply.status(HTTP_STATUS.ACCEPTED).send(outcome.upload);
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.list(gstCtx(request), request.query as Gst2bUploadListQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.get(gstCtx(request), (request.params as IdParams).id));
}

export async function listRows(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listRows(gstCtx(request), (request.params as IdParams).id, request.query as Gst2bRowListQuery));
}

export async function discard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.discard(gstCtx(request), (request.params as IdParams).id));
}

export async function retry(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.ACCEPTED).send(await service.retry(gstCtx(request), (request.params as IdParams).id));
}

import type { ClientRequestFileContentQuery, ClientRequestFileParams, ClientRequestIdParams } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';

import * as service from './client-requests.files.service.js';
import { CLIENT_REQUEST_FILE_ROUTE_MAX_FILES } from './client-requests.files.service.js';
import { buildCtx } from './client-requests.service.js';
import type { ClientRequestCtx } from './client-requests.types.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { uploadName } from '../../common/upload-name.js';
import { resolveStorageKey } from '../../lib/file-storage.js';

/** HTTP translation for the file endpoints (T-1802). Rules live in the service; the company comes from the session. */
async function ctxOf(request: FastifyRequest): Promise<ClientRequestCtx> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return buildCtx({
    client: request.pg,
    companyId: request.tenancy.companyId,
    userId: request.auth.userId,
    ip: request.ip,
    requestId: request.id,
    tenancy: request.tenancy,
  });
}

const invalid = () => new AppError('CLIENT_REQUEST_MULTIPART_INVALID');

/**
 * `POST`: multipart. Text fields (`body`, `visibility`) first, then 1-5 parts named `file`. Each file is streamed
 * straight to storage as it arrives, never buffered here. If anything fails, every file already stored is removed.
 */
export async function upload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await ctxOf(request);
  const { id } = request.params as ClientRequestIdParams;
  if (!request.isMultipart()) throw invalid();

  const fields: Record<string, string> = {};
  const stored: service.StoredUpload[] = [];
  let start: service.UploadStart | null = null;
  try {
    for await (const part of request.parts({ limits: { fileSize: 10 * 1024 * 1024 + 1, files: CLIENT_REQUEST_FILE_ROUTE_MAX_FILES + 1, fields: 5 } })) {
      if (part.type === 'field') {
        if (start !== null) throw invalid();
        if (typeof part.value === 'string') fields[part.fieldname] = part.value;
        continue;
      }
      if (part.fieldname !== 'file' || stored.length >= CLIENT_REQUEST_FILE_ROUTE_MAX_FILES) {
        part.file.resume();
        throw invalid();
      }
      start ??= await service.beginUpload(ctx, id, fields);
      const stream = part.file;
      try {
        stored.push(
          await service.storeFile(ctx, id, {
            filename: uploadName(request, part.filename),
            mimetype: part.mimetype,
            stream,
            isTruncated: () => (stream as typeof stream & { truncated?: boolean }).truncated === true,
          }),
        );
      } finally {
        stream.resume();
      }
    }
    if (start === null || stored.length === 0) throw invalid();
    const detail = await service.commitUpload(ctx, id, start, stored);
    await reply.status(HTTP_STATUS.CREATED).send(detail);
  } catch (error) {
    await service.abandonUploads(stored.map((s) => s.storageKey), (m) => request.log.warn(m));
    if (error instanceof AppError) throw error;
    const code = (error as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') throw new AppError('CLIENT_REQUEST_FILE_TOO_LARGE', { maxBytes: 10 * 1024 * 1024 });
    if (code === 'FST_FILES_LIMIT' || code === 'FST_FIELDS_LIMIT' || code === 'FST_PARTS_LIMIT') throw invalid();
    if (typeof code === 'string' && code.startsWith('FST_')) throw new AppError('CLIENT_REQUEST_MULTIPART_INVALID', undefined, { cause: error });
    throw error;
  }
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.list(await ctxOf(request), (request.params as ClientRequestIdParams).id));
}

const SAFE_INLINE = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

/** D6: the stored file, never rendered by the server: attachment by default, nosniff, sandboxed CSP, private no-store. */
export async function content(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await ctxOf(request);
  const { id, fileId } = request.params as ClientRequestFileParams;
  const { inline } = request.query as ClientRequestFileContentQuery;
  const row = await service.getForContent(ctx, id, fileId);
  const path = resolveStorageKey(row.storageKey);
  try {
    await stat(path);
  } catch {
    request.log.error({ fileId }, 'Client request file missing from storage');
    throw new AppError('CLIENT_REQUEST_FILE_NOT_FOUND');
  }
  const disposition = inline === '1' && SAFE_INLINE.has(row.contentType) ? 'inline' : 'attachment';
  const encoded = encodeURIComponent(row.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', row.contentType)
    .header('Content-Length', row.sizeBytes)
    .header('Content-Disposition', `${disposition}; filename*=UTF-8''${encoded}`)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'private, no-store')
    .header('Content-Security-Policy', "sandbox; default-src 'none'")
    .send(createReadStream(path));
}

export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id, fileId } = request.params as ClientRequestFileParams;
  await service.remove(await ctxOf(request), id, fileId);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

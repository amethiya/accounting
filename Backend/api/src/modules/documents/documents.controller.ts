import { FILE_MAX_BYTES, FILES_PER_UPLOAD } from '@books/shared';
import type { FileContentParams, FileContentQuery, FileIdParams, FileListQuery, FileUploadFields, UpdateFileBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';

import * as service from './documents.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { resolveStorageKey } from '../../lib/file-storage.js';
import { buildCtx } from '../client-requests/client-requests.service.js';

/** HTTP translation for the file store (T-2601). Rules live in the service; the company comes from the session. */
async function ctxOf(request: FastifyRequest): Promise<service.DocumentsCtx> {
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

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.list(await ctxOf(request), request.query as FileListQuery));
}

export async function folders(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.folders(await ctxOf(request)));
}

const invalid = () => new AppError('DOCUMENT_FILE_MULTIPART_INVALID');

/**
 * `POST`: multipart. Text fields (`folder`, `note`) first, then 1-10 parts named `file`, each streamed straight to
 * storage. If anything fails, every file already stored is removed.
 */
export async function upload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await ctxOf(request);
  if (!request.isMultipart()) throw invalid();

  const raw: Record<string, string> = {};
  const stored: service.StoredUpload[] = [];
  let fields: FileUploadFields | null = null;
  try {
    for await (const part of request.parts({ limits: { fileSize: FILE_MAX_BYTES + 1, files: FILES_PER_UPLOAD + 1, fields: 5 } })) {
      if (part.type === 'field') {
        if (fields !== null) throw invalid();
        if (typeof part.value === 'string') raw[part.fieldname] = part.value;
        continue;
      }
      const stream = part.file;
      try {
        if (part.fieldname !== 'file' || stored.length >= FILES_PER_UPLOAD) throw invalid();
        fields ??= service.beginUpload(ctx, raw);
        stored.push(
          await service.storeFile(ctx, {
            filename: part.filename,
            mimetype: part.mimetype,
            stream,
            isTruncated: () => (stream as typeof stream & { truncated?: boolean }).truncated === true,
          }),
        );
      } finally {
        stream.resume();
      }
    }
    if (fields === null) throw invalid();
    const result = await service.commitUpload(ctx, fields, stored);
    await reply.status(HTTP_STATUS.CREATED).send(result);
  } catch (error) {
    await service.abandonUploads(stored.map((s) => s.storageKey), (m) => request.log.warn(m));
    if (error instanceof AppError) throw error;
    const code = (error as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') throw new AppError('DOCUMENT_FILE_TOO_LARGE', { maxBytes: FILE_MAX_BYTES });
    if (typeof code === 'string' && code.startsWith('FST_')) throw new AppError('DOCUMENT_FILE_MULTIPART_INVALID', undefined, { cause: error });
    throw error;
  }
}

const SAFE_INLINE = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

/** The stored file, never rendered by the server: attachment by default, nosniff, sandboxed CSP, private no-store. */
export async function content(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await ctxOf(request);
  const { source, id } = request.params as FileContentParams;
  const { inline } = request.query as FileContentQuery;
  const row = await service.getForContent(ctx, source, id);
  const path = resolveStorageKey(row.storageKey);
  const size = await stat(path).then(
    (s) => s.size,
    () => {
      request.log.error({ source, fileId: id }, 'Stored file missing from storage');
      throw new AppError('DOCUMENT_FILE_NOT_FOUND');
    },
  );
  const disposition = inline === '1' && SAFE_INLINE.has(row.contentType) ? 'inline' : 'attachment';
  const encoded = encodeURIComponent(row.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', row.contentType)
    .header('Content-Length', size)
    .header('Content-Disposition', `${disposition}; filename*=UTF-8''${encoded}`)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'private, no-store')
    .header('Content-Security-Policy', "sandbox; default-src 'none'")
    .send(createReadStream(path));
}

export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.update(await ctxOf(request), (request.params as FileIdParams).id, request.body as UpdateFileBody));
}

export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await service.remove(await ctxOf(request), (request.params as FileIdParams).id);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

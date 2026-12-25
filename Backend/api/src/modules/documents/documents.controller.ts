import { FILE_MAX_BYTES, FILES_PER_UPLOAD } from '@books/shared';
import type { FileContentParams, FileContentQuery, FileIdParams, FileListQuery, UpdateFileBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';

import * as service from './documents.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { uploadName } from '../../common/upload-name.js';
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
 * Reads a multipart upload: text fields first, then 1-10 parts named `file`, each streamed straight to storage. `begin`
 * checks the fields before the first byte is written. If anything fails, every file already stored is removed.
 */
export async function receiveFiles<F, R>(
  request: FastifyRequest,
  companyId: string,
  begin: (raw: Record<string, string>) => F,
  commit: (fields: F, stored: service.StoredUpload[]) => Promise<R>,
): Promise<R> {
  if (!request.isMultipart()) throw invalid();

  const raw: Record<string, string> = {};
  const stored: service.StoredUpload[] = [];
  let fields: { value: F } | null = null;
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
        fields ??= { value: begin(raw) };
        stored.push(
          await service.storeFile({ companyId }, {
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
    if (fields === null) throw invalid();
    return await commit(fields.value, stored);
  } catch (error) {
    await service.abandonUploads(stored.map((s) => s.storageKey), (m) => request.log.warn(m));
    if (error instanceof AppError) throw error;
    const code = (error as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') throw new AppError('DOCUMENT_FILE_TOO_LARGE', { maxBytes: FILE_MAX_BYTES });
    if (typeof code === 'string' && code.startsWith('FST_')) throw new AppError('DOCUMENT_FILE_MULTIPART_INVALID', undefined, { cause: error });
    throw error;
  }
}

export async function upload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await ctxOf(request);
  const result = await receiveFiles(request, ctx.companyId, (raw) => service.beginUpload(ctx, raw), (fields, stored) => service.commitUpload(ctx, fields, stored));
  await reply.status(HTTP_STATUS.CREATED).send(result);
}

const SAFE_INLINE = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

/** A stored file, never rendered by the server: attachment by default, nosniff, sandboxed CSP, private no-store. */
export async function sendStoredFile(
  request: FastifyRequest,
  reply: FastifyReply,
  file: { id: string; storageKey: string; fileName: string; contentType: string },
  inline: boolean,
): Promise<void> {
  const path = resolveStorageKey(file.storageKey);
  const size = await stat(path).then(
    (s) => s.size,
    () => {
      request.log.error({ fileId: file.id }, 'Stored file missing from storage');
      throw new AppError('DOCUMENT_FILE_NOT_FOUND');
    },
  );
  const disposition = inline && SAFE_INLINE.has(file.contentType) ? 'inline' : 'attachment';
  const encoded = encodeURIComponent(file.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', file.contentType)
    .header('Content-Length', size)
    .header('Content-Disposition', `${disposition}; filename*=UTF-8''${encoded}`)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'private, no-store')
    .header('Content-Security-Policy', "sandbox; default-src 'none'")
    .send(createReadStream(path));
}

export async function content(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await ctxOf(request);
  const { source, id } = request.params as FileContentParams;
  const { inline } = request.query as FileContentQuery;
  await sendStoredFile(request, reply, await service.getForContent(ctx, source, id), inline === '1');
}

export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.update(await ctxOf(request), (request.params as FileIdParams).id, request.body as UpdateFileBody));
}

export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await service.remove(await ctxOf(request), (request.params as FileIdParams).id);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

import { BOOK_IMPORT_MAX_FILES, BOOK_IMPORT_XML_MAX_BYTES, type BookImportListQuery, type BookImportRowsQuery, type ConfirmBookImportBody, type ImportPurpose, type UndoBookImportBody, type UpdateBookImportMappingBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './imports.books.service.js';
import { importFileTooLarge } from './imports.errors.js';
import type { ImportFile } from './imports.repository.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { uploadName } from '../../common/upload-name.js';

/** T-2101: HTTP translation only. The company always comes from the session, never from the client. */
interface IdParams {
  id: string;
}

function importsCtx(request: FastifyRequest): service.ImportsCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return {
    client: request.pg,
    companyId: request.tenancy.companyId,
    actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
    via: request.tenancy.via,
    tenancy: request.tenancy,
  };
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  importsCtx(request);
}

const fileProblem = (code: 'FILE_REQUIRED' | 'FILE_COUNT_INVALID' | 'FORMAT_INVALID', cause?: unknown): AppError =>
  new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code }] }, ...(cause !== undefined ? { cause } : {}) });

/** Multipart, 1 to 5 files in field `file`, streamed straight to storage (never buffered). */
export async function upload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = importsCtx(request);
  const { purpose } = request.query as { purpose: ImportPurpose };
  if (!request.isMultipart()) throw fileProblem('FILE_REQUIRED');
  const importId = service.newImportId();
  const files: ImportFile[] = [];
  try {
    for await (const part of request.parts({ limits: { fileSize: BOOK_IMPORT_XML_MAX_BYTES + 1, files: BOOK_IMPORT_MAX_FILES, fields: 3 } })) {
      if (part.type === 'field') continue;
      const stream = part.file;
      try {
        if (part.fieldname !== 'file') throw fileProblem('FILE_COUNT_INVALID');
        await service.storeFile(ctx, importId, { filename: uploadName(request, part.filename), stream, isTruncated: () => (stream as typeof stream & { truncated?: boolean }).truncated === true }, files);
      } finally {
        stream.resume();
      }
    }
    if (files.length === 0) throw fileProblem('FILE_REQUIRED');
    await reply.status(HTTP_STATUS.ACCEPTED).send(await service.create(ctx, importId, files, purpose));
  } catch (error) {
    // The transaction rolls back, so the stored files go too.
    await service.removeFiles(files, (m) => request.log.warn(m));
    if (error instanceof AppError) throw error;
    const code = (error as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') throw importFileTooLarge(BOOK_IMPORT_XML_MAX_BYTES);
    if (code === 'FST_FILES_LIMIT') throw fileProblem('FILE_COUNT_INVALID');
    if (typeof code === 'string' && code.startsWith('FST_')) throw fileProblem('FORMAT_INVALID', error);
    throw error;
  }
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.list(importsCtx(request), request.query as BookImportListQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.get(importsCtx(request), (request.params as IdParams).id));
}

export async function listRows(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listRows(importsCtx(request), (request.params as IdParams).id, request.query as BookImportRowsQuery));
}

export async function updateMapping(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.ACCEPTED).send(await service.updateMapping(importsCtx(request), (request.params as IdParams).id, request.body as UpdateBookImportMappingBody));
}

export async function confirm(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.ACCEPTED).send(await service.confirm(importsCtx(request), (request.params as IdParams).id, request.body as ConfirmBookImportBody));
}

export async function discard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.discard(importsCtx(request), (request.params as IdParams).id));
}

export async function undo(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.ACCEPTED).send(await service.undo(importsCtx(request), (request.params as IdParams).id, request.body as UndoBookImportBody));
}

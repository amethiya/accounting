import { PORTAL_FILES_PER_UPLOAD, PORTAL_UPLOAD_MAX_BYTES } from '@books/shared';
import type {
  BulkCustomerLoginBody,
  CreateCustomerLoginBody,
  CustomerSizeBody,
  PortalDownloadBody,
  PortalStatusBody,
  PortalUploadFields,
  PortalUploadListQuery,
  PortalUseBody,
  PracticeCustomerListQuery,
  PracticeUploadListQuery,
} from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { Readable } from 'node:stream';

import * as practice from './customer-portal.practice.service.js';
import * as uploads from './customer-portal.uploads.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { uploadName } from '../../common/upload-name.js';
import { resolveStorageKey } from '../../lib/file-storage.js';
import { buildCtx } from '../client-requests/client-requests.service.js';
import { expensesCtxOf } from '../expenses/expenses.documents.controller.js';

/** HTTP translation only. The company or the firm comes from the verified session, never from the body. */
interface IdParams {
  id: string;
}

export async function companyCtx(request: FastifyRequest): Promise<uploads.PortalCtx> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return buildCtx({ client: request.pg, companyId: request.tenancy.companyId, userId: request.auth.userId, ip: request.ip, requestId: request.id, tenancy: request.tenancy });
}
export async function firmCtx(request: FastifyRequest): Promise<practice.FirmCtx> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return practice.buildCtx({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy, ip: request.ip, requestId: request.id });
}

const attachment = (fileName: string): string => `filename*=UTF-8''${encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;

async function sendZip(reply: FastifyReply, zip: { stream: Readable; fileName: string }): Promise<void> {
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', 'application/zip')
    .header('Content-Disposition', `attachment; ${attachment(zip.fileName)}`)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'private, no-store')
    .send(zip.stream);
}

// ------------------------------------------------------------------ the company's papers

export async function summary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await uploads.summary(await companyCtx(request)));
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await uploads.list(await companyCtx(request), request.query as PortalUploadListQuery));
}

const invalid = () => new AppError('PORTAL_UPLOAD_MULTIPART_INVALID');

/** `POST`: multipart. Text fields (`kind`, `period`, `note`) first, then 1-20 parts named `file`, each streamed to storage. */
export async function upload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await companyCtx(request);
  if (!request.isMultipart()) throw invalid();
  const raw: Record<string, string> = {};
  const stored: uploads.StoredUpload[] = [];
  let fields: PortalUploadFields | null = null;
  try {
    for await (const part of request.parts({ limits: { fileSize: PORTAL_UPLOAD_MAX_BYTES + 1, files: PORTAL_FILES_PER_UPLOAD + 1, fields: 5 } })) {
      if (part.type === 'field') {
        if (fields !== null) throw invalid();
        if (typeof part.value === 'string') raw[part.fieldname] = part.value;
        continue;
      }
      const stream = part.file;
      try {
        if (part.fieldname !== 'file' || stored.length >= PORTAL_FILES_PER_UPLOAD) throw invalid();
        fields ??= uploads.parseFields(raw);
        stored.push(
          await uploads.storeFile(ctx, {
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
    const { response, drop } = await uploads.commitUpload(ctx, fields, stored);
    await uploads.removeStored(drop, (m) => request.log.warn(m));
    await reply.status(HTTP_STATUS.CREATED).send(response);
  } catch (error) {
    await uploads.removeStored(stored.map((s) => s.storageKey), (m) => request.log.warn(m));
    if (error instanceof AppError) throw error;
    const code = (error as { code?: string }).code;
    if (typeof code === 'string' && code.startsWith('FST_')) throw new AppError('PORTAL_UPLOAD_MULTIPART_INVALID', undefined, { cause: error });
    throw error;
  }
}

const SAFE_INLINE = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

/** The stored file, never rendered by the server: attachment by default, nosniff, sandboxed CSP, private no-store. */
export async function content(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const row = await uploads.getOne(await companyCtx(request), (request.params as IdParams).id);
  const { inline } = request.query as { inline?: '1' };
  const path = resolveStorageKey(row.storageKey);
  const size = await stat(path).then(
    (s) => s.size,
    () => {
      request.log.error({ uploadId: row.id }, 'Stored customer file missing from storage');
      throw new AppError('PORTAL_UPLOAD_NOT_FOUND');
    },
  );
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', row.contentType)
    .header('Content-Length', size)
    .header('Content-Disposition', `${inline === '1' && SAFE_INLINE.has(row.contentType) ? 'inline' : 'attachment'}; ${attachment(row.fileName)}`)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'private, no-store')
    .header('Content-Security-Policy', "sandbox; default-src 'none'")
    .send(createReadStream(path));
}

export async function download(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await companyCtx(request);
  await sendZip(reply, await uploads.zipOf(ctx.client, { companyId: ctx.companyId }, (request.body as PortalDownloadBody).ids));
}

export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await uploads.remove(await companyCtx(request), (request.params as IdParams).id);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function mark(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await uploads.mark(await companyCtx(request), request.body as PortalStatusBody));
}

export async function use(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { view } = await uploads.use(await companyCtx(request), await expensesCtxOf(request), (request.params as IdParams).id, request.body as PortalUseBody);
  await reply.status(HTTP_STATUS.OK).send(view);
}

// ------------------------------------------------------------------ the firm's side

export async function practiceUploads(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await practice.uploads(await firmCtx(request), request.query as PracticeUploadListQuery));
}

export async function practiceDownload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await firmCtx(request);
  await sendZip(reply, await uploads.zipOf(ctx.client, { firm: ctx.scope }, (request.body as PortalDownloadBody).ids));
}

export async function customers(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await practice.customers(await firmCtx(request), request.query as PracticeCustomerListQuery));
}

export async function setSize(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await practice.setSize(await firmCtx(request), request.body as CustomerSizeBody));
}

export async function logins(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await practice.logins(await firmCtx(request), (request.params as { companyId: string }).companyId));
}

/** Answers that carry a password are never stored by a browser or a proxy. */
const secret = (reply: FastifyReply, status: number): FastifyReply => reply.status(status).header('Cache-Control', 'private, no-store');

export async function createLogin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { companyId } = request.params as { companyId: string };
  await secret(reply, HTTP_STATUS.CREATED).send(await practice.createLogin(await firmCtx(request), companyId, request.body as CreateCustomerLoginBody));
}

export async function createLogins(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await secret(reply, HTTP_STATUS.OK).send(await practice.createLogins(await firmCtx(request), request.body as BulkCustomerLoginBody));
}

export async function resetPassword(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await secret(reply, HTTP_STATUS.OK).send(await practice.resetPassword(await firmCtx(request), (request.params as IdParams).id));
}

export async function turnOff(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await practice.turn(await firmCtx(request), (request.params as IdParams).id, false));
}

export async function turnOn(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await practice.turn(await firmCtx(request), (request.params as IdParams).id, true));
}

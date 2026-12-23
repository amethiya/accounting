import type { FileContentQuery, NoticeBody, NoticeCloseBody, NoticeFileParams, NoticeListQuery, NoticeReplyBody, NoticeUpdateBody, PracticeNoticeQuery, VersionBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './notices.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, moduleCtx } from '../../common/module-kit.js';
import { receiveFiles, sendStoredFile } from '../documents/documents.controller.js';

/** HTTP translation for tax notices. No business rule lives here. */
interface Id {
  id: string;
}
const tenancyOf = (request: FastifyRequest) => {
  if (!request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return request.tenancy;
};

export const list = action<unknown, NoticeListQuery>((ctx, { query }) => service.list(ctx, query));
export const summary = action((ctx) => service.summary(ctx));
export const get = action<Id>((ctx, { params }) => service.get(ctx, params.id));
export const reply = action<Id, unknown, NoticeReplyBody>((ctx, { params, body }) => service.reply(ctx, params.id, body));
export const close = action<Id, unknown, NoticeCloseBody>((ctx, { params, body }) => service.close(ctx, params.id, body));
export const reopen = action<Id, unknown, VersionBody>((ctx, { params, body }) => service.reopen(ctx, params.id, body.version));
export const removeFile = action<NoticeFileParams>((ctx, { params }) => service.removeFile(ctx, params.id, params.fileId));

export async function people(request: FastifyRequest, res: FastifyReply): Promise<void> {
  await res.status(HTTP_STATUS.OK).send(await service.people(await moduleCtx(request), tenancyOf(request)));
}
export async function create(request: FastifyRequest, res: FastifyReply): Promise<void> {
  await res.status(HTTP_STATUS.CREATED).send(await service.create(await moduleCtx(request), tenancyOf(request), request.body as NoticeBody));
}
export async function update(request: FastifyRequest, res: FastifyReply): Promise<void> {
  await res.status(HTTP_STATUS.OK).send(await service.update(await moduleCtx(request), tenancyOf(request), (request.params as Id).id, request.body as NoticeUpdateBody));
}
export async function addFiles(request: FastifyRequest, res: FastifyReply): Promise<void> {
  const ctx = await moduleCtx(request);
  const { id } = request.params as Id;
  await res.status(HTTP_STATUS.CREATED).send(await receiveFiles(request, ctx.companyId, service.beginUpload, (kind, stored) => service.addFiles(ctx, id, kind, stored)));
}
export async function fileContent(request: FastifyRequest, res: FastifyReply): Promise<void> {
  const { id, fileId } = request.params as NoticeFileParams;
  await sendStoredFile(request, res, await service.getFile(await moduleCtx(request), id, fileId), (request.query as FileContentQuery).inline === '1');
}

/** The firm comes from the verified scope (checked by `firmGuard`), never from the client. */
export async function listForFirm(request: FastifyRequest, res: FastifyReply): Promise<void> {
  const firmId = request.tenancy?.caFirmId;
  if (!request.pg || !request.auth || !firmId) throw new AppError('TENANCY_SCOPE_REQUIRED');
  await res.status(HTTP_STATUS.OK).send(await service.listForFirm({ client: request.pg, userId: request.auth.userId, firmId }, request.query as PracticeNoticeQuery));
}

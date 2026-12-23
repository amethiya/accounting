import type { AskSignOffBody, AskSignOffChangesBody, PracticeSignOffListQuery, SignOffKind, SignOffListQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './sign-offs.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { companyCtx, firmCtx } from '../customer-portal/customer-portal.controller.js';

/** HTTP translation only. The company or the firm comes from the verified session, never from the body. */
const idOf = (request: FastifyRequest): string => (request.params as { id: string }).id;

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.list(await companyCtx(request), request.query as SignOffListQuery));
}
export async function practiceList(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.practiceList(await firmCtx(request), request.query as PracticeSignOffListQuery));
}
export async function detail(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.detail(await companyCtx(request), idOf(request)));
}
export async function choices(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.choices(await companyCtx(request)));
}
export async function preview(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.preview(await companyCtx(request), request.query as { kind: SignOffKind; period: string }));
}
export async function ask(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await service.ask(await companyCtx(request), request.body as AskSignOffBody));
}
export async function approve(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.approve(await companyCtx(request), idOf(request)));
}
export async function askChanges(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.askChanges(await companyCtx(request), idOf(request), (request.body as AskSignOffChangesBody).note));
}
export async function cancel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.cancel(await companyCtx(request), idOf(request)));
}

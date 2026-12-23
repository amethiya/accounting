import type { RequestSupportAccessBody, SupportAccessQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './support-access.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** M46: HTTP translation only (HANDOFF §3.1). */
function ctxOf(request: FastifyRequest): service.SupportCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const { scopeType, companyId } = request.tenancy;
  if (scopeType === 'company' && companyId === null) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return { client: request.pg, tenancy: request.tenancy, actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id } };
}

const accessIdOf = (request: FastifyRequest) => (request.params as { accessId: string }).accessId;
const companyIdOf = (request: FastifyRequest) => (request.params as { id: string }).id;

export async function listForPlatform(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listForPlatform(ctxOf(request), request.query as SupportAccessQuery));
}

export async function requestAccess(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await service.requestAccess(ctxOf(request), request.body as RequestSupportAccessBody));
}

export async function finishOwn(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.finishOwn(ctxOf(request), accessIdOf(request)));
}

export async function listForCompany(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listForCompany(ctxOf(request), companyIdOf(request), request.query as SupportAccessQuery));
}

export async function approve(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.decide(ctxOf(request), companyIdOf(request), accessIdOf(request), 'approved'));
}

export async function decline(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.decide(ctxOf(request), companyIdOf(request), accessIdOf(request), 'declined'));
}

export async function endForCompany(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.endForCompany(ctxOf(request), companyIdOf(request), accessIdOf(request)));
}

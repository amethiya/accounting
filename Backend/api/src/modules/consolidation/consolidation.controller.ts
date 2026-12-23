import type { CompanyGroupBody, GroupAdjustmentBody, GroupCompanyOptionsQuery, GroupReportQuery, UpdateCompanyGroupBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './consolidation.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only. The person and the acting company come from the verified session, never from the client. */
function ctxOf(request: FastifyRequest): service.GroupCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return {
    client: request.pg,
    companyId: request.tenancy.companyId,
    tenancy: request.tenancy,
    actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
  };
}

const idOf = (request: FastifyRequest): string => (request.params as { id: string }).id;

export async function companyGuard(request: FastifyRequest): Promise<void> {
  ctxOf(request);
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listGroups(ctxOf(request)));
}

export async function options(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.companyOptions(ctxOf(request), (request.query as GroupCompanyOptionsQuery).search));
}

export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await service.createGroup(ctxOf(request), request.body as CompanyGroupBody));
}

export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.updateGroup(ctxOf(request), idOf(request), request.body as UpdateCompanyGroupBody));
}

export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await service.deleteGroup(ctxOf(request), idOf(request));
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function report(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.report(ctxOf(request), idOf(request), request.query as GroupReportQuery));
}

export async function listAdjustments(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listAdjustments(ctxOf(request), idOf(request)));
}

export async function addAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await service.addAdjustment(ctxOf(request), idOf(request), request.body as GroupAdjustmentBody));
}

export async function removeAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { adjustmentId } = request.params as { adjustmentId: string };
  await reply.status(HTTP_STATUS.OK).send(await service.removeAdjustment(ctxOf(request), idOf(request), adjustmentId));
}

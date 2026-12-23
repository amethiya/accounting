import type { ApprovalRuleBody, UpdateApprovalRuleBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './review.approvals.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only. The company comes from the verified session, never from the client. */
function rulesCtx(request: FastifyRequest): service.RulesCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return {
    client: request.pg,
    companyId: request.tenancy.companyId,
    actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
  };
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  rulesCtx(request);
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listRules(rulesCtx(request)));
}

export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await service.createRule(rulesCtx(request), request.body as ApprovalRuleBody));
}

export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = request.params as { id: string };
  await reply.status(HTTP_STATUS.OK).send(await service.updateRule(rulesCtx(request), id, request.body as UpdateApprovalRuleBody));
}

export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = request.params as { id: string };
  await reply.status(HTTP_STATUS.OK).send(await service.deleteRule(rulesCtx(request), id));
}

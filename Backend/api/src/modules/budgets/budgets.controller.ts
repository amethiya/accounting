import type { BudgetBody, BudgetReportQuery, CostCentreReportQuery, ListBudgetsQuery, UpdateBudgetBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './budgets.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import type { AccountingCtx } from '../accounting/accounting.types.js';

/** HTTP translation only. The company comes from the verified session, never from the client. */
function ctxOf(request: FastifyRequest): AccountingCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return {
    client: request.pg,
    companyId: request.tenancy.companyId,
    actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
  };
}

const idOf = (request: FastifyRequest): string => (request.params as { id: string }).id;

export async function companyGuard(request: FastifyRequest): Promise<void> {
  ctxOf(request);
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listBudgets(ctxOf(request), request.query as ListBudgetsQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.getBudget(ctxOf(request), idOf(request)));
}

export async function report(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.report(ctxOf(request), idOf(request), request.query as BudgetReportQuery));
}

export async function costCentreReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.costCentreReport(ctxOf(request), request.query as CostCentreReportQuery));
}

export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await service.createBudget(ctxOf(request), request.body as BudgetBody));
}

export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.updateBudget(ctxOf(request), idOf(request), request.body as UpdateBudgetBody));
}

export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await service.deleteBudget(ctxOf(request), idOf(request));
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

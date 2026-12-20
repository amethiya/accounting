import type { AllocationTargetType, OpenItemsQuery, SettlementsQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as settlements from './banking.settlement.service.js';
import type { BankingCtx } from './banking.types.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';

/** T-1602: HTTP translation for open items and settlement reads. Rules live in the service; no business logic here. */

/** Pre-validation shared by every banking route: a company scope is required. */
export async function companyGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
}

/** The review engine's context (company from the caller's session, never from the client), as the other modules build it. */
export async function bankingCtxOf(request: FastifyRequest): Promise<BankingCtx> {
  await companyGuard(request);
  const tenancy = request.tenancy!;
  return reviewService.buildReviewCtx({
    client: request.pg!,
    companyId: tenancy.companyId!,
    userId: request.auth!.userId,
    ip: request.ip,
    requestId: request.id,
    tenancy,
  });
}

export async function openItems(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await settlements.getOpenItems(ctx, request.query as OpenItemsQuery));
}

/** One handler per target type; the route's `requiredPermission` (the target module's view key) is the gate. */
export function settlementsFor(targetType: AllocationTargetType) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const ctx = await bankingCtxOf(request);
    const { ids } = request.query as SettlementsQuery;
    await reply.status(HTTP_STATUS.OK).send({ items: await settlements.getSettlements(ctx, targetType, ids) });
  };
}

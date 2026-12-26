import type { BusinessSummaryQuery, BusinessTopQuery, BusinessTrendsQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as gstService from './dashboard.gst.service.js';
import * as insights from './dashboard.insights.service.js';
import * as service from './dashboard.service.js';
import { ticker } from './dashboard.ticker.service.js';
import type { DashboardCaller, DashboardCtx } from './dashboard.types.js';
import { type AuthContext, type TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as rbacService from '../rbac/rbac.service.js';

/**
 * HTTP translation only. Company scope only (D3): the company id comes from the verified tenancy context, never
 * from the client; ca_firm / platform scope has none and is refused. Tile permissions are resolved against the
 * admitting assignment, fail-closed.
 */
export function scoped(request: FastifyRequest): { auth: AuthContext; tenancy: TenancyContext; ctx: DashboardCtx } {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return {
    auth: request.auth,
    tenancy: request.tenancy,
    ctx: {
      client: request.pg,
      companyId: request.tenancy.companyId,
      actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
      via: request.tenancy.via,
    },
  };
}

export async function callerOf(auth: AuthContext, tenancy: TenancyContext): Promise<DashboardCaller> {
  const keys = await rbacService.getRequestPermissions(auth.userId, tenancy);
  return { userId: auth.userId, permissions: new Set(keys) };
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  scoped(request);
}

export async function getBusinessSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await service.businessSummary(ctx, await callerOf(auth, tenancy), request.query as BusinessSummaryQuery));
}

export async function getBusinessTrends(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await service.businessTrends(ctx, await callerOf(auth, tenancy), request.query as BusinessTrendsQuery));
}

export async function getBusinessTop(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await insights.businessTop(ctx, await callerOf(auth, tenancy), request.query as BusinessTopQuery));
}

export async function getBusinessAlerts(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await insights.businessAlerts(ctx, await callerOf(auth, tenancy)));
}

export async function getBusinessGst(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await gstService.businessGst(ctx));
}

/** T-6709 */
export async function getTicker(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await ticker(ctx, await callerOf(auth, tenancy)));
}

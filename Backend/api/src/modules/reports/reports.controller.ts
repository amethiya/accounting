import type { ReportKey, ReportKeyParams } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './reports.service.js';
import type { ReportCaller, ReportCtx } from './reports.types.js';
import { permissionScopeOf, type AuthContext, type TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as rbacService from '../rbac/rbac.service.js';

/**
 * HTTP translation only. The caller's permissions are resolved against the ADMITTING assignment (T-0601 D4),
 * fail-closed. No route takes a company id from the client: it comes from the verified tenancy context.
 */
export function scoped(request: FastifyRequest): { auth: AuthContext; tenancy: TenancyContext; ctx: ReportCtx } {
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

export async function callerOf(auth: AuthContext, tenancy: TenancyContext): Promise<ReportCaller> {
  const scope = permissionScopeOf(tenancy);
  const keys = await rbacService.getEffectivePermissions(auth.userId, scope.scopeType, scope.scopeId);
  return { userId: auth.userId, permissions: new Set(keys) };
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  scoped(request);
}

export async function getCatalog(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await service.catalog(ctx, await callerOf(auth, tenancy)));
}

export async function putFavourite(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await service.addFavourite(ctx, await callerOf(auth, tenancy), (request.params as ReportKeyParams).key);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function deleteFavourite(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await service.removeFavourite(ctx, await callerOf(auth, tenancy), (request.params as ReportKeyParams).key);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

/** `GET /reports/<key>`: the query was validated by the route's Zod schema; access is checked in the service. */
export function makeRunHandler(key: ReportKey) {
  return async function handler(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { auth, tenancy, ctx } = scoped(request);
    await reply.status(HTTP_STATUS.OK).send(await service.runReport(ctx, await callerOf(auth, tenancy), key, request.query));
  };
}

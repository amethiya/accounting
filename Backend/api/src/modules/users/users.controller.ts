import type { MemberListQuery, ReactivateMemberBody, SetMemberRolesBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';

import * as service from './users.members.service.js';
import type { AuthContext, TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** Translates HTTP to service calls (HANDOFF §3.1): no business logic here. */

interface RequestCtx {
  pg: PoolClient;
  auth: AuthContext;
  tenancy: TenancyContext;
}

function requireCtx(request: FastifyRequest): RequestCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return { pg: request.pg, auth: request.auth, tenancy: request.tenancy };
}

function actorFrom(request: FastifyRequest): service.Actor {
  return {
    ...(request.auth?.userId !== undefined ? { userId: request.auth.userId } : {}),
    ip: request.ip,
    requestId: request.id,
  };
}

type CompanyParams = { id: string };
type CompanyUserParams = { id: string; userId: string };
type FirmParams = { firmId: string };
type FirmUserParams = { firmId: string; userId: string };
type PartnerParams = { partnerId: string };
type PartnerUserParams = { partnerId: string; userId: string };

/** A route family is a company, a CA firm or a partner; the handlers below are otherwise identical. */
type ScopeParams = CompanyParams | FirmParams | PartnerParams;

async function scopeOf(request: FastifyRequest<{ Params: ScopeParams }>, ctx: RequestCtx): Promise<service.MemberScope> {
  const params = request.params;
  if ('firmId' in params) return service.resolveFirmScope(ctx.pg, ctx.auth.userId, ctx.tenancy, params.firmId);
  if ('partnerId' in params) return service.resolvePartnerScope(ctx.pg, ctx.tenancy, params.partnerId);
  return service.resolveCompanyScope(ctx.tenancy, params.id);
}

export async function listMembers(request: FastifyRequest<{ Params: ScopeParams; Querystring: MemberListQuery }>, reply: FastifyReply) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  return reply.status(HTTP_STATUS.OK).send(await service.listMembers(ctx.pg, scope, ctx.auth.userId, request.query));
}

export async function getMember(request: FastifyRequest<{ Params: CompanyUserParams | FirmUserParams | PartnerUserParams }>, reply: FastifyReply) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  return reply.status(HTTP_STATUS.OK).send(await service.getMember(ctx.pg, scope, ctx.auth.userId, request.params.userId));
}

export async function listAssignableRoles(request: FastifyRequest<{ Params: ScopeParams }>, reply: FastifyReply) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  return reply.status(HTTP_STATUS.OK).send(await service.listAssignableRoles(ctx.pg, scope, ctx.auth.userId));
}

export async function setMemberRoles(
  request: FastifyRequest<{ Params: CompanyUserParams | FirmUserParams | PartnerUserParams; Body: SetMemberRolesBody }>,
  reply: FastifyReply,
) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  const result = await service.setMemberRoles(ctx.pg, scope, ctx.auth.userId, request.params.userId, request.body, actorFrom(request));
  return reply.status(HTTP_STATUS.OK).send(result);
}

export async function deactivateMember(request: FastifyRequest<{ Params: CompanyUserParams | FirmUserParams | PartnerUserParams }>, reply: FastifyReply) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  const result = await service.deactivateMember(ctx.pg, scope, ctx.auth.userId, request.params.userId, actorFrom(request));
  return reply.status(HTTP_STATUS.OK).send(result);
}

export async function reactivateMember(
  request: FastifyRequest<{ Params: CompanyUserParams | FirmUserParams | PartnerUserParams; Body: ReactivateMemberBody }>,
  reply: FastifyReply,
) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  const result = await service.reactivateMember(ctx.pg, scope, ctx.auth.userId, request.params.userId, request.body, actorFrom(request));
  return reply.status(HTTP_STATUS.OK).send(result);
}

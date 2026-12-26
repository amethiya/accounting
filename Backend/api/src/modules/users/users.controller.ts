import type { MemberListQuery, ReactivateMemberBody, SetMemberRolesBody, SignInQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';

import * as service from './users.members.service.js';
import { listSignIns as readSignIns } from './users.sign-ins.service.js';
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
/** Platform staff routes name no scope: there is one platform. */
type PlatformParams = Record<string, never>;
type PlatformUserParams = { userId: string };

/** A route family is a company, a CA firm, a partner or the platform; the handlers below are otherwise identical. */
type ScopeParams = CompanyParams | FirmParams | PartnerParams | PlatformParams;

async function scopeOf(request: { params: unknown }, ctx: RequestCtx): Promise<service.MemberScope> {
  const params = request.params as CompanyParams | FirmParams | PartnerParams | Record<string, unknown>;
  if ('firmId' in params) return service.resolveFirmScope(ctx.pg, ctx.auth.userId, ctx.tenancy, params.firmId as string);
  if ('partnerId' in params) return service.resolvePartnerScope(ctx.pg, ctx.tenancy, params.partnerId as string);
  if ('id' in params) return service.resolveCompanyScope(ctx.tenancy, params.id as string);
  return service.resolvePlatformScope(ctx.tenancy);
}

export async function listMembers(request: FastifyRequest<{ Params: ScopeParams; Querystring: MemberListQuery }>, reply: FastifyReply) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  return reply.status(HTTP_STATUS.OK).send(await service.listMembers(ctx.pg, scope, ctx.auth.userId, request.query));
}

export async function listSignIns(request: FastifyRequest<{ Params: ScopeParams; Querystring: SignInQuery }>, reply: FastifyReply) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  return reply.status(HTTP_STATUS.OK).send(await readSignIns(ctx.pg, scope, ctx.auth.userId, request.query));
}

export async function getMember(request: FastifyRequest<{ Params: CompanyUserParams | FirmUserParams | PartnerUserParams | PlatformUserParams }>, reply: FastifyReply) {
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
  request: FastifyRequest<{ Params: CompanyUserParams | FirmUserParams | PartnerUserParams | PlatformUserParams; Body: SetMemberRolesBody }>,
  reply: FastifyReply,
) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  const result = await service.setMemberRoles(ctx.pg, scope, ctx.auth.userId, request.params.userId, request.body, actorFrom(request));
  return reply.status(HTTP_STATUS.OK).send(result);
}

export async function deactivateMember(request: FastifyRequest<{ Params: CompanyUserParams | FirmUserParams | PartnerUserParams | PlatformUserParams }>, reply: FastifyReply) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  const result = await service.deactivateMember(ctx.pg, scope, ctx.auth.userId, request.params.userId, actorFrom(request));
  return reply.status(HTTP_STATUS.OK).send(result);
}

export async function reactivateMember(
  request: FastifyRequest<{ Params: CompanyUserParams | FirmUserParams | PartnerUserParams | PlatformUserParams; Body: ReactivateMemberBody }>,
  reply: FastifyReply,
) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  const result = await service.reactivateMember(ctx.pg, scope, ctx.auth.userId, request.params.userId, request.body, actorFrom(request));
  return reply.status(HTTP_STATUS.OK).send(result);
}

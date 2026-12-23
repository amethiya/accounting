import type { AcceptInvitationBody, CreateInvitationBody, InvitationListQuery, LookupInvitationBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';

import * as publicFlow from './users.invitations.public.js';
import * as service from './users.invitations.service.js';
import * as members from './users.members.service.js';
import type { AuthContext, TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from '../../lib/tokens.js';

/** HTTP to service only (HANDOFF §3.1). Company and firm route families share these handlers. */

interface RequestCtx {
  pg: PoolClient;
  auth: AuthContext;
  tenancy: TenancyContext;
}

function requireCtx(request: FastifyRequest): RequestCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return { pg: request.pg, auth: request.auth, tenancy: request.tenancy };
}

function actorFrom(request: FastifyRequest): members.Actor {
  return { ...(request.auth?.userId !== undefined ? { userId: request.auth.userId } : {}), ip: request.ip, requestId: request.id };
}

type ScopeParams = { id: string } | { firmId: string } | { partnerId: string } | Record<string, never>;
type InvitationParams = ScopeParams & { invitationId: string };

async function scopeOf(request: { params: unknown }, ctx: RequestCtx): Promise<members.MemberScope> {
  const params = request.params as Record<string, string>;
  if ('firmId' in params) return members.resolveFirmScope(ctx.pg, ctx.auth.userId, ctx.tenancy, params['firmId'] as string);
  if ('partnerId' in params) return members.resolvePartnerScope(ctx.pg, ctx.tenancy, params['partnerId'] as string);
  if ('id' in params) return members.resolveCompanyScope(ctx.tenancy, params['id'] as string);
  return members.resolvePlatformScope(ctx.tenancy);
}

export async function createInvitation(request: FastifyRequest<{ Params: ScopeParams; Body: CreateInvitationBody }>, reply: FastifyReply) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  return reply.status(HTTP_STATUS.CREATED).send(await service.createInvitation(ctx.pg, scope, ctx.auth.userId, request.body, actorFrom(request)));
}

export async function listInvitations(request: FastifyRequest<{ Params: ScopeParams; Querystring: InvitationListQuery }>, reply: FastifyReply) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  return reply.status(HTTP_STATUS.OK).send(await service.listInvitations(ctx.pg, scope, request.query));
}

export async function resendInvitation(request: FastifyRequest<{ Params: InvitationParams }>, reply: FastifyReply) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  return reply.status(HTTP_STATUS.OK).send(await service.resendInvitation(ctx.pg, scope, ctx.auth.userId, request.params.invitationId, actorFrom(request)));
}

export async function revokeInvitation(request: FastifyRequest<{ Params: InvitationParams }>, reply: FastifyReply) {
  const ctx = requireCtx(request);
  const scope = await scopeOf(request, ctx);
  return reply.status(HTTP_STATUS.OK).send(await service.revokeInvitation(ctx.pg, scope, ctx.auth.userId, request.params.invitationId, actorFrom(request)));
}

// ------------------------------------------------------------- public

function metaOf(request: FastifyRequest): publicFlow.PublicMeta {
  return { userAgent: request.headers['user-agent'] ?? null, ipAddress: request.ip, requestId: request.id };
}

export async function lookupInvitation(request: FastifyRequest<{ Body: LookupInvitationBody }>, reply: FastifyReply) {
  return reply.status(HTTP_STATUS.OK).send(await publicFlow.lookupInvitation(request.body.token));
}

export async function acceptInvitation(request: FastifyRequest<{ Body: AcceptInvitationBody }>, reply: FastifyReply) {
  const result = await publicFlow.acceptInvitation(request.body, metaOf(request));
  const accessToken = await reply.jwtSign(result.accessTokenPayload, { expiresIn: ACCESS_TOKEN_TTL_SECONDS });
  // The same shape as /auth/login; `defaultScope` is the invited scope.
  return reply.status(HTTP_STATUS.OK).send({
    accessToken,
    accessTokenExpiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
    refreshToken: result.refreshToken,
    refreshTokenExpiresInSeconds: REFRESH_TOKEN_TTL_SECONDS,
    user: result.user,
    defaultScope: result.defaultScope,
    permissions: result.permissions,
  });
}

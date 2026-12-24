import type {
  AccessListQuery,
  BulkClientsBody,
  CreateClientBody,
  EngagementListQuery,
  LinkClientBody,
  SetStaffBody,
} from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';

import { bulkCreateClients as runBulkCreateClients } from './tenancy.clients-bulk.service.js';
import * as service from './tenancy.engagements.service.js';
import type { Actor } from './tenancy.service.js';
import type { AuthContext, TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** Translates HTTP ↔ service (HANDOFF §3.1) — no business logic here. */

interface RequestCtx {
  pg: PoolClient;
  auth: AuthContext;
  tenancy: TenancyContext;
}

function requireCtx(request: FastifyRequest): RequestCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return { pg: request.pg, auth: request.auth, tenancy: request.tenancy };
}

function actorFrom(request: FastifyRequest): Actor {
  return {
    ...(request.auth?.userId !== undefined ? { userId: request.auth.userId } : {}),
    ip: request.ip,
    requestId: request.id,
  };
}

type FirmParams = { firmId: string };
type EngagementParams = { firmId: string; engagementId: string };
type AccessParams = { id: string; engagementId: string };

export async function listFirmClients(request: FastifyRequest<{ Params: FirmParams; Querystring: EngagementListQuery }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  return reply.status(HTTP_STATUS.OK).send(await service.listFirmClients(pg, auth.userId, tenancy, request.params.firmId, request.query));
}

export async function createClient(request: FastifyRequest<{ Params: FirmParams; Body: CreateClientBody }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  const result = await service.createClient(pg, auth.userId, tenancy, request.params.firmId, request.body, actorFrom(request));
  return reply.status(HTTP_STATUS.CREATED).send(result);
}

export async function bulkCreateClients(request: FastifyRequest<{ Params: FirmParams; Body: BulkClientsBody }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  return reply.status(HTTP_STATUS.OK).send(await runBulkCreateClients(pg, auth.userId, tenancy, request.params.firmId, request.body, actorFrom(request)));
}

export async function linkClient(request: FastifyRequest<{ Params: FirmParams; Body: LinkClientBody }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  const { engagement, created } = await service.linkClient(pg, auth.userId, tenancy, request.params.firmId, request.body, actorFrom(request));
  return reply.status(created ? HTTP_STATUS.CREATED : HTTP_STATUS.OK).send(engagement);
}

export async function endEngagement(request: FastifyRequest<{ Params: EngagementParams }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  const { firmId, engagementId } = request.params;
  return reply.status(HTTP_STATUS.OK).send(await service.endEngagement(pg, auth.userId, tenancy, firmId, engagementId, actorFrom(request)));
}

export async function setEngagementStaff(request: FastifyRequest<{ Params: EngagementParams; Body: SetStaffBody }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  const { firmId, engagementId } = request.params;
  return reply
    .status(HTTP_STATUS.OK)
    .send(await service.setEngagementStaff(pg, auth.userId, tenancy, firmId, engagementId, request.body, actorFrom(request)));
}

export async function listAccess(request: FastifyRequest<{ Params: { id: string }; Querystring: AccessListQuery }>, reply: FastifyReply) {
  const { pg, tenancy } = requireCtx(request);
  return reply.status(HTTP_STATUS.OK).send(await service.listAccess(pg, tenancy, request.params.id, request.query));
}

export async function revokeAccess(request: FastifyRequest<{ Params: AccessParams }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  return reply
    .status(HTTP_STATUS.OK)
    .send(await service.revokeAccess(pg, auth.userId, tenancy, request.params.id, request.params.engagementId, actorFrom(request)));
}

export async function restoreAccess(request: FastifyRequest<{ Params: AccessParams }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  return reply
    .status(HTTP_STATUS.OK)
    .send(await service.restoreAccess(pg, auth.userId, tenancy, request.params.id, request.params.engagementId, actorFrom(request)));
}

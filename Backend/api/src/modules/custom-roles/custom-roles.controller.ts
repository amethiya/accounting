import type { CreateCustomRoleBody, PartnerClientRolesBody, UpdateCustomRoleBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './custom-roles.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as members from '../users/users.members.service.js';

/** HTTP translation only. The company, firm or partner in the path is checked against the caller's real reach. */
interface Params {
  id?: string;
  firmId?: string;
  partnerId?: string;
  roleId?: string;
}

function ctxOf(request: FastifyRequest): service.RolesCtx & { tenancy: NonNullable<FastifyRequest['tenancy']> } {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return { client: request.pg, tenancy: request.tenancy, actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id } };
}

async function ownerOf(request: FastifyRequest, ctx: ReturnType<typeof ctxOf>): Promise<service.OwnerScope> {
  const { id, firmId } = request.params as Params;
  if (firmId !== undefined) return { ...(await members.resolveFirmScope(ctx.client, ctx.actor.userId, ctx.tenancy, firmId)), kind: 'ca_firm' };
  return { ...members.resolveCompanyScope(ctx.tenancy, id!), kind: 'company' };
}

async function partnerOf(request: FastifyRequest, ctx: ReturnType<typeof ctxOf>): Promise<string> {
  return (await members.resolvePartnerScope(ctx.client, ctx.tenancy, (request.params as Params).partnerId!)).id;
}

const roleIdOf = (request: FastifyRequest): string => (request.params as Params).roleId!;

export async function catalogue(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = ctxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.getCatalogue(ctx, await ownerOf(request, ctx)));
}

export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = ctxOf(request);
  await reply.status(HTTP_STATUS.CREATED).send(await service.createRole(ctx, await ownerOf(request, ctx), request.body as CreateCustomRoleBody));
}

export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = ctxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.updateRole(ctx, await ownerOf(request, ctx), roleIdOf(request), request.body as UpdateCustomRoleBody));
}

export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = ctxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.deleteRole(ctx, await ownerOf(request, ctx), roleIdOf(request)));
}

export async function clientRoles(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = ctxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.getClientRoles(ctx, await partnerOf(request, ctx)));
}

export async function saveClientRoles(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = ctxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.setClientRoles(ctx, await partnerOf(request, ctx), request.body as PartnerClientRolesBody));
}

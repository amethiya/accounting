import type { AdminBusinessQuery, AdminFirmQuery, AdminUsageQuery, AdminUserAction, AdminUserQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './platform-admin.service.js';
import { callerPermissions } from '../../common/caller-permissions.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** M46: HTTP translation only. Every route here is for the platform's own people: a partner holds some of the same keys and is refused. */
async function ctxOf(request: FastifyRequest): Promise<service.AdminCtx> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'platform') throw new AppError('TENANCY_SCOPE_FORBIDDEN');
  return { client: request.pg, permissions: await callerPermissions(request), actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id } };
}

const answer = <T>(reply: FastifyReply, body: T) => reply.status(HTTP_STATUS.OK).send(body);

export async function home(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await answer(reply, await service.getHome(await ctxOf(request)));
}
export async function listFirms(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await answer(reply, await service.listFirms(await ctxOf(request), request.query as AdminFirmQuery));
}
export async function getFirm(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await answer(reply, await service.getFirm(await ctxOf(request), (request.params as { firmId: string }).firmId));
}
export async function listBusinesses(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await answer(reply, await service.listBusinesses(await ctxOf(request), request.query as AdminBusinessQuery));
}
export async function listUsers(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await answer(reply, await service.listUsers(await ctxOf(request), request.query as AdminUserQuery));
}
export const actOnUser = (action: AdminUserAction) => async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const meta = { userAgent: request.headers['user-agent'] ?? null, ipAddress: request.ip, requestId: request.id };
  await answer(reply, await service.actOnUser(await ctxOf(request), (request.params as { userId: string }).userId, action, meta));
};
export async function usage(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await answer(reply, await service.getUsage(await ctxOf(request), request.query as AdminUsageQuery));
}

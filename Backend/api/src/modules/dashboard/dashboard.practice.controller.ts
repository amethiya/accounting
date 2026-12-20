import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './dashboard.practice.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only. The firm comes from the verified `X-Scope: ca_firm:<id>`, never from the client. */
export async function firmGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'ca_firm' || request.tenancy.caFirmId === null) throw new AppError('TENANCY_SCOPE_FORBIDDEN');
}

export async function getPracticeDashboard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const view = await service.practiceDashboard({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy, ip: request.ip, requestId: request.id });
  await reply.status(HTTP_STATUS.OK).send(view);
}

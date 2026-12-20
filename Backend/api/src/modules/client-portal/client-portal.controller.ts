import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './client-portal.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as clientRequests from '../client-requests/client-requests.service.js';

/**
 * HTTP translation only (HANDOFF section 3.1). The company comes from the session (`request.tenancy`), never from the
 * client; a caller with no company gets a typed 403 before anything runs.
 */
export async function companyGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
}

export async function home(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await companyGuard(request);
  const ctx = await clientRequests.buildCtx({
    client: request.pg!,
    companyId: request.tenancy!.companyId!,
    userId: request.auth!.userId,
    ip: request.ip,
    requestId: request.id,
    tenancy: request.tenancy!,
  });
  await reply.status(HTTP_STATUS.OK).send(await service.home(ctx));
}

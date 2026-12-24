import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './retention.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only. Platform-scope callers only: a company or partner scope holding `settings.view` gets 403. */
export async function getRetention(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'platform') throw new AppError('TENANCY_SCOPE_FORBIDDEN');
  await reply.status(HTTP_STATUS.OK).send(await service.getOverview(request.pg));
}

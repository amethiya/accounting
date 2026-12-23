import type { PracticeYearEndQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './accounting.year-end.practice.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** The firm comes from the verified `X-Scope: ca_firm:<id>`; any other scope gets a typed 403 before the query is parsed. */
export async function firmGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'ca_firm' || request.tenancy.caFirmId === null) throw new AppError('TENANCY_SCOPE_REQUIRED');
}

export async function status(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const ctx = service.buildCtx({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy });
  await reply.status(HTTP_STATUS.OK).send(await service.status(ctx, request.query as PracticeYearEndQuery));
}

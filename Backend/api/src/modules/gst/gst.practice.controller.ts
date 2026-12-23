import type { PracticeGstAnnualQuery, PracticeGstStatusQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as annual from './gst.annual.service.js';
import * as service from './gst.practice.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/**
 * HTTP translation only. The firm comes from the verified `X-Scope: ca_firm:<id>` (`request.tenancy`), never from the
 * client; any other scope gets a typed 403 before the query is parsed.
 */
export async function firmGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'ca_firm' || request.tenancy.caFirmId === null) throw new AppError('TENANCY_SCOPE_REQUIRED');
}

export async function status(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const ctx = service.buildCtx({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy });
  await reply.status(HTTP_STATUS.OK).send(await service.status(ctx, request.query as PracticeGstStatusQuery));
}

/** T-5803: the yearly return (GSTR-9) of every client. */
export async function annualStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const ctx = service.buildCtx({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy });
  await reply.status(HTTP_STATUS.OK).send(await annual.board(ctx, request.query as PracticeGstAnnualQuery));
}

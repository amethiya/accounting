import type { OnboardPartnerBody, PartnerSummaryQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './partners.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** M44: HTTP translation for /admin/partners. Only platform and partner scopes work with partners; the service answers any other
 * scope as the partner routes in tenancy do: an empty list, 404 for one partner, 403 for a write. */
function ctxOf(request: FastifyRequest): service.PartnersCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const { scopeType, companyId } = request.tenancy;
  if (scopeType === 'company' && companyId === null) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return { client: request.pg, tenancy: request.tenancy, actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id } };
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listPartners(ctxOf(request), request.query as PartnerSummaryQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.getPartner(ctxOf(request), (request.params as { partnerId: string }).partnerId));
}

export async function checkSlug(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.checkSlug(ctxOf(request), (request.query as { slug: string }).slug));
}

export async function onboard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await service.onboardPartner(ctxOf(request), request.body as OnboardPartnerBody));
}

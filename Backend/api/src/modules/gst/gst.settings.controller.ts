import type { SetRateClassificationsBody, SetUnitMappingsBody, UpdateGstSettingsBody, GstRulesAsOfQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as rules from './gst.rules.service.js';
import * as service from './gst.settings.service.js';
import type { GstCtx } from './gst.types.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/**
 * HTTP translation only (HANDOFF §3.1). The company always comes from the request's session, never from the client; a
 * caller with no company gets a typed 403 before any body is parsed.
 */
export function gstCtx(request: FastifyRequest): GstCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return {
    client: request.pg,
    companyId: request.tenancy.companyId,
    actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
  };
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  gstCtx(request);
}

export async function getSettings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.getSettings(gstCtx(request)));
}

export async function putSettings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.updateSettings(gstCtx(request), request.body as UpdateGstSettingsBody));
}

export async function getRateClassifications(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listRateClassifications(gstCtx(request)));
}

export async function putRateClassifications(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.setRateClassifications(gstCtx(request), request.body as SetRateClassificationsBody));
}

export async function getUnitMappings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listUnitMappings(gstCtx(request)));
}

export async function putUnitMappings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.setUnitMappings(gstCtx(request), request.body as SetUnitMappingsBody));
}

export async function getUqcCodes(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = gstCtx(request);
  await reply.status(HTTP_STATUS.OK).send({ items: await rules.listUqcCodes(ctx.client) });
}

export async function getRules(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = gstCtx(request);
  await reply.status(HTTP_STATUS.OK).send(await rules.getRulesAsOf(ctx.client, (request.query as GstRulesAsOfQuery).asOf));
}

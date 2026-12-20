import type { FastifyReply, FastifyRequest } from 'fastify';

import type { SetTemplateBody, SetYearSeriesBody } from './numbering.schema.js';
import * as service from './numbering.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only. The company always comes from the session (`X-Company-Id` admitted by tenancy), never the body. */
function ctxOf(request: FastifyRequest): service.NumberingCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return {
    client: request.pg,
    companyId: request.tenancy.companyId,
    actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
  };
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  ctxOf(request);
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listSeries(ctxOf(request)));
}

export async function putTemplate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { seriesKey } = request.params as { seriesKey: string };
  await reply.status(HTTP_STATUS.OK).send(await service.setTemplate(ctxOf(request), seriesKey, request.body as SetTemplateBody));
}

export async function putYearSeries(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { financialYearId, seriesKey } = request.params as { financialYearId: string; seriesKey: string };
  await reply.status(HTTP_STATUS.OK).send(await service.setYearSeries(ctxOf(request), financialYearId, seriesKey, request.body as SetYearSeriesBody));
}

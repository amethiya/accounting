import type { BillFirmFeesBody, FirmFeeListQuery, SaveFirmFeeSettingsBody, SetFirmFeesBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as billing from './firm-fees.billing.service.js';
import * as service from './firm-fees.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { salesCtxOf } from '../sales/sales.documents.controller.js';

/** HTTP translation only. The firm comes from the verified `X-Scope: ca_firm:<id>`, never from the client. */
export async function firmGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'ca_firm' || request.tenancy.caFirmId === null) throw new AppError('TENANCY_SCOPE_REQUIRED');
}
async function ctxOf(request: FastifyRequest): Promise<service.FirmFeesCtx> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return service.buildCtx({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy, ip: request.ip, requestId: request.id });
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.list(await ctxOf(request), request.query as FirmFeeListQuery));
}
export async function setFees(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await service.setFees(await ctxOf(request), request.body as SetFirmFeesBody);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}
export async function removeFee(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await service.removeFee(await ctxOf(request), (request.params as { companyId: string }).companyId, (request.query as { version: number }).version);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}
export async function options(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.options(await ctxOf(request), (request.query as { companyId?: string }).companyId));
}
export async function saveSettings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await service.saveSettings(await ctxOf(request), request.body as SaveFirmFeeSettingsBody);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}
export async function bill(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await billing.billMonth(await salesCtxOf(request), request.body as BillFirmFeesBody));
}

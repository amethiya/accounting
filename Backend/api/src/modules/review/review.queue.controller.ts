import type { QueueClientsQuery, QueueListQuery, QueueSummaryQuery, UpdateFirmReviewSettingsBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as queue from './review.queue.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/**
 * HTTP translation only (HANDOFF §3.1). The firm comes from the verified
 * `X-Scope: ca_firm:<id>` (`request.tenancy`), never from the client; any
 * other scope gets a typed 403 before the query is parsed.
 */
async function queueCtx(request: FastifyRequest): Promise<queue.QueueCtx> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return queue.buildQueueCtx({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy, ip: request.ip, requestId: request.id });
}

export async function firmGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'ca_firm' || request.tenancy.caFirmId === null) throw new AppError('TENANCY_SCOPE_REQUIRED');
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await queue.listQueue(await queueCtx(request), request.query as QueueListQuery));
}

export async function summary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await queue.getSummary(await queueCtx(request), request.query as QueueSummaryQuery));
}

export async function clients(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await queue.listClients(await queueCtx(request), request.query as QueueClientsQuery));
}

export async function getSettings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await queue.getSettings(await queueCtx(request)));
}

export async function putSettings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await queue.updateSettings(await queueCtx(request), request.body as UpdateFirmReviewSettingsBody));
}

import type { WebsiteLeadCreate, WebsiteLeadListQuery, WebsiteLeadStatusUpdate } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './website-leads.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { pool } from '../../db/client.js';

/** T-5002: HTTP translation only. The staff calls are platform scope only: a company or partner holding `tasks.*` gets 403. */
function ctxOf(request: FastifyRequest): service.LeadsCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'platform') throw new AppError('TENANCY_SCOPE_FORBIDDEN');
  return { client: request.pg, actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id } };
}

const idOf = (request: FastifyRequest) => (request.params as { id: string }).id;

export async function submit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await service.submit(pool, request.body as WebsiteLeadCreate);
  await reply.status(HTTP_STATUS.CREATED).send({ received: true });
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.list(ctxOf(request), request.query as WebsiteLeadListQuery));
}

export async function changeStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.changeStatus(ctxOf(request), idOf(request), (request.body as WebsiteLeadStatusUpdate).status));
}

export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await service.remove(ctxOf(request), idOf(request));
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

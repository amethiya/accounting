import type {
  ClientRequestIdParams,
  ClientRequestListQuery,
  CreateClientRequestBody,
  ReplyClientRequestBody,
  TransitionClientRequestBody,
  UpdateClientRequestBody,
} from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './client-requests.service.js';
import type { ClientRequestCtx } from './client-requests.types.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/**
 * HTTP translation only (HANDOFF section 3.1). The company always comes from the request's session
 * (`request.tenancy`), never from the client; a caller with no company gets a typed 403 before any body is parsed.
 * Each route declares its `tasks.*` key; the service re-checks it against the admitting assignment's set.
 */
async function ctxOf(request: FastifyRequest): Promise<ClientRequestCtx> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return service.buildCtx({
    client: request.pg,
    companyId: request.tenancy.companyId,
    userId: request.auth.userId,
    ip: request.ip,
    requestId: request.id,
    tenancy: request.tenancy,
  });
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
}

const idOf = (request: FastifyRequest): string => (request.params as ClientRequestIdParams).id;

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.list(await ctxOf(request), request.query as ClientRequestListQuery));
}

export async function counts(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.counts(await ctxOf(request)));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.get(await ctxOf(request), idOf(request)));
}

export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await service.create(await ctxOf(request), request.body as CreateClientRequestBody));
}

export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.update(await ctxOf(request), idOf(request), request.body as UpdateClientRequestBody));
}

export async function postMessage(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await service.reply(await ctxOf(request), idOf(request), request.body as ReplyClientRequestBody));
}

export async function resolve(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.resolve(await ctxOf(request), idOf(request), request.body as TransitionClientRequestBody));
}

export async function cancel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.cancel(await ctxOf(request), idOf(request), request.body as TransitionClientRequestBody));
}

export async function reopen(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.reopen(await ctxOf(request), idOf(request), request.body as TransitionClientRequestBody));
}

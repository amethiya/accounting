import type { CreateTaskBody, CreateTaskRuleBody, TaskClientsQuery, TaskListQuery, TaskPeopleQuery, UpdateTaskBody, UpdateTaskRuleBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as rules from './tasks.rules.service.js';
import * as service from './tasks.service.js';
import type { TasksCtx } from './tasks.types.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only (HANDOFF section 3.1). The firm comes from the verified `X-Scope: ca_firm:<id>`, never from the client. */
async function ctxOf(request: FastifyRequest): Promise<TasksCtx> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return service.buildCtx({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy, ip: request.ip, requestId: request.id });
}

export async function firmGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'ca_firm' || request.tenancy.caFirmId === null) throw new AppError('TENANCY_SCOPE_REQUIRED');
}

const idOf = (request: FastifyRequest): string => (request.params as { id: string }).id;

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.list(await ctxOf(request), request.query as TaskListQuery));
}
export async function summary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.summary(await ctxOf(request)));
}
export async function people(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.people(await ctxOf(request), (request.query as TaskPeopleQuery).companyId));
}
export async function clients(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.clients(await ctxOf(request), request.tenancy!, request.query as TaskClientsQuery));
}
export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.get(await ctxOf(request), idOf(request)));
}
export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await service.create(await ctxOf(request), request.body as CreateTaskBody));
}
export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.update(await ctxOf(request), idOf(request), request.body as UpdateTaskBody));
}
export async function remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await service.remove(await ctxOf(request), idOf(request));
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function listRules(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await rules.list(await ctxOf(request)));
}
export async function createRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await rules.create(await ctxOf(request), request.body as CreateTaskRuleBody));
}
export async function updateRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await rules.update(await ctxOf(request), idOf(request), request.body as UpdateTaskRuleBody));
}
export async function removeRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await rules.remove(await ctxOf(request), idOf(request));
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

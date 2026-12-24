import type { ExpenseRecurringBody, ExpenseRecurringListQuery, UpdateExpenseRecurringBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { expensesCtxOf } from './expenses.documents.controller.js';
import * as service from './expenses.recurring.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { envelopeFor } from '../../plugins/error-handler.plugin.js';

/** HTTP translation for recurring expenses (T-1506). The rules, and the feature and state checks, are the service's. */
interface IdParams {
  id: string;
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.list(ctx, request.query as ExpenseRecurringListQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.get(ctx, (request.params as IdParams).id));
}

export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.CREATED).send({ profile: await service.create(ctx, request.body as ExpenseRecurringBody) });
}

export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  const { expectedVersion, ...body } = request.body as UpdateExpenseRecurringBody;
  await reply.status(HTTP_STATUS.OK).send({ profile: await service.update(ctx, (request.params as IdParams).id, body, expectedVersion) });
}

export async function pause(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send({ profile: await service.pause(ctx, (request.params as IdParams).id, (request.body as { expectedVersion: number }).expectedVersion) });
}

export async function resume(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send({ profile: await service.resume(ctx, (request.params as IdParams).id, request.body as { expectedVersion: number; catchUp?: boolean }) });
}

export async function end(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send({ profile: await service.end(ctx, (request.params as IdParams).id, (request.body as { expectedVersion: number }).expectedVersion) });
}

/**
 * `expenses.create`. A save failure pauses the profile (T-1506 D6) and answers with that save's own error.
 * The error is sent as a reply rather than thrown, because a thrown error rolls the request transaction
 * back and the pause with it; the envelope is the error handler's own.
 */
export async function runNow(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  const result = await service.runNow(ctx, (request.params as IdParams).id);
  if (!result.ok) {
    request.log.warn({ reason: result.error.reason }, 'Recurring run-now failed; the profile was paused');
    await reply.status(result.error.statusCode).send(envelopeFor(result.error));
    return;
  }
  await reply.status(HTTP_STATUS.OK).send({ profile: result.profile, generated: result.generated });
}

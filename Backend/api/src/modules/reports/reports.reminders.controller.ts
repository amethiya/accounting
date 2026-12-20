import type { ReminderListQuery, ReminderPreviewBody, ReminderTemplateBody, ReminderTemplateQuery, SendReminderBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { callerOf, scoped } from './reports.controller.js';
import * as service from './reports.reminders.service.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only (T-1712). The company comes from the verified tenancy context, never the client. */

export async function preview(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await service.preview(ctx, await callerOf(auth, tenancy), tenancy, (request.body as ReminderPreviewBody).partyId));
}

export async function send(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.ACCEPTED).send(await service.send(ctx, await callerOf(auth, tenancy), tenancy, request.body as SendReminderBody));
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await service.list(ctx, await callerOf(auth, tenancy), request.query as ReminderListQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await service.get(ctx, await callerOf(auth, tenancy), (request.params as { id: string }).id));
}

export async function getTemplate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await service.getTemplate(ctx, await callerOf(auth, tenancy), request.query as ReminderTemplateQuery));
}

export async function putTemplate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await service.putTemplate(ctx, await callerOf(auth, tenancy), request.body as ReminderTemplateBody));
}

export async function resetTemplate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await service.resetTemplate(ctx, await callerOf(auth, tenancy), request.query as ReminderTemplateQuery);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

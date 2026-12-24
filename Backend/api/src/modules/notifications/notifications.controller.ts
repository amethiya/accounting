import type { NotificationListQuery, PhoneBody, UpdateNotificationPreferencesBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './notifications.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only. The user is always the session's own; no id is ever taken from the client. */
function ctxOf(request: FastifyRequest): service.NotificationCtx {
  if (!request.auth || !request.pg || !request.tenancy) throw new AppError('AUTH_REQUIRED');
  return { client: request.pg, userId: request.auth.userId, sessionId: request.auth.sessionId, tenancy: request.tenancy };
}

export const list = async (request: FastifyRequest<{ Querystring: NotificationListQuery }>, reply: FastifyReply) =>
  reply.status(HTTP_STATUS.OK).send(await service.list(ctxOf(request), request.query));

export const unreadCount = async (request: FastifyRequest, reply: FastifyReply) => reply.status(HTTP_STATUS.OK).send(await service.unreadCount(ctxOf(request)));

export const read = async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) =>
  reply.status(HTTP_STATUS.OK).send(await service.read(ctxOf(request), request.params.id));

export const readAll = async (request: FastifyRequest, reply: FastifyReply) => {
  await service.readAll(ctxOf(request));
  return reply.status(HTTP_STATUS.NO_CONTENT).send();
};

export const preferences = async (request: FastifyRequest, reply: FastifyReply) => reply.status(HTTP_STATUS.OK).send(await service.preferences(ctxOf(request)));

export const updatePreferences = async (request: FastifyRequest<{ Body: UpdateNotificationPreferencesBody }>, reply: FastifyReply) =>
  reply.status(HTTP_STATUS.OK).send(await service.updatePreferences(ctxOf(request), request.body));

export const savePhone = async (request: FastifyRequest<{ Body: PhoneBody }>, reply: FastifyReply) => {
  await service.savePhone(ctxOf(request), request.body);
  return reply.status(HTTP_STATUS.NO_CONTENT).send();
};

export const removePhone = async (request: FastifyRequest, reply: FastifyReply) => {
  await service.removePhone(ctxOf(request));
  return reply.status(HTTP_STATUS.NO_CONTENT).send();
};

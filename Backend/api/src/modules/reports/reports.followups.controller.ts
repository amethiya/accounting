import type { FollowUpBody, FollowUpCloseBody, FollowUpListQuery, FollowUpUpdateBody, OutstandingSide } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { callerOf, scoped } from './reports.controller.js';
import * as service from './reports.followups.service.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only (T-1712). The side comes from the route (which declares the side's key), never the client. */

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await service.list(ctx, await callerOf(auth, tenancy), request.query as FollowUpListQuery));
}

export async function summary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  await reply.status(HTTP_STATUS.OK).send(await service.summary(ctx, await callerOf(auth, tenancy)));
}

export function makeCreate(side: OutstandingSide) {
  return async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { auth, tenancy, ctx } = scoped(request);
    await reply.status(HTTP_STATUS.CREATED).send(await service.create(ctx, await callerOf(auth, tenancy), tenancy, side, request.body as FollowUpBody));
  };
}

export function makeUpdate(side: OutstandingSide) {
  return async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { auth, tenancy, ctx } = scoped(request);
    await reply
      .status(HTTP_STATUS.OK)
      .send(await service.update(ctx, await callerOf(auth, tenancy), tenancy, side, (request.params as { id: string }).id, request.body as FollowUpUpdateBody));
  };
}

export function makeClose(side: OutstandingSide) {
  return async function close(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { auth, tenancy, ctx } = scoped(request);
    await reply
      .status(HTTP_STATUS.OK)
      .send(await service.close(ctx, await callerOf(auth, tenancy), side, (request.params as { id: string }).id, request.body as FollowUpCloseBody));
  };
}

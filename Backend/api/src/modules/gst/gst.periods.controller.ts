import type { GstReturnListQuery, GstReturnParams, TransitionGstReturnBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './gst.periods.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only (T-1908): the company comes from the session, never the client. */
export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listForFy(gstCtx(request), request.query as GstReturnListQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const p = request.params as GstReturnParams;
  await reply.status(HTTP_STATUS.OK).send(await service.getPeriod(gstCtx(request), p.type, p.period));
}

export async function drift(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const p = request.params as GstReturnParams;
  await reply.status(HTTP_STATUS.OK).send(await service.getDrift(gstCtx(request), p.type, p.period));
}

const act =
  (action: 'prepare' | 'unprepare' | 'file' | 'reopen') =>
  async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const p = request.params as GstReturnParams;
    await reply.status(HTTP_STATUS.OK).send(await service.transition(gstCtx(request), action, p.type, p.period, request.body as TransitionGstReturnBody));
  };

export const prepare = act('prepare');
export const unprepare = act('unprepare');
export const file = act('file');
export const reopen = act('reopen');

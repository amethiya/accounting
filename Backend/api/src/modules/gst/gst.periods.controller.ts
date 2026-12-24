import type { GstReturnListQuery, GstReturnParams, SaveGstAnnualReturnBody, TransitionGstReturnBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as annual from './gst.annual.service.js';
import * as service from './gst.periods.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as rbacService from '../rbac/rbac.service.js';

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

export async function saveAnnual(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = gstCtx(request);
  const keys = await rbacService.getRequestPermissions(ctx.actor.userId, request.tenancy!);
  await reply.status(HTTP_STATUS.OK).send(await annual.save(ctx, keys, (request.params as { fy: number }).fy, request.body as SaveGstAnnualReturnBody));
}

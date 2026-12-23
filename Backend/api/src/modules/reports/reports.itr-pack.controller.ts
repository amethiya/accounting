import type { ItrPackExportBody, ItrPackInfoQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { callerOf, scoped } from './reports.controller.js';
import { send } from './reports.export.controller.js';
import * as service from './reports.itr-pack.service.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only (T-2005). */
export async function getInfo(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  const info = await service.getInfo(ctx, await callerOf(auth, tenancy), tenancy, (request.query as ItrPackInfoQuery).financialYearId);
  await reply.status(HTTP_STATUS.OK).send(info);
}

export async function exportPack(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { auth, tenancy, ctx } = scoped(request);
  const file = await service.exportPack(ctx, await callerOf(auth, tenancy), tenancy, request.body as ItrPackExportBody, request.headers['accept-language']);
  await send(reply, file);
}

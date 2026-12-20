import type { Gstr1SectionQuery, Gstr1SummaryQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './gst.gstr1.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { HTTP_STATUS } from '../../common/http.js';

export async function getSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.getSummary(gstCtx(request), (request.query as Gstr1SummaryQuery).period));
}

export async function getSection(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { section } = request.params as { section: string };
  await reply.status(HTTP_STATUS.OK).send(await service.getSection(gstCtx(request), section, request.query as Gstr1SectionQuery));
}

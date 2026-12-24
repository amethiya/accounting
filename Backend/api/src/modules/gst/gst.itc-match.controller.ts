import type { ItcCandidateQuery, ItcMatchQuery, ItcMatchSummaryQuery, MakeDraftBillsBody, SetItcDecisionBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as draftBills from './gst.draft-bills.service.js';
import * as service from './gst.itc-match.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { HTTP_STATUS } from '../../common/http.js';
import { moduleCtx } from '../../common/module-kit.js';

/** T-1906: HTTP translation for the ITC match endpoints. Rules live in the service; no business logic here. */
interface RowKeyParams {
  rowKey: string;
}

export async function getSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.getSummary(gstCtx(request), (request.query as ItcMatchSummaryQuery).period));
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.list(gstCtx(request), request.query as ItcMatchQuery));
}

export async function listCandidates(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.listCandidates(gstCtx(request), request.query as ItcCandidateQuery));
}

export async function makeDraftBills(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await draftBills.makeDraftBills(gstCtx(request), await moduleCtx(request), request.body as MakeDraftBillsBody));
}

export async function setDecision(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply
    .status(HTTP_STATUS.OK)
    .send(await service.setDecision(gstCtx(request), (request.params as RowKeyParams).rowKey, request.body as SetItcDecisionBody));
}

export async function clearDecision(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.clearDecision(gstCtx(request), (request.params as RowKeyParams).rowKey));
}

import type { CloseYearBody, ReopenYearBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { accountingCtx, hasProfitFigureKeys, policyCtxOf, requireProfitFigureKeys } from './accounting.controller.js';
import type { IdParams } from './accounting.schema.js';
import { carryForward } from './accounting.year-end.carry-forward.js';
import * as close from './accounting.year-end.close.js';
import * as service from './accounting.year-end.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { assertPracticeControlled, isPracticeControlled } from '../review/review.service.js';

/**
 * HTTP translation only. The route holds the first key; the profit-figure keys (Q-RPT-01 A) and the rule that a
 * practice-managed company is closed by its firm (Q-YE-04 A) are decided here.
 */
export async function getOverview(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = accountingCtx(request);
  const view = await service.getOverview(ctx, (request.params as IdParams).id, {
    showProfit: await hasProfitFigureKeys(rc),
    practiceControlled: await isPracticeControlled(policyCtxOf(rc), 'manual_voucher'),
  });
  await reply.status(HTTP_STATUS.OK).send(view);
}

export async function closeYear(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = accountingCtx(request);
  await requireProfitFigureKeys(rc);
  await assertPracticeControlled(policyCtxOf(rc), 'manual_voucher');
  const { id } = request.params as IdParams;
  await close.closeYear(ctx, id, request.body as CloseYearBody);
  await reply.status(HTTP_STATUS.OK).send(await service.getOverview(ctx, id, { showProfit: true, practiceControlled: false }));
}

export async function reopenYear(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = accountingCtx(request);
  await assertPracticeControlled(policyCtxOf(rc), 'manual_voucher');
  const { id } = request.params as IdParams;
  await close.reopenYear(ctx, id, (request.body as ReopenYearBody).reason);
  await reply.status(HTTP_STATUS.OK).send(await service.getOverview(ctx, id, { showProfit: await hasProfitFigureKeys(rc), practiceControlled: false }));
}

export async function getCarryForward(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = accountingCtx(request);
  await requireProfitFigureKeys(rc);
  await reply.status(HTTP_STATUS.OK).send(await carryForward(ctx, (request.params as IdParams).id));
}

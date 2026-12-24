import type { OnAccountListQuery, PutVoucherSettlementsBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { policyCtxOf } from './banking.documents.controller.js';
import * as service from './banking.on-account.service.js';
import { bankingCtxOf } from './banking.settlements.controller.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';

export { companyGuard } from './banking.settlements.controller.js';

/** T-4203: HTTP translation for settle-on-account. Rules live in the service; the company comes from the session. */

interface VoucherParams {
  voucherId: string;
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.listOnAccount(ctx, request.query as OnAccountListQuery));
}

export async function detail(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  const { voucherId } = request.params as VoucherParams;
  await reply.status(HTTP_STATUS.OK).send(await service.getVoucherSettlements(ctx, voucherId));
}

/** `banking.edit`; matching posted money is a posted change in a practice-controlled company (D5, Q-REV-19 A). */
export async function put(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  const { voucherId } = request.params as VoucherParams;
  await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), await service.settlementDocType(ctx, voucherId));
  await reply.status(HTTP_STATUS.OK).send(await service.putVoucherSettlements(ctx, voucherId, request.body as PutVoucherSettlementsBody));
}

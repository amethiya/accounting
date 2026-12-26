import type { CreateBillBody, PriceHistoryQuery, PurchasePostBody, PurchaseVoidBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as bills from './purchase.bills.service.js';
import { idempotencyOf, policyCtxOf, purchaseCtxOf, requireKey } from './purchase.documents.controller.js';
import * as core from './purchase.documents.service.js';
import * as purchaseReview from './purchase.review.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';

/**
 * HTTP translation for the bill-only endpoints (T-1402 #1, #4, #6, #8). The shared handlers
 * (list, detail, update, discard) come from `makePurchaseDocumentController`.
 */
interface IdParams {
  id: string;
}

const TYPE = 'purchase_bill';

export async function defaults(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await core.getDefaults(ctx));
}

export async function priceHistory(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await core.priceHistory(ctx, request.query as PriceHistoryQuery));
}

/** `purchase.create`; `post: true` also needs `purchase.approve`, the direct-post gate (D5) and `confirmed: true`. */
export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { post: shouldPost, confirmed, ...body } = request.body as CreateBillBody;
  if (shouldPost) {
    requireKey(ctx, 'purchase.approve');
    await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
    if (confirmed !== true) throw new AppError('REVIEW_NOT_CONFIRMED');
  }
  const created = await core.createDraft(ctx, bills.BILL_SPEC, body, { idempotency: idempotencyOf(request) });
  if (created.replayed) {
    const document = await core.getDetail(ctx, bills.BILL_SPEC, created.id);
    await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
    return;
  }
  if (shouldPost) await reviewService.assertNoApprovalRule(policyCtxOf(ctx), TYPE, created.id);
  const warnings = shouldPost ? (await bills.post(ctx, created.id, { expectedVersion: 1 })).warnings : undefined;
  const document = await core.getDetail(ctx, bills.BILL_SPEC, created.id);
  await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: warnings ?? document.issues.warnings });
}

/** `purchase.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export async function post(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id } = request.params as IdParams;
  await purchaseReview.assertNotUnderReview(ctx, bills.BILL_SPEC, id);
  await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
  await reviewService.assertNoApprovalRule(policyCtxOf(ctx), TYPE, id);
  const { expectedVersion } = request.body as PurchasePostBody;
  const { warnings } = await bills.post(ctx, id, { expectedVersion });
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, bills.BILL_SPEC, id), warnings });
}

/** `purchase.delete`; a posted change in a practice-controlled company is the managing firm's (D8). */
export async function voidBill(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id } = request.params as IdParams;
  await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), TYPE);
  const { warnings } = await bills.voidBill(ctx, id, request.body as PurchaseVoidBody);
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, bills.BILL_SPEC, id), warnings });
}

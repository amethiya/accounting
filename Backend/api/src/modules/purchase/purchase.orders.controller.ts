import type { CreatePurchaseOrderBody, PurchaseConversionBody, PurchaseConversionCandidatesQuery, PurchaseIssueBody, PurchaseOrderCloseBody, PurchaseVoidBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { BILL_SPEC } from './purchase.bills.service.js';
import * as conversions from './purchase.conversions.service.js';
import { idempotencyOf, makePurchaseDocumentController, policyCtxOf, purchaseCtxOf, requireKey } from './purchase.documents.controller.js';
import * as core from './purchase.documents.service.js';
import * as orders from './purchase.orders.service.js';
import * as purchaseReview from './purchase.review.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';

/**
 * HTTP translation for purchase orders and conversions (T-1404). The shared handlers (list, detail,
 * update, discard) come from `makePurchaseDocumentController`; the decisions a route's single
 * `requiredPermission` cannot express live here: the direct-issue key (D2, Q-PUR-16 A), the review
 * gates and the idempotency key. The rules are in the services.
 */
interface IdParams {
  id: string;
}

const SPEC = orders.PURCHASE_ORDER_SPEC;
const shared = makePurchaseDocumentController(SPEC);

export const list = shared.list;
export const get = shared.get;
export const update = shared.update;
export const discard = shared.discard;

/** `purchase.create`; `issue: true` also needs the direct-post gate (Q-PUR-16 A: `purchase.create` holders issue directly). */
export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { issue, ...body } = request.body as CreatePurchaseOrderBody;
  await orders.assertFeature(ctx);
  if (issue) {
    requireKey(ctx, 'purchase.create');
    await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), SPEC.reviewType);
  }
  const created = await core.createDraft(ctx, SPEC, body, { idempotency: idempotencyOf(request) });
  if (created.replayed) {
    const document = await core.getDetail(ctx, SPEC, created.id);
    await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
    return;
  }
  if (issue) await reviewService.assertNoApprovalRule(policyCtxOf(ctx), SPEC.reviewType, created.id);
  const warnings = issue ? (await orders.issue(ctx, created.id, { expectedVersion: 1 })).warnings : undefined;
  const document = await core.getDetail(ctx, SPEC, created.id);
  await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: warnings ?? document.issues.warnings });
}

/** The route holds `purchase.create`; the direct-post gate and the review lock apply here. */
export async function issue(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id } = request.params as IdParams;
  await purchaseReview.assertNotUnderReview(ctx, SPEC, id);
  await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), SPEC.reviewType);
  await reviewService.assertNoApprovalRule(policyCtxOf(ctx), SPEC.reviewType, id);
  const { warnings } = await orders.issue(ctx, id, request.body as PurchaseIssueBody);
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, SPEC, id), warnings });
}

/** `purchase.delete`; voiding an issued order in a practice-controlled company is the managing firm's. */
export async function voidOrder(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id } = request.params as IdParams;
  await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), SPEC.reviewType);
  await orders.voidOrder(ctx, id, request.body as PurchaseVoidBody);
  const document = await core.getDetail(ctx, SPEC, id);
  await reply.status(HTTP_STATUS.OK).send({ document, warnings: [] });
}

export async function close(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id } = request.params as IdParams;
  await orders.closeOrder(ctx, id, request.body as PurchaseOrderCloseBody);
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, SPEC, id) });
}

export async function reopen(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id } = request.params as IdParams;
  await orders.reopenOrder(ctx, id, request.body as PurchaseOrderCloseBody);
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, SPEC, id) });
}

// ------------------------------------------------------------------ conversions

/** `purchase.create` and the `purchase_orders` feature (checked in the service). The result is a bill draft. */
export async function convert(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const result = await conversions.convert(ctx, request.body as PurchaseConversionBody);
  const document = await core.getDetail(ctx, BILL_SPEC, result.id);
  await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: [...result.warnings, ...document.issues.warnings] });
}

export async function candidates(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await conversions.candidates(ctx, request.query as PurchaseConversionCandidatesQuery));
}


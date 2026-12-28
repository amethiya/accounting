import type { CreateInvoiceBody, CustomerStandingQuery, PriceHistoryQuery, SalesPostBody, SalesVoidBody, SetInvoiceAgentBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as agents from './sales.agents.service.js';
import { idempotencyOf, policyCtxOf, requireKey, salesCtxOf } from './sales.documents.controller.js';
import * as core from './sales.documents.service.js';
import * as invoices from './sales.invoices.service.js';
import * as salesReview from './sales.review.js';
import * as scanToPay from './sales.scan-to-pay.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';

/**
 * HTTP translation for the invoice-only endpoints (T-1302 #1, #4, #6, #8, #9). The shared
 * handlers (list, detail, update, discard) come from `makeSalesDocumentController`.
 */
interface IdParams {
  id: string;
}

const TYPE = 'sales_invoice';

export async function defaults(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await core.getDefaults(ctx));
}

export async function priceHistory(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await core.priceHistory(ctx, request.query as PriceHistoryQuery));
}

export async function customerStanding(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await core.customerStanding(ctx, (request.query as CustomerStandingQuery).customerId));
}

export async function paymentCode(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  if (!request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  await reply.status(HTTP_STATUS.OK).send(await scanToPay.paymentCode(ctx, request.tenancy, (request.params as IdParams).id));
}

/** `sales.create`; `post: true` also needs `sales.approve`, the direct-post gate (D5) and `confirmed: true`. */
export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const { post: shouldPost, confirmed, ...body } = request.body as CreateInvoiceBody;
  if (shouldPost) {
    requireKey(ctx, 'sales.approve');
    await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
    if (confirmed !== true) throw new AppError('REVIEW_NOT_CONFIRMED');
  }
  const created = await core.createDraft(ctx, invoices.INVOICE_SPEC, body, { idempotency: idempotencyOf(request) });
  if (created.replayed) {
    const document = await core.getDetail(ctx, invoices.INVOICE_SPEC, created.id);
    await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
    return;
  }
  if (shouldPost) await reviewService.assertNoApprovalRule(policyCtxOf(ctx), TYPE, created.id);
  const warnings = shouldPost ? (await invoices.post(ctx, created.id, { expectedVersion: 1 })).warnings : undefined;
  const document = await core.getDetail(ctx, invoices.INVOICE_SPEC, created.id);
  await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: warnings ?? document.issues.warnings });
}

/** `sales.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export async function post(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const { id } = request.params as IdParams;
  await salesReview.assertNotUnderReview(ctx, invoices.INVOICE_SPEC, id);
  await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
  await reviewService.assertNoApprovalRule(policyCtxOf(ctx), TYPE, id);
  const { expectedVersion } = request.body as SalesPostBody;
  const { warnings } = await invoices.post(ctx, id, { expectedVersion });
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, invoices.INVOICE_SPEC, id), warnings });
}

/** `sales.delete`; a posted change in a practice-controlled company is the managing firm's (D8). */
export async function voidInvoice(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const { id } = request.params as IdParams;
  await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), TYPE);
  const { warnings } = await invoices.voidInvoice(ctx, id, request.body as SalesVoidBody);
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, invoices.INVOICE_SPEC, id), warnings });
}

export async function copy(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const created = await invoices.copyInvoice(ctx, (request.params as IdParams).id);
  await reply.status(HTTP_STATUS.CREATED).send({ document: await core.getDetail(ctx, invoices.INVOICE_SPEC, created.id) });
}

/** Who brought a posted sale. It is not on the bill and posts nothing, so no review or practice gate applies. */
export async function setAgent(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const { id } = request.params as IdParams;
  await agents.setInvoiceAgent(ctx, id, request.body as SetInvoiceAgentBody);
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, invoices.INVOICE_SPEC, id) });
}

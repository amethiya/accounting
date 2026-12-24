import type { ConversionBody, ConversionCandidatesQuery, IssueDocumentBody, OrderCloseBody, QuotationOutcomeBody, SalesVoidBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as conversions from './sales.conversions.service.js';
import { idempotencyOf, makeSalesDocumentController, policyCtxOf, requireKey, salesCtxOf } from './sales.documents.controller.js';
import * as core from './sales.documents.service.js';
import { INVOICE_SPEC } from './sales.invoices.service.js';
import * as orders from './sales.orders.service.js';
import * as salesReview from './sales.review.js';
import type { SalesTypeSpec } from './sales.types.js';
import { HTTP_STATUS } from '../../common/http.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import * as reviewService from '../review/review.service.js';

/**
 * HTTP translation for quotations, orders and challans (T-1304). The shared handlers (list, detail,
 * update, discard) come from `makeSalesDocumentController`; the decisions a route's single
 * `requiredPermission` cannot express live here: the direct-issue key (D2), the review gates and
 * the idempotency key. The rules are in the services.
 */
interface IdParams {
  id: string;
}

/** D2: who may issue directly. Quotations and orders need `sales.create` (Q-SAL-14 A); a challan moves stock, so `sales.approve` (Q-SAL-13 A). */
const ISSUE_KEY: Readonly<Record<string, PermissionKey>> = {
  quotation: 'sales.create',
  proforma_invoice: 'sales.create',
  sales_order: 'sales.create',
  delivery_challan: 'sales.approve',
};

export function makeOrdersController(spec: SalesTypeSpec) {
  const shared = makeSalesDocumentController(spec);
  const issueKey = ISSUE_KEY[spec.docType]!;
  return {
    ...shared,

    /** `sales.create`; `issue: true` also needs the D2 key and the direct-post gate. */
    async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const ctx = await salesCtxOf(request);
      const { issue, ...body } = request.body as core.SalesBody & { issue: boolean };
      await orders.assertCanCreate(ctx, spec);
      if (issue) {
        requireKey(ctx, issueKey);
        await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), spec.reviewType);
      }
      const created = await core.createDraft(ctx, spec, body, { idempotency: idempotencyOf(request) });
      if (created.replayed) {
        const document = await core.getDetail(ctx, spec, created.id);
        await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
        return;
      }
      if (issue) await reviewService.assertNoApprovalRule(policyCtxOf(ctx), spec.reviewType, created.id);
      const warnings = issue ? (await orders.issue(ctx, spec, created.id, { expectedVersion: 1 })).warnings : undefined;
      const document = await core.getDetail(ctx, spec, created.id);
      await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: warnings ?? document.issues.warnings });
    },

    /** The route holds the D2 key; the direct-post gate and the review lock apply here. */
    async issue(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const ctx = await salesCtxOf(request);
      const { id } = request.params as IdParams;
      await salesReview.assertNotUnderReview(ctx, spec, id);
      await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), spec.reviewType);
      await reviewService.assertNoApprovalRule(policyCtxOf(ctx), spec.reviewType, id);
      const { warnings } = await orders.issue(ctx, spec, id, request.body as IssueDocumentBody);
      await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, spec, id), warnings });
    },

    /** `sales.delete`; voiding an issued document in a practice-controlled company is the managing firm's. */
    async voidDocument(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const ctx = await salesCtxOf(request);
      const { id } = request.params as IdParams;
      await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), spec.reviewType);
      const { warnings } = await orders.voidDocument(ctx, spec, id, request.body as SalesVoidBody);
      await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, spec, id), warnings });
    },
  };
}

export const quotationController = makeOrdersController(orders.QUOTATION_SPEC);
export const proformaController = makeOrdersController(orders.PROFORMA_SPEC);
export const orderController = makeOrdersController(orders.SALES_ORDER_SPEC);
export const challanController = makeOrdersController(orders.CHALLAN_SPEC);

export async function setOutcome(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const { id } = request.params as IdParams;
  await salesReview.assertNotUnderReview(ctx, orders.QUOTATION_SPEC, id);
  await orders.setQuotationOutcome(ctx, id, request.body as QuotationOutcomeBody);
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, orders.QUOTATION_SPEC, id) });
}

export async function closeOrder(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const { id } = request.params as IdParams;
  await orders.closeOrder(ctx, id, request.body as OrderCloseBody);
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, orders.SALES_ORDER_SPEC, id) });
}

export async function reopenOrder(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const { id } = request.params as IdParams;
  await orders.reopenOrder(ctx, id, request.body as OrderCloseBody);
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, orders.SALES_ORDER_SPEC, id) });
}

// ------------------------------------------------------------------ conversions

export async function convert(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const result = await conversions.convert(ctx, request.body as ConversionBody);
  const spec = result.targetType === 'sales_invoice' ? INVOICE_SPEC : orders.specOf(result.targetType);
  const document = await core.getDetail(ctx, spec, result.id);
  await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: [...result.warnings, ...document.issues.warnings] });
}

export async function candidates(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await conversions.candidates(ctx, request.query as ConversionCandidatesQuery));
}

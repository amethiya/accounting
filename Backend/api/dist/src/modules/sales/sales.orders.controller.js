import * as conversions from './sales.conversions.service.js';
import { idempotencyOf, makeSalesDocumentController, policyCtxOf, requireKey, salesCtxOf } from './sales.documents.controller.js';
import * as core from './sales.documents.service.js';
import { INVOICE_SPEC } from './sales.invoices.service.js';
import * as orders from './sales.orders.service.js';
import * as salesReview from './sales.review.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';
/** D2: who may issue directly. Quotations and orders need `sales.create` (Q-SAL-14 A); a challan moves stock, so `sales.approve` (Q-SAL-13 A). */
const ISSUE_KEY = {
    quotation: 'sales.create',
    sales_order: 'sales.create',
    delivery_challan: 'sales.approve',
};
export function makeOrdersController(spec) {
    const shared = makeSalesDocumentController(spec);
    const issueKey = ISSUE_KEY[spec.docType];
    return {
        ...shared,
        /** `sales.create`; `issue: true` also needs the D2 key and the direct-post gate. */
        async create(request, reply) {
            const ctx = await salesCtxOf(request);
            const { issue, ...body } = request.body;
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
            const warnings = issue ? (await orders.issue(ctx, spec, created.id, { expectedVersion: 1 })).warnings : undefined;
            const document = await core.getDetail(ctx, spec, created.id);
            await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: warnings ?? document.issues.warnings });
        },
        /** The route holds the D2 key; the direct-post gate and the review lock apply here. */
        async issue(request, reply) {
            const ctx = await salesCtxOf(request);
            const { id } = request.params;
            await salesReview.assertNotUnderReview(ctx, spec, id);
            await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), spec.reviewType);
            const { warnings } = await orders.issue(ctx, spec, id, request.body);
            await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, spec, id), warnings });
        },
        /** `sales.delete`; voiding an issued document in a practice-controlled company is the managing firm's. */
        async voidDocument(request, reply) {
            const ctx = await salesCtxOf(request);
            const { id } = request.params;
            await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), spec.reviewType);
            const { warnings } = await orders.voidDocument(ctx, spec, id, request.body);
            await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, spec, id), warnings });
        },
    };
}
export const quotationController = makeOrdersController(orders.QUOTATION_SPEC);
export const orderController = makeOrdersController(orders.SALES_ORDER_SPEC);
export const challanController = makeOrdersController(orders.CHALLAN_SPEC);
export async function setOutcome(request, reply) {
    const ctx = await salesCtxOf(request);
    const { id } = request.params;
    await salesReview.assertNotUnderReview(ctx, orders.QUOTATION_SPEC, id);
    await orders.setQuotationOutcome(ctx, id, request.body);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, orders.QUOTATION_SPEC, id) });
}
export async function closeOrder(request, reply) {
    const ctx = await salesCtxOf(request);
    const { id } = request.params;
    await orders.closeOrder(ctx, id, request.body);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, orders.SALES_ORDER_SPEC, id) });
}
export async function reopenOrder(request, reply) {
    const ctx = await salesCtxOf(request);
    const { id } = request.params;
    await orders.reopenOrder(ctx, id, request.body);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, orders.SALES_ORDER_SPEC, id) });
}
// ------------------------------------------------------------------ conversions
export async function convert(request, reply) {
    const ctx = await salesCtxOf(request);
    const result = await conversions.convert(ctx, request.body);
    const spec = result.targetType === 'sales_order' ? orders.SALES_ORDER_SPEC : result.targetType === 'delivery_challan' ? orders.CHALLAN_SPEC : INVOICE_SPEC;
    const document = await core.getDetail(ctx, spec, result.id);
    await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: [...result.warnings, ...document.issues.warnings] });
}
export async function candidates(request, reply) {
    const ctx = await salesCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await conversions.candidates(ctx, request.query));
}
//# sourceMappingURL=sales.orders.controller.js.map
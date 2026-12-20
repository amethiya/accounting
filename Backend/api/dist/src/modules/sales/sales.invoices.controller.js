import { idempotencyOf, policyCtxOf, requireKey, salesCtxOf } from './sales.documents.controller.js';
import * as core from './sales.documents.service.js';
import * as invoices from './sales.invoices.service.js';
import * as salesReview from './sales.review.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';
const TYPE = 'sales_invoice';
export async function defaults(request, reply) {
    const ctx = await salesCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await core.getDefaults(ctx));
}
/** `sales.create`; `post: true` also needs `sales.approve`, the direct-post gate (D5) and `confirmed: true`. */
export async function create(request, reply) {
    const ctx = await salesCtxOf(request);
    const { post: shouldPost, confirmed, ...body } = request.body;
    if (shouldPost) {
        requireKey(ctx, 'sales.approve');
        await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
        if (confirmed !== true)
            throw new AppError('REVIEW_NOT_CONFIRMED');
    }
    const created = await core.createDraft(ctx, invoices.INVOICE_SPEC, body, { idempotency: idempotencyOf(request) });
    if (created.replayed) {
        const document = await core.getDetail(ctx, invoices.INVOICE_SPEC, created.id);
        await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
        return;
    }
    const warnings = shouldPost ? (await invoices.post(ctx, created.id, { expectedVersion: 1 })).warnings : undefined;
    const document = await core.getDetail(ctx, invoices.INVOICE_SPEC, created.id);
    await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: warnings ?? document.issues.warnings });
}
/** `sales.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export async function post(request, reply) {
    const ctx = await salesCtxOf(request);
    const { id } = request.params;
    await salesReview.assertNotUnderReview(ctx, invoices.INVOICE_SPEC, id);
    await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
    const { expectedVersion } = request.body;
    const { warnings } = await invoices.post(ctx, id, { expectedVersion });
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, invoices.INVOICE_SPEC, id), warnings });
}
/** `sales.delete`; a posted change in a practice-controlled company is the managing firm's (D8). */
export async function voidInvoice(request, reply) {
    const ctx = await salesCtxOf(request);
    const { id } = request.params;
    await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), TYPE);
    const { warnings } = await invoices.voidInvoice(ctx, id, request.body);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, invoices.INVOICE_SPEC, id), warnings });
}
export async function copy(request, reply) {
    const ctx = await salesCtxOf(request);
    const created = await invoices.copyInvoice(ctx, request.params.id);
    await reply.status(HTTP_STATUS.CREATED).send({ document: await core.getDetail(ctx, invoices.INVOICE_SPEC, created.id) });
}
//# sourceMappingURL=sales.invoices.controller.js.map
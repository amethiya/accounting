import * as bills from './purchase.bills.service.js';
import { idempotencyOf, policyCtxOf, purchaseCtxOf, requireKey } from './purchase.documents.controller.js';
import * as core from './purchase.documents.service.js';
import * as purchaseReview from './purchase.review.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';
const TYPE = 'purchase_bill';
export async function defaults(request, reply) {
    const ctx = await purchaseCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await core.getDefaults(ctx));
}
/** `purchase.create`; `post: true` also needs `purchase.approve`, the direct-post gate (D5) and `confirmed: true`. */
export async function create(request, reply) {
    const ctx = await purchaseCtxOf(request);
    const { post: shouldPost, confirmed, ...body } = request.body;
    if (shouldPost) {
        requireKey(ctx, 'purchase.approve');
        await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
        if (confirmed !== true)
            throw new AppError('REVIEW_NOT_CONFIRMED');
    }
    const created = await core.createDraft(ctx, bills.BILL_SPEC, body, { idempotency: idempotencyOf(request) });
    if (created.replayed) {
        const document = await core.getDetail(ctx, bills.BILL_SPEC, created.id);
        await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
        return;
    }
    const warnings = shouldPost ? (await bills.post(ctx, created.id, { expectedVersion: 1 })).warnings : undefined;
    const document = await core.getDetail(ctx, bills.BILL_SPEC, created.id);
    await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: warnings ?? document.issues.warnings });
}
/** `purchase.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export async function post(request, reply) {
    const ctx = await purchaseCtxOf(request);
    const { id } = request.params;
    await purchaseReview.assertNotUnderReview(ctx, bills.BILL_SPEC, id);
    await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
    const { expectedVersion } = request.body;
    const { warnings } = await bills.post(ctx, id, { expectedVersion });
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, bills.BILL_SPEC, id), warnings });
}
/** `purchase.delete`; a posted change in a practice-controlled company is the managing firm's (D8). */
export async function voidBill(request, reply) {
    const ctx = await purchaseCtxOf(request);
    const { id } = request.params;
    await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), TYPE);
    const { warnings } = await bills.voidBill(ctx, id, request.body);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, bills.BILL_SPEC, id), warnings });
}
//# sourceMappingURL=purchase.bills.controller.js.map
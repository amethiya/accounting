import { idempotencyOf, policyCtxOf } from './banking.documents.controller.js';
import * as core from './banking.documents.service.js';
import * as bankingReview from './banking.review.js';
import { bankingCtxOf } from './banking.settlements.controller.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';
const DOC_TYPE = 'contra';
export async function list(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await core.listContras(ctx, request.query));
}
export async function get(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await core.getDetail(ctx, request.params.id, DOC_TYPE));
}
/** `banking.create`; `post: true` also needs `banking.approve`, the direct-post gate and `confirmed: true` (T-1603 D4). */
export async function create(request, reply) {
    const ctx = await bankingCtxOf(request);
    const { post: shouldPost, confirmed, ...body } = request.body;
    if (shouldPost) {
        reviewService.requireKey(ctx, 'banking.approve');
        await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), DOC_TYPE);
        if (confirmed !== true)
            throw new AppError('REVIEW_NOT_CONFIRMED');
    }
    const created = await core.createContraDraft(ctx, body, { idempotency: idempotencyOf(request) });
    if (created.replayed) {
        const document = await core.getDetail(ctx, created.id, DOC_TYPE);
        await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
        return;
    }
    const warnings = shouldPost ? (await core.post(ctx, DOC_TYPE, created.id, { expectedVersion: 1 })).warnings : undefined;
    const document = await core.getDetail(ctx, created.id, DOC_TYPE);
    await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: warnings ?? document.issues.warnings });
}
/** `banking.edit`: replaces the whole draft at the version the caller saw; `post: true` also posts it. */
export async function update(request, reply) {
    const ctx = await bankingCtxOf(request);
    const { id } = request.params;
    const { expectedVersion, post: shouldPost, confirmed, ...body } = request.body;
    if (shouldPost) {
        reviewService.requireKey(ctx, 'banking.approve');
        await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), DOC_TYPE);
        if (confirmed !== true)
            throw new AppError('REVIEW_NOT_CONFIRMED');
    }
    if (shouldPost)
        await bankingReview.assertNotUnderReview(ctx, DOC_TYPE, id);
    await bankingReview.editDraft(ctx, DOC_TYPE, id, () => core.updateContraDraft(ctx, id, body, expectedVersion));
    const warnings = shouldPost ? (await core.post(ctx, DOC_TYPE, id, { expectedVersion: expectedVersion + 1 })).warnings : undefined;
    const document = await core.getDetail(ctx, id, DOC_TYPE);
    await reply.status(HTTP_STATUS.OK).send({ document, warnings: warnings ?? document.issues.warnings });
}
/** `banking.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export async function post(request, reply) {
    const ctx = await bankingCtxOf(request);
    const { id } = request.params;
    await bankingReview.assertNotUnderReview(ctx, DOC_TYPE, id);
    await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), DOC_TYPE);
    const { warnings } = await core.post(ctx, DOC_TYPE, id, { expectedVersion: request.body.expectedVersion });
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, id, DOC_TYPE), warnings });
}
export async function discard(request, reply) {
    const ctx = await bankingCtxOf(request);
    const { id } = request.params;
    await bankingReview.assertNotUnderReview(ctx, DOC_TYPE, id);
    await core.discardDraft(ctx, DOC_TYPE, id, request.body.expectedVersion);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, id, DOC_TYPE) });
}
/** `banking.delete`; a posted change in a practice-controlled company is the managing firm's (T-1603 D6). */
export async function voidDocument(request, reply) {
    const ctx = await bankingCtxOf(request);
    const { id } = request.params;
    await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), DOC_TYPE);
    const { warnings } = await core.voidDocument(ctx, DOC_TYPE, id, request.body);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, id, DOC_TYPE), warnings });
}
/** A contra has no allocations: `PUT /banking/contras/:id/allocations` is not found (T-1604 AC3). */
export async function noAllocations() {
    throw new AppError('BANKING_DOCUMENT_NOT_FOUND');
}
//# sourceMappingURL=banking.contra.controller.js.map
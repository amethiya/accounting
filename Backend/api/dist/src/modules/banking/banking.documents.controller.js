import { idempotencyKeyHeader, } from '@books/shared';
import { createHash } from 'node:crypto';
import * as core from './banking.documents.service.js';
import * as bankingReview from './banking.review.js';
import { bankingCtxOf } from './banking.settlements.controller.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';
export { companyGuard } from './banking.settlements.controller.js';
const DOC_TYPE = { receipts: 'receipt', payments: 'payment' };
const docTypeOf = (request) => DOC_TYPE[request.params.type];
export const policyCtxOf = (ctx) => ({ client: ctx.client, companyId: ctx.companyId, via: ctx.via });
function canonical(value) {
    if (Array.isArray(value))
        return `[${value.map(canonical).join(',')}]`;
    if (value !== null && typeof value === 'object') {
        const entries = Object.entries(value)
            .filter(([, v]) => v !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
    }
    return JSON.stringify(value) ?? 'null';
}
/** An optional `Idempotency-Key` header and the hash of the canonicalised body (same key, other content is a mismatch). */
export function idempotencyOf(request) {
    const raw = request.headers['idempotency-key'];
    if (raw === undefined)
        return undefined;
    const parsed = idempotencyKeyHeader.safeParse(typeof raw === 'string' ? raw : undefined);
    if (!parsed.success)
        throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { 'idempotency-key': [{ code: 'FORMAT_INVALID' }] } });
    return { key: parsed.data, hash: createHash('sha256').update(canonical(request.body)).digest('hex') };
}
export async function defaults(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await core.getDefaults(ctx));
}
export async function list(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await core.list(ctx, docTypeOf(request), request.query));
}
export async function get(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await core.getDetail(ctx, request.params.id, docTypeOf(request)));
}
/** `banking.create`; `post: true` also needs `banking.approve`, the direct-post gate and `confirmed: true` (D4). */
export async function create(request, reply) {
    const ctx = await bankingCtxOf(request);
    const docType = docTypeOf(request);
    const { post: shouldPost, confirmed, ...body } = request.body;
    if (shouldPost) {
        reviewService.requireKey(ctx, 'banking.approve');
        await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), docType);
        if (confirmed !== true)
            throw new AppError('REVIEW_NOT_CONFIRMED');
    }
    const created = await core.createDraft(ctx, docType, body, { idempotency: idempotencyOf(request) });
    if (created.replayed) {
        const document = await core.getDetail(ctx, created.id, docType);
        await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
        return;
    }
    const warnings = shouldPost ? (await core.post(ctx, docType, created.id, { expectedVersion: 1 })).warnings : undefined;
    const document = await core.getDetail(ctx, created.id, docType);
    await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: warnings ?? document.issues.warnings });
}
/** `banking.edit`: replaces the whole draft at the version the caller saw; `post: true` also posts it (D4). */
export async function update(request, reply) {
    const ctx = await bankingCtxOf(request);
    const docType = docTypeOf(request);
    const { id } = request.params;
    const { expectedVersion, post: shouldPost, confirmed, ...body } = request.body;
    if (shouldPost) {
        reviewService.requireKey(ctx, 'banking.approve');
        await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), docType);
        if (confirmed !== true)
            throw new AppError('REVIEW_NOT_CONFIRMED');
    }
    if (shouldPost)
        await bankingReview.assertNotUnderReview(ctx, docType, id);
    await bankingReview.editDraft(ctx, docType, id, () => core.updateDraft(ctx, docType, id, body, expectedVersion));
    const warnings = shouldPost ? (await core.post(ctx, docType, id, { expectedVersion: expectedVersion + 1 })).warnings : undefined;
    const document = await core.getDetail(ctx, id, docType);
    await reply.status(HTTP_STATUS.OK).send({ document, warnings: warnings ?? document.issues.warnings });
}
/** `banking.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export async function post(request, reply) {
    const ctx = await bankingCtxOf(request);
    const docType = docTypeOf(request);
    const { id } = request.params;
    await bankingReview.assertNotUnderReview(ctx, docType, id);
    await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), docType);
    const { expectedVersion } = request.body;
    const { warnings } = await core.post(ctx, docType, id, { expectedVersion });
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, id, docType), warnings });
}
export async function discard(request, reply) {
    const ctx = await bankingCtxOf(request);
    const docType = docTypeOf(request);
    const { id } = request.params;
    await bankingReview.assertNotUnderReview(ctx, docType, id);
    await core.discardDraft(ctx, docType, id, request.body.expectedVersion);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, id, docType) });
}
/** `banking.delete`; a posted change in a practice-controlled company is the managing firm's (D6). */
export async function voidDocument(request, reply) {
    const ctx = await bankingCtxOf(request);
    const docType = docTypeOf(request);
    const { id } = request.params;
    await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), docType);
    const { warnings } = await core.voidDocument(ctx, docType, id, request.body);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, id, docType), warnings });
}
/** `banking.edit`; changing the allocations of a posted document is a posted change (D7). */
export async function reallocate(request, reply) {
    const ctx = await bankingCtxOf(request);
    const docType = docTypeOf(request);
    const { id } = request.params;
    await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), docType);
    const { warnings } = await core.reallocate(ctx, docType, id, request.body);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, id, docType), warnings });
}
//# sourceMappingURL=banking.documents.controller.js.map
import { idempotencyKeyHeader } from '@books/shared';
import { createHash } from 'node:crypto';
import * as core from './purchase.documents.service.js';
import * as purchaseReview from './purchase.review.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';
/**
 * T-1402 D1: HTTP translation for purchase documents. The decisions taken here are the ones a
 * route's single `requiredPermission` cannot express (the second key for `post: true`, the
 * review gates, the idempotency key); the rules live in the services.
 * `makePurchaseDocumentController` builds the handlers every type shares (list, detail, update,
 * discard); T-1404 and T-1405 call it for their types and add their own create and issue handlers.
 */
/** Pre-validation shared by every purchase route: a company scope is required. */
export async function companyGuard(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    if (request.tenancy.companyId === null)
        throw new AppError('TENANCY_COMPANY_REQUIRED');
}
/** The review engine's context, which resolves permissions against the ADMITTING assignment (T-0601 D4). */
export async function purchaseCtxOf(request) {
    await companyGuard(request);
    const tenancy = request.tenancy;
    return reviewService.buildReviewCtx({
        client: request.pg,
        companyId: tenancy.companyId,
        userId: request.auth.userId,
        ip: request.ip,
        requestId: request.id,
        tenancy,
    });
}
export const policyCtxOf = (ctx) => ({ client: ctx.client, companyId: ctx.companyId, via: ctx.via });
/** A second key on top of the route's own; fail-closed (a missing key denies). */
export function requireKey(ctx, key) {
    reviewService.requireKey(ctx, key);
}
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
export function makePurchaseDocumentController(spec) {
    return {
        async list(request, reply) {
            const ctx = await purchaseCtxOf(request);
            await reply.status(HTTP_STATUS.OK).send(await core.list(ctx, spec, request.query));
        },
        async get(request, reply) {
            const ctx = await purchaseCtxOf(request);
            await reply.status(HTTP_STATUS.OK).send(await core.getDetail(ctx, spec, request.params.id));
        },
        /** `purchase.edit`: replaces every line of a draft at the version the caller saw. */
        async update(request, reply) {
            const ctx = await purchaseCtxOf(request);
            const { id } = request.params;
            const { expectedVersion, ...body } = request.body;
            await purchaseReview.updateDraft(ctx, spec, id, body, expectedVersion);
            const document = await core.getDetail(ctx, spec, id);
            await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
        },
        async discard(request, reply) {
            const ctx = await purchaseCtxOf(request);
            const { id } = request.params;
            await purchaseReview.assertNotUnderReview(ctx, spec, id);
            await core.discardDraft(ctx, spec, id, request.body.expectedVersion);
            await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, spec, id) });
        },
    };
}
//# sourceMappingURL=purchase.documents.controller.js.map
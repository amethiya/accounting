import * as adjustments from './inventory.adjustments.service.js';
import { voidDocument } from './inventory.documents.service.js';
import * as review from './inventory.review.js';
import * as transfers from './inventory.transfers.service.js';
import { permissionScopeOf } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { canSeeCost } from '../../common/value-visibility.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as reviewService from '../review/review.service.js';
function requireCompanyScope(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    if (request.tenancy.companyId === null)
        throw new AppError('TENANCY_COMPANY_REQUIRED');
    return { pg: request.pg, auth: request.auth, tenancy: request.tenancy, companyId: request.tenancy.companyId };
}
export async function companyGuard(request) {
    requireCompanyScope(request);
}
function inventoryCtx(request) {
    const rc = requireCompanyScope(request);
    return {
        rc,
        ctx: { client: rc.pg, companyId: rc.companyId, actor: { userId: rc.auth.userId, ip: request.ip, requestId: request.id } },
    };
}
async function effectivePermissions(rc) {
    const scope = permissionScopeOf(rc.tenancy);
    return rbacService.getEffectivePermissions(rc.auth.userId, scope.scopeType, scope.scopeId);
}
/** A second key on top of the route's own; fail-closed (a missing key denies). */
async function requireKey(rc, key) {
    if (!(await effectivePermissions(rc)).includes(key))
        throw new AppError('RBAC_PERMISSION_MISSING', { permission: key });
}
async function valuesVisibleTo(rc) {
    return canSeeCost(await effectivePermissions(rc));
}
/** The review engine's context (T-1001): resolves the caller's permissions against the ADMITTING assignment. */
async function reviewCtxOf(request, rc) {
    return reviewService.buildReviewCtx({
        client: rc.pg,
        companyId: rc.companyId,
        userId: rc.auth.userId,
        ip: request.ip,
        requestId: request.id,
        tenancy: rc.tenancy,
    });
}
/** T-1205 D5: a posted document with a review item also voids the item; one without needs no review context. */
async function voidReviewItem(request, rc, type, id, reason) {
    if (!(await reviewService.getReviewHead(rc.pg, rc.companyId, type, id)))
        return;
    await review.afterVoid(await reviewCtxOf(request, rc), type, id, reason);
}
const policyCtxOf = (rc) => ({ client: rc.pg, companyId: rc.companyId, via: rc.tenancy.via });
const TRANSFER = 'stock_transfer';
const ADJUSTMENT = 'stock_adjustment';
// ---------------------------------------------------------------- transfers
export async function listTransfers(request, reply) {
    const { ctx } = inventoryCtx(request);
    await reply.status(HTTP_STATUS.OK).send(await transfers.listTransfers(ctx, request.query));
}
export async function getTransfer(request, reply) {
    const { rc, ctx } = inventoryCtx(request);
    await reply.status(HTTP_STATUS.OK).send(await transfers.getTransfer(ctx, request.params.id, await valuesVisibleTo(rc)));
}
/** `inventory.create`; `post: true` also needs `inventory.approve` and passes the direct-post gate (D5). */
export async function createTransfer(request, reply) {
    const { rc, ctx } = inventoryCtx(request);
    const body = request.body;
    if (body.post) {
        await requireKey(rc, 'inventory.approve');
        await reviewService.assertDirectPostAllowed(policyCtxOf(rc), TRANSFER);
    }
    const result = await transfers.createTransfer(ctx, body, { valuesVisible: await valuesVisibleTo(rc) });
    await reply.status(HTTP_STATUS.CREATED).send(result);
}
export async function updateTransfer(request, reply) {
    const { rc } = inventoryCtx(request);
    const result = await review.updateTransfer(await reviewCtxOf(request, rc), request.params.id, request.body, {
        valuesVisible: await valuesVisibleTo(rc),
    });
    await reply.status(HTTP_STATUS.OK).send(result);
}
export async function postTransfer(request, reply) {
    const { rc, ctx } = inventoryCtx(request);
    const { expectedVersion } = request.body;
    await review.assertNotUnderReview(await reviewCtxOf(request, rc), TRANSFER, request.params.id);
    await reviewService.assertDirectPostAllowed(policyCtxOf(rc), TRANSFER);
    const result = await transfers.postTransfer(ctx, request.params.id, {
        expectedVersion,
        approvedBy: rc.auth.userId,
        valuesVisible: await valuesVisibleTo(rc),
    });
    await reply.status(HTTP_STATUS.OK).send(result);
}
export async function discardTransfer(request, reply) {
    const { rc, ctx } = inventoryCtx(request);
    const { expectedVersion } = request.body;
    await review.assertNotUnderReview(await reviewCtxOf(request, rc), TRANSFER, request.params.id);
    const result = await transfers.discardTransfer(ctx, request.params.id, expectedVersion, { valuesVisible: await valuesVisibleTo(rc) });
    await reply.status(HTTP_STATUS.OK).send(result);
}
export async function voidTransfer(request, reply) {
    const { rc, ctx } = inventoryCtx(request);
    const { id } = request.params;
    const body = request.body;
    await reviewService.assertPostedChangeAllowed(policyCtxOf(rc), TRANSFER);
    const { warnings } = await voidDocument(ctx, TRANSFER, id, body);
    await voidReviewItem(request, rc, TRANSFER, id, body.reason);
    await reply.status(HTTP_STATUS.OK).send(await transfers.viewTransfer(ctx, id, await valuesVisibleTo(rc), warnings));
}
// -------------------------------------------------------------- adjustments
export async function listAdjustments(request, reply) {
    const { ctx } = inventoryCtx(request);
    await reply.status(HTTP_STATUS.OK).send(await adjustments.listAdjustments(ctx, request.query));
}
export async function getAdjustment(request, reply) {
    const { rc, ctx } = inventoryCtx(request);
    await reply.status(HTTP_STATUS.OK).send(await adjustments.getAdjustment(ctx, request.params.id, await valuesVisibleTo(rc)));
}
export async function createAdjustment(request, reply) {
    const { rc, ctx } = inventoryCtx(request);
    const body = request.body;
    if (body.post) {
        await requireKey(rc, 'inventory.approve');
        await reviewService.assertDirectPostAllowed(policyCtxOf(rc), ADJUSTMENT);
    }
    const result = await adjustments.createAdjustment(ctx, body, { valuesVisible: await valuesVisibleTo(rc) });
    await reply.status(HTTP_STATUS.CREATED).send(result);
}
export async function updateAdjustment(request, reply) {
    const { rc } = inventoryCtx(request);
    const result = await review.updateAdjustment(await reviewCtxOf(request, rc), request.params.id, request.body, {
        valuesVisible: await valuesVisibleTo(rc),
    });
    await reply.status(HTTP_STATUS.OK).send(result);
}
export async function postAdjustment(request, reply) {
    const { rc, ctx } = inventoryCtx(request);
    const { expectedVersion } = request.body;
    await review.assertNotUnderReview(await reviewCtxOf(request, rc), ADJUSTMENT, request.params.id);
    await reviewService.assertDirectPostAllowed(policyCtxOf(rc), ADJUSTMENT);
    const result = await adjustments.postAdjustment(ctx, request.params.id, {
        expectedVersion,
        approvedBy: rc.auth.userId,
        valuesVisible: await valuesVisibleTo(rc),
    });
    await reply.status(HTTP_STATUS.OK).send(result);
}
export async function discardAdjustment(request, reply) {
    const { rc, ctx } = inventoryCtx(request);
    const { expectedVersion } = request.body;
    await review.assertNotUnderReview(await reviewCtxOf(request, rc), ADJUSTMENT, request.params.id);
    const result = await adjustments.discardAdjustment(ctx, request.params.id, expectedVersion, { valuesVisible: await valuesVisibleTo(rc) });
    await reply.status(HTTP_STATUS.OK).send(result);
}
export async function voidAdjustment(request, reply) {
    const { rc, ctx } = inventoryCtx(request);
    const { id } = request.params;
    const body = request.body;
    await reviewService.assertPostedChangeAllowed(policyCtxOf(rc), ADJUSTMENT);
    const { warnings } = await voidDocument(ctx, ADJUSTMENT, id, body);
    await voidReviewItem(request, rc, ADJUSTMENT, id, body.reason);
    await reply.status(HTTP_STATUS.OK).send(await adjustments.viewAdjustment(ctx, id, await valuesVisibleTo(rc), warnings));
}
//# sourceMappingURL=inventory.documents.controller.js.map
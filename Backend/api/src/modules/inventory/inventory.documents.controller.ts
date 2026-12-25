import type {
  CreateAdjustmentBody,
  CreateTransferBody,
  InventoryDocType,
  InventoryExpectedVersionBody,
  ListInventoryDocsQuery,
  UpdateAdjustmentBody,
  UpdateTransferBody,
  VoidDocumentBody,
} from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';

import * as adjustments from './inventory.adjustments.service.js';
import { voidDocument } from './inventory.documents.service.js';
import * as review from './inventory.review.js';
import * as transfers from './inventory.transfers.service.js';
import type { InventoryCtx } from './inventory.types.js';
import { type AuthContext, type TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { idempotencyOf } from '../../common/idempotency.js';
import { canSeeCost } from '../../common/value-visibility.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as reviewService from '../review/review.service.js';

/**
 * HTTP translation for stock transfers and adjustments (T-1204). Business rules live in
 * the services. The decisions taken here are the ones a route's single `requiredPermission`
 * cannot express: the second key for `post: true` (D5), the review gates (D5, D6), and
 * whether the caller may see cost fields (D7, resolved against the ADMITTING assignment).
 */
interface RequestCtx {
  pg: PoolClient;
  auth: AuthContext;
  tenancy: TenancyContext;
  companyId: string;
}

function requireCompanyScope(request: FastifyRequest): RequestCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return { pg: request.pg, auth: request.auth, tenancy: request.tenancy, companyId: request.tenancy.companyId };
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  requireCompanyScope(request);
}

function inventoryCtx(request: FastifyRequest): { rc: RequestCtx; ctx: InventoryCtx } {
  const rc = requireCompanyScope(request);
  return {
    rc,
    ctx: { client: rc.pg, companyId: rc.companyId, actor: { userId: rc.auth.userId, ip: request.ip, requestId: request.id } },
  };
}

async function effectivePermissions(rc: RequestCtx): Promise<string[]> {
  return rbacService.getRequestPermissions(rc.auth.userId, rc.tenancy);
}

/** A second key on top of the route's own; fail-closed (a missing key denies). */
async function requireKey(rc: RequestCtx, key: PermissionKey): Promise<void> {
  if (!(await effectivePermissions(rc)).includes(key)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: key });
}

async function valuesVisibleTo(rc: RequestCtx): Promise<boolean> {
  return canSeeCost(await effectivePermissions(rc));
}

/** The review engine's context (T-1001): resolves the caller's permissions against the ADMITTING assignment. */
async function reviewCtxOf(request: FastifyRequest, rc: RequestCtx): Promise<reviewService.ReviewCtx> {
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
async function voidReviewItem(request: FastifyRequest, rc: RequestCtx, type: InventoryDocType, id: string, reason: string): Promise<void> {
  if (!(await reviewService.getReviewHead(rc.pg, rc.companyId, type, id))) return;
  await review.afterVoid(await reviewCtxOf(request, rc), type, id, reason);
}

const policyCtxOf = (rc: RequestCtx): reviewService.PolicyCtx => ({ client: rc.pg, companyId: rc.companyId, via: rc.tenancy.via });

interface IdParams {
  id: string;
}

const TRANSFER: InventoryDocType = 'stock_transfer';
const ADJUSTMENT: InventoryDocType = 'stock_adjustment';

// ---------------------------------------------------------------- transfers

export async function listTransfers(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { ctx } = inventoryCtx(request);
  await reply.status(HTTP_STATUS.OK).send(await transfers.listTransfers(ctx, request.query as ListInventoryDocsQuery));
}

export async function getTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = inventoryCtx(request);
  await reply.status(HTTP_STATUS.OK).send(await transfers.getTransfer(ctx, (request.params as IdParams).id, await valuesVisibleTo(rc)));
}

/** `inventory.create`; `post: true` also needs `inventory.approve` and passes the direct-post gate (D5). */
export async function createTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = inventoryCtx(request);
  const body = request.body as CreateTransferBody;
  if (body.post) {
    await requireKey(rc, 'inventory.approve');
    await reviewService.assertDirectPostAllowed(policyCtxOf(rc), TRANSFER);
  }
  const { replayed, ...result } = await transfers.createTransfer(ctx, body, { valuesVisible: await valuesVisibleTo(rc), idempotency: idempotencyOf(request) });
  if (replayed) {
    await reply.status(HTTP_STATUS.OK).send(result);
    return;
  }
  if (body.post) await reviewService.assertNoApprovalRule(policyCtxOf(rc), TRANSFER, result.transfer.id);
  await reply.status(HTTP_STATUS.CREATED).send(result);
}

export async function updateTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc } = inventoryCtx(request);
  const result = await review.updateTransfer(await reviewCtxOf(request, rc), (request.params as IdParams).id, request.body as UpdateTransferBody, {
    valuesVisible: await valuesVisibleTo(rc),
  });
  await reply.status(HTTP_STATUS.OK).send(result);
}

export async function postTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = inventoryCtx(request);
  const { expectedVersion } = request.body as InventoryExpectedVersionBody;
  await review.assertNotUnderReview(await reviewCtxOf(request, rc), TRANSFER, (request.params as IdParams).id);
  await reviewService.assertDirectPostAllowed(policyCtxOf(rc), TRANSFER);
  await reviewService.assertNoApprovalRule(policyCtxOf(rc), TRANSFER, (request.params as IdParams).id);
  const result = await transfers.postTransfer(ctx, (request.params as IdParams).id, {
    expectedVersion,
    approvedBy: rc.auth.userId,
    valuesVisible: await valuesVisibleTo(rc),
  });
  await reply.status(HTTP_STATUS.OK).send(result);
}

export async function discardTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = inventoryCtx(request);
  const { expectedVersion } = request.body as InventoryExpectedVersionBody;
  await review.assertNotUnderReview(await reviewCtxOf(request, rc), TRANSFER, (request.params as IdParams).id);
  const result = await transfers.discardTransfer(ctx, (request.params as IdParams).id, expectedVersion, { valuesVisible: await valuesVisibleTo(rc) });
  await reply.status(HTTP_STATUS.OK).send(result);
}

export async function voidTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = inventoryCtx(request);
  const { id } = request.params as IdParams;
  const body = request.body as VoidDocumentBody;
  await reviewService.assertPostedChangeAllowed(policyCtxOf(rc), TRANSFER);
  const { warnings } = await voidDocument(ctx, TRANSFER, id, body);
  await voidReviewItem(request, rc, TRANSFER, id, body.reason);
  await reply.status(HTTP_STATUS.OK).send(await transfers.viewTransfer(ctx, id, await valuesVisibleTo(rc), warnings));
}

// -------------------------------------------------------------- adjustments

export async function listAdjustments(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { ctx } = inventoryCtx(request);
  await reply.status(HTTP_STATUS.OK).send(await adjustments.listAdjustments(ctx, request.query as ListInventoryDocsQuery));
}

export async function getAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = inventoryCtx(request);
  await reply.status(HTTP_STATUS.OK).send(await adjustments.getAdjustment(ctx, (request.params as IdParams).id, await valuesVisibleTo(rc)));
}

export async function createAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = inventoryCtx(request);
  const body = request.body as CreateAdjustmentBody;
  if (body.post) {
    await requireKey(rc, 'inventory.approve');
    await reviewService.assertDirectPostAllowed(policyCtxOf(rc), ADJUSTMENT);
  }
  const { replayed, ...result } = await adjustments.createAdjustment(ctx, body, { valuesVisible: await valuesVisibleTo(rc), idempotency: idempotencyOf(request) });
  if (replayed) {
    await reply.status(HTTP_STATUS.OK).send(result);
    return;
  }
  if (body.post) await reviewService.assertNoApprovalRule(policyCtxOf(rc), ADJUSTMENT, result.adjustment.id);
  await reply.status(HTTP_STATUS.CREATED).send(result);
}

export async function updateAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc } = inventoryCtx(request);
  const result = await review.updateAdjustment(await reviewCtxOf(request, rc), (request.params as IdParams).id, request.body as UpdateAdjustmentBody, {
    valuesVisible: await valuesVisibleTo(rc),
  });
  await reply.status(HTTP_STATUS.OK).send(result);
}

export async function postAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = inventoryCtx(request);
  const { expectedVersion } = request.body as InventoryExpectedVersionBody;
  await review.assertNotUnderReview(await reviewCtxOf(request, rc), ADJUSTMENT, (request.params as IdParams).id);
  await reviewService.assertDirectPostAllowed(policyCtxOf(rc), ADJUSTMENT);
  await reviewService.assertNoApprovalRule(policyCtxOf(rc), ADJUSTMENT, (request.params as IdParams).id);
  const result = await adjustments.postAdjustment(ctx, (request.params as IdParams).id, {
    expectedVersion,
    approvedBy: rc.auth.userId,
    valuesVisible: await valuesVisibleTo(rc),
  });
  await reply.status(HTTP_STATUS.OK).send(result);
}

export async function discardAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = inventoryCtx(request);
  const { expectedVersion } = request.body as InventoryExpectedVersionBody;
  await review.assertNotUnderReview(await reviewCtxOf(request, rc), ADJUSTMENT, (request.params as IdParams).id);
  const result = await adjustments.discardAdjustment(ctx, (request.params as IdParams).id, expectedVersion, { valuesVisible: await valuesVisibleTo(rc) });
  await reply.status(HTTP_STATUS.OK).send(result);
}

export async function voidAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { rc, ctx } = inventoryCtx(request);
  const { id } = request.params as IdParams;
  const body = request.body as VoidDocumentBody;
  await reviewService.assertPostedChangeAllowed(policyCtxOf(rc), ADJUSTMENT);
  const { warnings } = await voidDocument(ctx, ADJUSTMENT, id, body);
  await voidReviewItem(request, rc, ADJUSTMENT, id, body.reason);
  await reply.status(HTTP_STATUS.OK).send(await adjustments.viewAdjustment(ctx, id, await valuesVisibleTo(rc), warnings));
}

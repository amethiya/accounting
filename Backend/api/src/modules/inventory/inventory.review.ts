import type { AdjustmentBody, AdjustmentDetail, InventoryDocType, StockWarning, TransferBody, TransferDetail } from '@books/shared';

import * as adjustments from './inventory.adjustments.service.js';
import { stockAdjustmentAdapter, stockTransferAdapter } from './inventory.review-adapter.js';
import * as transfers from './inventory.transfers.service.js';
import type { InventoryCtx } from './inventory.types.js';
import { AppError } from '../../common/errors.js';
import * as reviewService from '../review/review.service.js';
import type { ReviewCtx } from '../review/review.service.js';

/**
 * T-1205 D5: the composition between the inventory document routes and the review engine (the
 * `accounting.review.ts` pattern). The controller only switches to these functions; the rules live
 * in the engine and in the T-1204 services, which stay free of review decisions.
 */

const inventoryCtxOf = (ctx: ReviewCtx): InventoryCtx => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });
const adapterOf = (type: InventoryDocType) => (type === 'stock_transfer' ? stockTransferAdapter : stockAdjustmentAdapter);

/** A draft that has a review item is approved or discarded through `/review/items/:id/*`, never directly. */
export async function assertNotUnderReview(ctx: ReviewCtx, type: InventoryDocType, id: string): Promise<void> {
  const head = await reviewService.getReviewHead(ctx.client, ctx.companyId, type, id);
  if (head) throw new AppError('REVIEW_USE_REVIEW_ACTION');
}

/**
 * Edit a DRAFT. Without a review item this is the T-1204 behaviour. With one, the engine decides
 * who may edit in which state, and the edit is recorded with before and after snapshots.
 */
async function editUnderReview<T>(ctx: ReviewCtx, type: InventoryDocType, id: string, run: () => Promise<T>): Promise<T> {
  const edit = await reviewService.beginContentEdit(ctx, type, id);
  if (edit.mode === 'unreviewed') return run();
  const adapter = adapterOf(type);
  const before = await adapter.load(ctx, id, { lock: false });
  const result = await run();
  const after = await adapter.load(ctx, id, { lock: false });
  await reviewService.recordContentEdit(ctx, type, id, { mode: edit.mode, before: before.snapshot, after: after.snapshot });
  return result;
}

export function updateTransfer(
  ctx: ReviewCtx,
  id: string,
  body: TransferBody & { expectedVersion: number },
  opts: { valuesVisible: boolean },
): Promise<{ transfer: TransferDetail; warnings: StockWarning[] }> {
  return editUnderReview(ctx, 'stock_transfer', id, () => transfers.updateTransfer(inventoryCtxOf(ctx), id, body, opts));
}

export function updateAdjustment(
  ctx: ReviewCtx,
  id: string,
  body: AdjustmentBody & { expectedVersion: number },
  opts: { valuesVisible: boolean },
): Promise<{ adjustment: AdjustmentDetail; warnings: StockWarning[] }> {
  return editUnderReview(ctx, 'stock_adjustment', id, () => adjustments.updateAdjustment(inventoryCtxOf(ctx), id, body, opts));
}

/** A void of a posted document also voids its review item, in the same transaction. */
export async function afterVoid(ctx: ReviewCtx, type: InventoryDocType, id: string, reason: string): Promise<void> {
  await reviewService.markVoided(ctx, type, id, reason);
}

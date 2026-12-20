import * as adjustments from './inventory.adjustments.service.js';
import { stockAdjustmentAdapter, stockTransferAdapter } from './inventory.review-adapter.js';
import * as transfers from './inventory.transfers.service.js';
import { AppError } from '../../common/errors.js';
import * as reviewService from '../review/review.service.js';
/**
 * T-1205 D5: the composition between the inventory document routes and the review engine (the
 * `accounting.review.ts` pattern). The controller only switches to these functions; the rules live
 * in the engine and in the T-1204 services, which stay free of review decisions.
 */
const inventoryCtxOf = (ctx) => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });
const adapterOf = (type) => (type === 'stock_transfer' ? stockTransferAdapter : stockAdjustmentAdapter);
/** A draft that has a review item is approved or discarded through `/review/items/:id/*`, never directly. */
export async function assertNotUnderReview(ctx, type, id) {
    const head = await reviewService.getReviewHead(ctx.client, ctx.companyId, type, id);
    if (head)
        throw new AppError('REVIEW_USE_REVIEW_ACTION');
}
/**
 * Edit a DRAFT. Without a review item this is the T-1204 behaviour. With one, the engine decides
 * who may edit in which state, and the edit is recorded with before and after snapshots.
 */
async function editUnderReview(ctx, type, id, run) {
    const edit = await reviewService.beginContentEdit(ctx, type, id);
    if (edit.mode === 'unreviewed')
        return run();
    const adapter = adapterOf(type);
    const before = await adapter.load(ctx, id, { lock: false });
    const result = await run();
    const after = await adapter.load(ctx, id, { lock: false });
    await reviewService.recordContentEdit(ctx, type, id, { mode: edit.mode, before: before.snapshot, after: after.snapshot });
    return result;
}
export function updateTransfer(ctx, id, body, opts) {
    return editUnderReview(ctx, 'stock_transfer', id, () => transfers.updateTransfer(inventoryCtxOf(ctx), id, body, opts));
}
export function updateAdjustment(ctx, id, body, opts) {
    return editUnderReview(ctx, 'stock_adjustment', id, () => adjustments.updateAdjustment(inventoryCtxOf(ctx), id, body, opts));
}
/** A void of a posted document also voids its review item, in the same transaction. */
export async function afterVoid(ctx, type, id, reason) {
    await reviewService.markVoided(ctx, type, id, reason);
}
//# sourceMappingURL=inventory.review.js.map
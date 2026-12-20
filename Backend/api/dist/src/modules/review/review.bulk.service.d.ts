import { type BulkApproveBody, type BulkApproveResult } from '@books/shared';
import { buildReviewCtx, type ReviewCtx } from './review.service.js';
export { buildReviewCtx };
export declare function bulkApprove(ctx: ReviewCtx, idempotencyKey: string, body: BulkApproveBody): Promise<BulkApproveResult>;

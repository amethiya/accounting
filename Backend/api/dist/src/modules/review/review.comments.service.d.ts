import type { CreateReviewCommentBody, ReviewCommentView } from '@books/shared';
import type { ReviewCtx } from './review.types.js';
export declare function listComments(ctx: ReviewCtx, itemId: string): Promise<ReviewCommentView[]>;
export declare function createComment(ctx: ReviewCtx, itemId: string, body: CreateReviewCommentBody): Promise<ReviewCommentView>;

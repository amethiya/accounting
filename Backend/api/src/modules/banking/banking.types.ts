import type { ReviewCtx } from '../review/review.types.js';

/**
 * T-1601: every banking service function runs in the CALLER's transaction through `ctx.client`
 * (already carrying the company session variables) and never begins, commits or rolls back. The
 * context is the review engine's (`ReviewCtx`), as for purchase and expenses: the client, the company,
 * the actor, how the caller was admitted and the admitting assignment's permission set.
 */
export type BankingCtx = ReviewCtx;

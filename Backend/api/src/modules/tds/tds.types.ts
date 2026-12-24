import type { ReviewCtx } from '../review/review.service.js';

/** The caller, their company, how they were admitted, and their permission keys. Always the caller's own transaction. */
export type TdsCtx = ReviewCtx;

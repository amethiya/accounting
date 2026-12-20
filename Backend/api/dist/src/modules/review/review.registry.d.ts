import type { ReviewAdapter } from './review.types.js';
export declare function registerReviewAdapter(adapter: ReviewAdapter): void;
/** Every registered adapter (read-only view, for the engine's own-document visibility filter). */
export declare const listReviewAdapters: () => ReviewAdapter[];
/** REVIEW_TYPE_UNKNOWN for a type the registry does not know; REVIEW_TYPE_NOT_REVIEWABLE for a known one with no adapter. */
export declare function getReviewAdapter(documentType: string): ReviewAdapter;

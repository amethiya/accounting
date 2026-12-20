import type { CreditNoteBody } from '@books/shared';
import type { SalesCtx } from './sales.types.js';
import * as reviewService from '../review/review.service.js';
export declare const creditNoteAdapter: reviewService.ReviewAdapter;
/**
 * Edit a DRAFT credit note. Without a review item (never submitted) it is a plain edit. With one,
 * the engine decides who may edit in which state and the edit is recorded with before and after
 * snapshots (the T-1303 `updateDraft` pattern, for the credit-note save).
 */
export declare function updateDraft(ctx: SalesCtx, id: string, body: CreditNoteBody, expectedVersion: number): Promise<void>;

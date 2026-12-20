import type { DebitNoteBody } from '@books/shared';
import type { PurchaseCtx } from './purchase.types.js';
import * as reviewService from '../review/review.service.js';
export declare const debitNoteAdapter: reviewService.ReviewAdapter;
/**
 * Edit a DRAFT debit note. Without a review item (never submitted) it is a plain edit. With one, the
 * engine decides who may edit in which state and the edit is recorded with before and after snapshots
 * (the T-1403 `updateDraft` pattern, for the debit-note save).
 */
export declare function updateDraft(ctx: PurchaseCtx, id: string, body: DebitNoteBody, expectedVersion: number): Promise<void>;

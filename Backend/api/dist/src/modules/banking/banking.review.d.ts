import { type BankingDocType } from '@books/shared';
import type { BankingCtx } from './banking.types.js';
/** A document that has a review item is approved or discarded through `/review/items/:id/*`, never directly. */
export declare function assertNotUnderReview(ctx: BankingCtx, docType: BankingDocType, id: string): Promise<void>;
/**
 * Edit a draft. With a review item the engine decides who may edit (author in draft/returned, reviewer in submitted)
 * and the edit is recorded with before/after snapshots. `write` is the T-1603/T-1604 service call.
 */
export declare function editDraft(ctx: BankingCtx, docType: BankingDocType, id: string, write: () => Promise<void>): Promise<void>;

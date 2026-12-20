import type { AccountingCtx, VoucherDetail, VoucherInput } from './accounting.types.js';
import type { PolicyCtx, ReviewCtx } from '../review/review.service.js';
/** D3: before every direct post (`POST /vouchers` with `post: true` and `POST /vouchers/:id/post`). */
export declare function assertDirectPostAllowed(ctx: PolicyCtx): Promise<void>;
/** D4: before editing a POSTED manual voucher, voiding it or reversing it. */
export declare function assertPostedChangeAllowed(ctx: PolicyCtx): Promise<void>;
/** D5: a draft that has a review item is approved or discarded through `/review/items/:id/*`, never directly. */
export declare function assertNotUnderReview(ctx: ReviewCtx, voucherId: string): Promise<void>;
/**
 * D5: edit a DRAFT. Without a review item (never submitted) this is the T-0802
 * behaviour. With one, the engine decides who may edit in which state, and the
 * edit is recorded on the timeline with before and after snapshots.
 */
export declare function updateDraft(ctx: ReviewCtx, voucherId: string, input: VoucherInput, expectedVersion: number): Promise<VoucherDetail>;
/** A void of a posted manual voucher also voids its review item, in the same transaction. */
export declare function afterVoid(ctx: ReviewCtx, voucherId: string, reason: string): Promise<void>;
/** The `review` field of the voucher views: one lookup for a page, no N+1. */
export declare function reviewHeads(client: AccountingCtx['client'], companyId: string, voucherIds: string[]): Promise<Map<string, {
    itemId: string;
    state: string;
    version: number;
}>>;

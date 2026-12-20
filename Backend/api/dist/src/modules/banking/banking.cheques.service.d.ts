import { type BounceChequeBody, type BounceChequePreviewResponse, type BounceChequeResponse, type BouncePreviewBody, type ChequeListQuery, type ChequeListResponse, type ChequeRegisterRow, type MarkPresentedBody } from '@books/shared';
import type { BankingCtx } from './banking.types.js';
/** #1: the register page plus the per-status counts of the current filter (without `status`). */
export declare function list(ctx: BankingCtx, query: ChequeListQuery): Promise<ChequeListResponse>;
/**
 * #2 (D3): mark a posted cheque presented, or unmark it (`presentedOn: null`). Allowed while the cheque is `pending` or
 * `presented`; a cleared, bounced, cancelled or draft cheque is `BANKING_CHEQUE_STATE_INVALID`. The date is not before
 * the document date and not after today. Not a books change (no voucher, no review gate).
 */
export declare function markPresented(ctx: BankingCtx, documentId: string, body: MarkPresentedBody): Promise<{
    cheque: ChequeRegisterRow;
}>;
/** The document type of a cheque document (for the posted-change gate); not found when it is not a cheque of this company. */
export declare function documentTypeOf(ctx: BankingCtx, documentId: string): Promise<'receipt' | 'payment' | 'contra'>;
/** #3: the voucher the bounce would post and the balances of the targets it opens again. Writes nothing. */
export declare function previewBounce(ctx: BankingCtx, documentId: string, body: BouncePreviewBody): Promise<BounceChequePreviewResponse>;
/**
 * #4 (D4): record the bounce in the request transaction: lock the document, lock the allocation targets, post the
 * reversing voucher through accounting's single posting path, release the live allocations `bounced`, mark the
 * document, audit. The original voucher stays posted. Not undoable in v1 (Q-BNK-10 A). The controller has checked
 * `banking.approve`, the posted-change gate and `confirmed`.
 */
export declare function bounce(ctx: BankingCtx, documentId: string, body: BounceChequeBody): Promise<BounceChequeResponse>;

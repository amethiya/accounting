import { type CreateDebitNoteBody, type DebitNoteBody, type PurchaseIssue, type PurchaseVoidBody, type SettlePrefill } from '@books/shared';
import type { PurchaseCtx, PurchaseTypeSpec } from './purchase.types.js';
import './purchase.posting.js';
export declare const DEBIT_NOTE_SPEC: PurchaseTypeSpec;
/** D4: `POST /purchase/bills/:id/debit-note`. A return is prefilled with every line's remaining quantity; an adjustment starts empty. */
export declare function createFromBill(ctx: PurchaseCtx, billId: string, body: CreateDebitNoteBody): Promise<{
    id: string;
    prefill: SettlePrefill;
}>;
/** `PUT`: replaces every line of a draft at the version the caller saw. The bill is locked first so the remaining check cannot race. */
export declare function updateDraft(ctx: PurchaseCtx, id: string, body: DebitNoteBody, expectedVersion: number): Promise<void>;
/**
 * D6: post a draft. Sequence, all in the request transaction: lock the note, then its bill, state and
 * version, validate (remaining debit, reason, date), date and financial year, number (unless
 * allocated on submit), voucher, stock, status. Any failure rolls back everything, including the
 * number. The caller (controller) has already checked `purchase.approve`, the direct-post gate and
 * `confirmed: true`; the review adapter calls it for an approved item.
 */
export declare function post(ctx: PurchaseCtx, id: string, body: {
    expectedVersion: number;
}): Promise<{
    warnings: PurchaseIssue[];
}>;
/**
 * D7: void (cancel) a posted debit note. The voucher and the stock movements are voided, the number
 * stays in the series, and the bill's remaining quantities and values are restored (they count live
 * debit notes only). The caller checked `purchase.delete` and the practice gate.
 */
export declare function voidDebitNote(ctx: PurchaseCtx, id: string, body: PurchaseVoidBody): Promise<{
    warnings: PurchaseIssue[];
}>;

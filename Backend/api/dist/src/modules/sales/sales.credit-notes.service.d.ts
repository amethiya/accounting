import { type CreateCreditNoteBody, type CreditNoteBody, type SalesIssue, type SettlePrefill, type SalesPostBody, type SalesVoidBody } from '@books/shared';
import type { SalesCtx, SalesTypeSpec } from './sales.types.js';
export declare const CREDIT_NOTE_SPEC: SalesTypeSpec;
/** D4: `POST /sales/invoices/:id/credit-note`. A return is prefilled with every line's remaining quantity; an adjustment starts empty. */
export declare function createFromInvoice(ctx: SalesCtx, invoiceId: string, body: CreateCreditNoteBody): Promise<{
    id: string;
    prefill: SettlePrefill;
}>;
/** `PUT`: replaces every line of a draft at the version the caller saw. The invoice is locked first so the remaining check cannot race. */
export declare function updateDraft(ctx: SalesCtx, id: string, body: CreditNoteBody, expectedVersion: number): Promise<void>;
/**
 * D5: post a draft. Sequence, all in the request transaction: lock the note, then its invoice,
 * state and version, validate (remaining credit, reason, date), date and financial year,
 * number, voucher, stock, status. Any failure rolls back everything, including the number.
 * The caller (controller) has already checked `sales.approve`, the direct-post gate and
 * `confirmed: true`; the review adapter calls it for an approved item.
 */
export declare function post(ctx: SalesCtx, id: string, body: Pick<SalesPostBody, 'expectedVersion'>): Promise<{
    warnings: SalesIssue[];
}>;
/**
 * D6: void (cancel) a posted credit note. The voucher and the stock movements are voided, the
 * number stays in the series, and the invoice's remaining quantities and values are restored
 * (they count live credit notes only). The caller checked `sales.delete` and the practice gate.
 */
export declare function voidCreditNote(ctx: SalesCtx, id: string, body: SalesVoidBody): Promise<{
    warnings: SalesIssue[];
}>;

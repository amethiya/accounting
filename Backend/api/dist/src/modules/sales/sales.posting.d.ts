import type { VoucherInput } from '../accounting/accounting.types.js';
/**
 * T-1302 D6: the sales voucher builder, written for both directions so the credit-note ticket
 * (T-1305) does not edit it. Pure: no I/O, no clock. Money is decimal.js (HANDOFF section 9.7).
 *
 * sale:   Dr customer control ledger grand_total
 *         Cr sales ledger taxable_total; Cr output CGST / SGST / IGST / cess for each non-zero total
 *         round_off > 0 -> Cr round-off ledger; round_off < 0 -> Dr it with the absolute value
 * return: every side swapped (voucher type credit_note)
 * Zero lines are omitted. There is no stock or cost voucher (Q-INV-07 A).
 */
export interface SalesVoucherDoc {
    date: string;
    grandTotal: string;
    taxableTotal: string;
    cgstTotal: string;
    sgstTotal: string;
    igstTotal: string;
    cessTotal: string;
    roundOff: string;
}
export interface SalesVoucherLedgers {
    customer: string;
    sales: string;
    outputCgst: string;
    outputSgst: string;
    outputIgst: string;
    outputCess: string;
    /** Needed only when the document has a non-zero round-off. */
    roundOff: string | null;
}
export type SalesDirection = 'sale' | 'return';
export declare class SalesVoucherBuildError extends Error {
    readonly reason: 'round_off_ledger_missing';
    constructor(reason: 'round_off_ledger_missing');
}
export declare function buildSalesVoucher(doc: SalesVoucherDoc, ledgers: SalesVoucherLedgers, direction: SalesDirection): Pick<VoucherInput, 'type' | 'date' | 'lines'>;

import { Decimal } from 'decimal.js';
import type { VoucherInput } from '../accounting/accounting.types.js';
/**
 * T-1503 D6: the expense voucher builder. Pure: no I/O, no clock. Money is decimal.js (HANDOFF section 9.7).
 *
 *   Dr  each line ledger (category ledger)  taxable + cost tax, summed per ledger in order of first appearance
 *   Dr  input CGST / SGST / IGST / cess      the ITC per component
 *   Cr  RCM CGST / SGST / IGST / cess payable  the reverse-charge tax per component
 *   Cr  paid-from ledger (paid) or the party's control ledger (payable)  grand_total
 *   round_off > 0 -> Dr Round Off; round_off < 0 -> Cr Round Off with the absolute value
 *
 * Voucher type: `payment` for a paid expense, `journal` for a payable one (Q-EXP-01 A). Zero lines are omitted.
 * A line's `itc_amount` is either its whole tax (recipient registered and line eligible) or zero, so the
 * component ITC is the sum of the component amounts of the lines whose `itc_amount` is above zero
 * (the same rule as the purchase bill).
 */
export interface ExpenseVoucherDoc {
    date: string;
    paymentMode: 'paid' | 'payable';
    grandTotal: string;
    roundOff: string;
}
export interface ExpenseVoucherLine {
    ledgerId: string;
    taxableAmount: string;
    costTaxAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    cessAmount: string;
    itcAmount: string;
    reverseCharge: boolean;
}
export interface ExpenseVoucherLedgers {
    /** The paid-from ledger (paid) or the party's control ledger (payable). */
    counterparty: string;
    inputCgst: string;
    inputSgst: string;
    inputIgst: string;
    inputCess: string;
    rcmCgstPayable: string;
    rcmSgstPayable: string;
    rcmIgstPayable: string;
    rcmCessPayable: string;
    /** Needed only when the expense has a non-zero round-off. */
    roundOff: string | null;
}
export declare class ExpenseVoucherBuildError extends Error {
    readonly reason: 'round_off_ledger_missing';
    constructor(reason: 'round_off_ledger_missing');
}
export interface TaxComponents {
    cgst: Decimal;
    sgst: Decimal;
    igst: Decimal;
    cess: Decimal;
}
/** The ITC claimed and the reverse-charge tax payable, per component, summed over the lines. */
export declare function expenseTaxComponents(lines: readonly ExpenseVoucherLine[]): {
    itc: TaxComponents;
    rcm: TaxComponents;
};
/** Sum of (taxable + cost tax) per line ledger, in order of first appearance (T-1501 D7). */
export declare function expenseLedgerTotals(lines: readonly Pick<ExpenseVoucherLine, 'ledgerId' | 'taxableAmount' | 'costTaxAmount'>[]): Array<{
    ledgerId: string;
    amount: string;
}>;
export declare function buildExpenseVoucher(doc: ExpenseVoucherDoc, lines: readonly ExpenseVoucherLine[], ledgers: ExpenseVoucherLedgers): Pick<VoucherInput, 'type' | 'date' | 'lines'>;

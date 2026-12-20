import { Decimal } from 'decimal.js';
import type { VoucherInput } from '../accounting/accounting.types.js';
/**
 * T-1402 D6: the purchase voucher builder, written for both directions so the debit-note ticket
 * (T-1405) does not edit it. Pure: no I/O, no clock. Money is decimal.js (HANDOFF section 9.7).
 *
 * purchase: Dr purchase ledger  taxable_total + cost_tax_total
 *           Dr input CGST / SGST / IGST / cess  the ITC per component (sum of the lines' claimed tax)
 *           Cr RCM CGST / SGST / IGST / cess payable  the reverse-charge tax per component
 *           Cr supplier control ledger  grand_total
 *           round_off > 0 -> Dr round-off ledger; round_off < 0 -> Cr it with the absolute value
 * return:   every side swapped (voucher type debit_note)
 * Zero lines are omitted. There is no stock or cost voucher (Q-INV-07 A).
 *
 * ITC per component: a line's `itc_amount` is either its whole tax (the recipient is registered and
 * the line is eligible) or zero, so the component ITC is the sum of the component amounts of the
 * lines whose `itc_amount` is above zero.
 */
export interface PurchaseVoucherDoc {
    date: string;
    grandTotal: string;
    taxableTotal: string;
    costTaxTotal: string;
    roundOff: string;
}
export interface PurchaseVoucherLine {
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    cessAmount: string;
    itcAmount: string;
    reverseCharge: boolean;
}
export interface PurchaseVoucherLedgers {
    supplier: string;
    purchase: string;
    inputCgst: string;
    inputSgst: string;
    inputIgst: string;
    inputCess: string;
    rcmCgstPayable: string;
    rcmSgstPayable: string;
    rcmIgstPayable: string;
    rcmCessPayable: string;
    /** Needed only when the document has a non-zero round-off. */
    roundOff: string | null;
}
export type PurchaseDirection = 'purchase' | 'return';
export declare class PurchaseVoucherBuildError extends Error {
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
export declare function purchaseTaxComponents(lines: readonly PurchaseVoucherLine[]): {
    itc: TaxComponents;
    rcm: TaxComponents;
};
export declare function buildPurchaseVoucher(doc: PurchaseVoucherDoc, lines: readonly PurchaseVoucherLine[], ledgers: PurchaseVoucherLedgers, direction: PurchaseDirection): Pick<VoucherInput, 'type' | 'date' | 'lines'>;

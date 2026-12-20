import type { BankingInstrument } from '@books/shared';
import type { VoucherInput } from '../accounting/accounting.types.js';
/**
 * T-1603 D5: the receipt and payment voucher builder. Pure: no I/O, no clock. Money is decimal.js (HANDOFF section 9.7).
 *
 *   receipt  type `receipt`  Dr cash/bank ledger  amount   Cr counterparty ledger  amount
 *   payment  type `payment`  Dr counterparty ledger  amount   Cr cash/bank ledger  amount
 *
 * The counterparty ledger is the party's control ledger or the chosen ledger. Two lines, each with the line
 * narration "<instrument> <reference>" when a reference exists. Accounting's type rules (a receipt debits cash/bank,
 * a payment credits it) hold by construction.
 *
 *   contra   type `contra`   Dr to-ledger  amount   Cr from-ledger  amount   (T-1604 D2, B5)
 *
 * For a contra, `ledgers.cashBank` is the "from" ledger (credited) and `ledgers.counterparty` the "to" ledger
 * (debited); both are cash or bank, so accounting's contra rule (every line cash/bank) holds by construction.
 * The bounce voucher is `buildBounceVoucher` below (T-1606).
 */
export interface BankingVoucherDoc {
    docType: 'receipt' | 'payment' | 'contra';
    date: string;
    amount: string;
    instrument: BankingInstrument;
    instrumentReference: string | null;
    chequeNumber: string | null;
}
export interface BankingVoucherLedgers {
    cashBank: string;
    counterparty: string;
}
export declare const instrumentLabel: (instrument: BankingInstrument) => string;
/** The reference shown against the instrument: the cheque number, else the typed instrument reference. */
export declare const instrumentRefOf: (doc: Pick<BankingVoucherDoc, "chequeNumber" | "instrumentReference">) => string | null;
export declare function buildBankingVoucher(doc: BankingVoucherDoc, ledgers: BankingVoucherLedgers): Pick<VoucherInput, 'type' | 'date' | 'lines'>;
export interface BounceVoucherDoc {
    docType: 'receipt' | 'payment' | 'contra';
    amount: string;
    chequeNumber: string;
}
export interface BounceVoucherLedgers {
    /** The document's bank ledger (a contra's "from" ledger). */
    cashBank: string;
    /** The original counterparty ledger (a contra's "to" ledger). */
    counterparty: string;
}
/**
 * T-1606 D5: the reversing voucher of a bounced cheque. Pure, decimal.js.
 *
 *   received (receipt)  type `payment`  Dr counterparty amount, Dr charges, Cr bank amount + charges
 *   issued (payment)    type `receipt`  Dr bank amount, Cr counterparty amount; charges add Dr charges / Cr bank
 *   issued (contra)     type `contra`   Dr from-ledger amount, Cr to-ledger amount (charges are refused by the caller)
 *
 * Accounting's type rules hold by construction: a payment credits bank and never debits it, a receipt keeps its bank
 * debit line, a contra touches only cash/bank ledgers.
 */
export declare function buildBounceVoucher(doc: BounceVoucherDoc, ledgers: BounceVoucherLedgers, charges: {
    amount: string;
    ledgerId: string;
} | null): Pick<VoucherInput, 'type' | 'lines'>;
/** `Cheque <no.> returned: <reason>`; the preview has no reason yet, so it reads `Cheque <no.> returned`. */
export declare const bounceNarration: (chequeNumber: string, reason: string) => string;

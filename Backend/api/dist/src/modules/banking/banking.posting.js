import { Decimal } from 'decimal.js';
const INSTRUMENT_LABEL = {
    cash: 'Cash',
    cheque: 'Cheque',
    bank_transfer: 'Bank transfer',
    upi: 'UPI',
    card: 'Card',
    other: 'Other',
};
export const instrumentLabel = (instrument) => INSTRUMENT_LABEL[instrument];
/** The reference shown against the instrument: the cheque number, else the typed instrument reference. */
export const instrumentRefOf = (doc) => doc.chequeNumber ?? doc.instrumentReference;
export function buildBankingVoucher(doc, ledgers) {
    const amount = new Decimal(doc.amount).toFixed(2);
    const ref = instrumentRefOf(doc);
    const narration = ref ? `${instrumentLabel(doc.instrument)} ${ref}` : null;
    const line = (ledgerId, side) => ({
        ledgerId,
        debit: side === 'debit' ? amount : '0.00',
        credit: side === 'credit' ? amount : '0.00',
        narration,
    });
    // receipt: Dr cash/bank, Cr counterparty. payment and contra: Dr counterparty (or the contra "to" ledger), Cr cash/bank (or the "from" ledger).
    const lines = doc.docType === 'receipt'
        ? [line(ledgers.cashBank, 'debit'), line(ledgers.counterparty, 'credit')]
        : [line(ledgers.counterparty, 'debit'), line(ledgers.cashBank, 'credit')];
    return { type: doc.docType, date: doc.date, lines };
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
export function buildBounceVoucher(doc, ledgers, charges) {
    const amount = new Decimal(doc.amount);
    const fee = charges ? new Decimal(charges.amount) : new Decimal(0);
    const line = (ledgerId, debit, credit) => ({
        ledgerId,
        debit: debit.toFixed(2),
        credit: credit.toFixed(2),
        narration: null,
    });
    const zero = new Decimal(0);
    if (doc.docType === 'contra') {
        return { type: 'contra', lines: [line(ledgers.cashBank, amount, zero), line(ledgers.counterparty, zero, amount)] };
    }
    if (doc.docType === 'receipt') {
        const lines = [line(ledgers.counterparty, amount, zero)];
        if (charges)
            lines.push(line(charges.ledgerId, fee, zero));
        lines.push(line(ledgers.cashBank, zero, amount.plus(fee)));
        return { type: 'payment', lines };
    }
    const lines = [line(ledgers.cashBank, amount, zero), line(ledgers.counterparty, zero, amount)];
    if (charges)
        lines.push(line(charges.ledgerId, fee, zero), line(ledgers.cashBank, zero, fee));
    return { type: 'receipt', lines };
}
/** `Cheque <no.> returned: <reason>`; the preview has no reason yet, so it reads `Cheque <no.> returned`. */
export const bounceNarration = (chequeNumber, reason) => `Cheque ${chequeNumber} returned${reason ? `: ${reason}` : ''}`.slice(0, 1000);
//# sourceMappingURL=banking.posting.js.map
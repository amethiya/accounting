import { Decimal } from 'decimal.js';
import { registerVoucherSource } from '../accounting/accounting.service.js';
const ZERO = new Decimal(0);
export class ExpenseVoucherBuildError extends Error {
    reason;
    constructor(reason) {
        super(reason);
        this.reason = reason;
        this.name = 'ExpenseVoucherBuildError';
    }
}
/** The ITC claimed and the reverse-charge tax payable, per component, summed over the lines. */
export function expenseTaxComponents(lines) {
    const itc = { cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO };
    const rcm = { cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO };
    for (const l of lines) {
        if (new Decimal(l.itcAmount).gt(ZERO)) {
            itc.cgst = itc.cgst.plus(l.cgstAmount);
            itc.sgst = itc.sgst.plus(l.sgstAmount);
            itc.igst = itc.igst.plus(l.igstAmount);
            itc.cess = itc.cess.plus(l.cessAmount);
        }
        if (l.reverseCharge) {
            rcm.cgst = rcm.cgst.plus(l.cgstAmount);
            rcm.sgst = rcm.sgst.plus(l.sgstAmount);
            rcm.igst = rcm.igst.plus(l.igstAmount);
            rcm.cess = rcm.cess.plus(l.cessAmount);
        }
    }
    return { itc, rcm };
}
/** Sum of (taxable + cost tax) per line ledger, in order of first appearance (T-1501 D7). */
export function expenseLedgerTotals(lines) {
    const totals = new Map();
    for (const l of lines)
        totals.set(l.ledgerId, (totals.get(l.ledgerId) ?? ZERO).plus(l.taxableAmount).plus(l.costTaxAmount));
    return [...totals.entries()].map(([ledgerId, amount]) => ({ ledgerId, amount: amount.toFixed(2) }));
}
export function buildExpenseVoucher(doc, lines, ledgers) {
    const debits = [];
    const credits = [];
    const put = (side, ledgerId, raw) => {
        const amount = new Decimal(raw);
        if (amount.gt(ZERO))
            side.push({ ledgerId, amount });
    };
    const { itc, rcm } = expenseTaxComponents(lines);
    for (const lt of expenseLedgerTotals(lines))
        put(debits, lt.ledgerId, lt.amount);
    put(debits, ledgers.inputCgst, itc.cgst);
    put(debits, ledgers.inputSgst, itc.sgst);
    put(debits, ledgers.inputIgst, itc.igst);
    put(debits, ledgers.inputCess, itc.cess);
    put(credits, ledgers.rcmCgstPayable, rcm.cgst);
    put(credits, ledgers.rcmSgstPayable, rcm.sgst);
    put(credits, ledgers.rcmIgstPayable, rcm.igst);
    put(credits, ledgers.rcmCessPayable, rcm.cess);
    put(credits, ledgers.counterparty, doc.grandTotal);
    const roundOff = new Decimal(doc.roundOff);
    if (!roundOff.isZero()) {
        if (!ledgers.roundOff)
            throw new ExpenseVoucherBuildError('round_off_ledger_missing');
        if (roundOff.gt(ZERO))
            put(debits, ledgers.roundOff, roundOff);
        else
            put(credits, ledgers.roundOff, roundOff.abs());
    }
    const toLine = (side) => (e) => ({
        ledgerId: e.ledgerId,
        debit: side === 'debit' ? e.amount.toFixed(2) : '0.00',
        credit: side === 'credit' ? e.amount.toFixed(2) : '0.00',
    });
    return {
        type: doc.paymentMode === 'paid' ? 'payment' : 'journal',
        date: doc.date,
        lines: [...debits.map(toLine('debit')), ...credits.map(toLine('credit'))],
    };
}
// -------------------------------------------------- module-load registration
// An expense voucher belongs to expenses: accounting routes cannot edit, void or reverse it (T-0801 D13).
registerVoucherSource('expense', { ownerModule: 'expenses' });
//# sourceMappingURL=expenses.posting.js.map
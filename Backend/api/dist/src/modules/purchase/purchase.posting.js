import { Decimal } from 'decimal.js';
import * as repo from './purchase.documents.repository.js';
import { registerVoucherSource } from '../accounting/accounting.service.js';
import { registerStockSource } from '../inventory/inventory.service.js';
const ZERO = new Decimal(0);
export class PurchaseVoucherBuildError extends Error {
    reason;
    constructor(reason) {
        super(reason);
        this.reason = reason;
        this.name = 'PurchaseVoucherBuildError';
    }
}
/** The ITC claimed and the reverse-charge tax payable, per component, summed over the lines. */
export function purchaseTaxComponents(lines) {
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
export function buildPurchaseVoucher(doc, lines, ledgers, direction) {
    const debits = [];
    const credits = [];
    const put = (side, ledgerId, raw) => {
        const amount = new Decimal(raw);
        if (amount.gt(ZERO))
            side.push({ ledgerId, amount });
    };
    const { itc, rcm } = purchaseTaxComponents(lines);
    put(debits, ledgers.purchase, new Decimal(doc.taxableTotal).plus(doc.costTaxTotal));
    put(debits, ledgers.inputCgst, itc.cgst);
    put(debits, ledgers.inputSgst, itc.sgst);
    put(debits, ledgers.inputIgst, itc.igst);
    put(debits, ledgers.inputCess, itc.cess);
    put(credits, ledgers.rcmCgstPayable, rcm.cgst);
    put(credits, ledgers.rcmSgstPayable, rcm.sgst);
    put(credits, ledgers.rcmIgstPayable, rcm.igst);
    put(credits, ledgers.rcmCessPayable, rcm.cess);
    put(credits, ledgers.supplier, doc.grandTotal);
    const roundOff = new Decimal(doc.roundOff);
    if (!roundOff.isZero()) {
        if (!ledgers.roundOff)
            throw new PurchaseVoucherBuildError('round_off_ledger_missing');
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
    const purchaseLines = [...debits.map(toLine('debit')), ...credits.map(toLine('credit'))];
    const out = direction === 'purchase' ? purchaseLines : purchaseLines.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
    return { type: direction === 'purchase' ? 'purchase' : 'debit_note', date: doc.date, lines: out };
}
// -------------------------------------------------- module-load registrations
// The debit-note source and stock source are registered by their own ticket (T-1405).
// A purchase voucher belongs to purchase: accounting routes cannot edit, void or reverse it (T-0801 D13).
registerVoucherSource('purchase_bill', { ownerModule: 'purchase' });
// The stock ledger resolves a movement's document number through the owner (T-1201 D9). The bill is the goods receipt (Q-PUR-15 A).
registerStockSource('purchase_bill', {
    ownerModule: 'purchase',
    documentNumbers: (client, companyId, ids) => repo.documentNumbers(client, companyId, 'purchase_bill', ids),
});
//# sourceMappingURL=purchase.posting.js.map
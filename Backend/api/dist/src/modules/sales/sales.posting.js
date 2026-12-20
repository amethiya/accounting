import { Decimal } from 'decimal.js';
import * as repo from './sales.documents.repository.js';
import { registerVoucherSource } from '../accounting/accounting.service.js';
import { registerStockSource } from '../inventory/inventory.service.js';
const ZERO = new Decimal(0);
export class SalesVoucherBuildError extends Error {
    reason;
    constructor(reason) {
        super(reason);
        this.reason = reason;
        this.name = 'SalesVoucherBuildError';
    }
}
export function buildSalesVoucher(doc, ledgers, direction) {
    const debits = [];
    const credits = [];
    const put = (side, ledgerId, raw) => {
        const amount = new Decimal(raw);
        if (amount.gt(ZERO))
            side.push({ ledgerId, amount });
    };
    put(debits, ledgers.customer, doc.grandTotal);
    put(credits, ledgers.sales, doc.taxableTotal);
    put(credits, ledgers.outputCgst, doc.cgstTotal);
    put(credits, ledgers.outputSgst, doc.sgstTotal);
    put(credits, ledgers.outputIgst, doc.igstTotal);
    put(credits, ledgers.outputCess, doc.cessTotal);
    const roundOff = new Decimal(doc.roundOff);
    if (!roundOff.isZero()) {
        if (!ledgers.roundOff)
            throw new SalesVoucherBuildError('round_off_ledger_missing');
        if (roundOff.gt(ZERO))
            put(credits, ledgers.roundOff, roundOff);
        else
            put(debits, ledgers.roundOff, roundOff.abs());
    }
    const toLine = (side) => (e) => ({
        ledgerId: e.ledgerId,
        debit: side === 'debit' ? e.amount.toFixed(2) : '0.00',
        credit: side === 'credit' ? e.amount.toFixed(2) : '0.00',
    });
    const saleLines = [...debits.map(toLine('debit')), ...credits.map(toLine('credit'))];
    const lines = direction === 'sale' ? saleLines : saleLines.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
    return { type: direction === 'sale' ? 'sales' : 'credit_note', date: doc.date, lines };
}
// -------------------------------------------------- module-load registrations
// The credit-note source and the challan stock source are registered by their own tickets (T-1304, T-1305).
// A sales voucher belongs to sales: accounting routes cannot edit, void or reverse it (T-0801 D13).
registerVoucherSource('sales_invoice', { ownerModule: 'sales' });
// The stock ledger resolves a movement's document number through the owner (T-1201 D9).
registerStockSource('sales_invoice', {
    ownerModule: 'sales',
    documentNumbers: (client, companyId, ids) => repo.documentNumbers(client, companyId, 'sales_invoice', ids),
});
//# sourceMappingURL=sales.posting.js.map
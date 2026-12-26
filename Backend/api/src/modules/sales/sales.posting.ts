import { Decimal } from 'decimal.js';

import * as repo from './sales.documents.repository.js';
import { registerVoucherSource } from '../accounting/accounting.service.js';
import type { VoucherInput, VoucherLineInput } from '../accounting/accounting.types.js';
import { registerStockSource } from '../inventory/inventory.service.js';

/**
 * T-1302 D6: the sales voucher builder, written for both directions so the credit-note ticket
 * (T-1305) does not edit it. Pure: no I/O, no clock. Money is decimal.js (HANDOFF section 9.7).
 *
 * sale:   Dr customer control ledger grand_total
 *         Cr sales ledger taxable_total; Cr output CGST / SGST / IGST / cess for each non-zero total
 *         Cr TCS payable tcs_amount, when the invoice collects it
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
  /** TCS collected with the invoice; inside `grandTotal`. */
  tcsAmount?: string;
}

export interface SalesVoucherLedgers {
  customer: string;
  sales: string;
  outputCgst: string;
  outputSgst: string;
  outputIgst: string;
  outputCess: string;
  /** Needed only when the document carries TCS. */
  tcsPayable?: string;
  /** Needed only when the document has a non-zero round-off. */
  roundOff: string | null;
}

export type SalesDirection = 'sale' | 'return';

const ZERO = new Decimal(0);

export class SalesVoucherBuildError extends Error {
  constructor(readonly reason: 'round_off_ledger_missing') {
    super(reason);
    this.name = 'SalesVoucherBuildError';
  }
}

export function buildSalesVoucher(doc: SalesVoucherDoc, ledgers: SalesVoucherLedgers, direction: SalesDirection): Pick<VoucherInput, 'type' | 'date' | 'lines'> {
  const debits: Array<{ ledgerId: string; amount: Decimal }> = [];
  const credits: Array<{ ledgerId: string; amount: Decimal }> = [];
  const put = (side: typeof debits, ledgerId: string, raw: string | Decimal): void => {
    const amount = new Decimal(raw);
    if (amount.gt(ZERO)) side.push({ ledgerId, amount });
  };

  put(debits, ledgers.customer, doc.grandTotal);
  put(credits, ledgers.sales, doc.taxableTotal);
  put(credits, ledgers.outputCgst, doc.cgstTotal);
  put(credits, ledgers.outputSgst, doc.sgstTotal);
  put(credits, ledgers.outputIgst, doc.igstTotal);
  put(credits, ledgers.outputCess, doc.cessTotal);
  put(credits, ledgers.tcsPayable ?? '', doc.tcsAmount ?? '0');

  const roundOff = new Decimal(doc.roundOff);
  if (!roundOff.isZero()) {
    if (!ledgers.roundOff) throw new SalesVoucherBuildError('round_off_ledger_missing');
    if (roundOff.gt(ZERO)) put(credits, ledgers.roundOff, roundOff);
    else put(debits, ledgers.roundOff, roundOff.abs());
  }

  const toLine = (side: 'debit' | 'credit') => (e: { ledgerId: string; amount: Decimal }): VoucherLineInput => ({
    ledgerId: e.ledgerId,
    debit: side === 'debit' ? e.amount.toFixed(2) : '0.00',
    credit: side === 'credit' ? e.amount.toFixed(2) : '0.00',
  });
  const saleLines = [...debits.map(toLine('debit')), ...credits.map(toLine('credit'))];
  const lines =
    direction === 'sale' ? saleLines : saleLines.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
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
  partyNames: repo.partyNames,
});

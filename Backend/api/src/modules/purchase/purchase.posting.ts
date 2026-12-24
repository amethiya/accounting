import { Decimal } from 'decimal.js';

import * as repo from './purchase.documents.repository.js';
import { registerVoucherSource } from '../accounting/accounting.service.js';
import type { VoucherInput, VoucherLineInput } from '../accounting/accounting.types.js';
import { registerStockSource } from '../inventory/inventory.service.js';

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

const ZERO = new Decimal(0);

export class PurchaseVoucherBuildError extends Error {
  constructor(readonly reason: 'round_off_ledger_missing') {
    super(reason);
    this.name = 'PurchaseVoucherBuildError';
  }
}

export interface TaxComponents {
  cgst: Decimal;
  sgst: Decimal;
  igst: Decimal;
  cess: Decimal;
}

/** The ITC claimed and the reverse-charge tax payable, per component, summed over the lines. */
export function purchaseTaxComponents(lines: readonly PurchaseVoucherLine[]): { itc: TaxComponents; rcm: TaxComponents } {
  const itc: TaxComponents = { cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO };
  const rcm: TaxComponents = { cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO };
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

export function buildPurchaseVoucher(
  doc: PurchaseVoucherDoc,
  lines: readonly PurchaseVoucherLine[],
  ledgers: PurchaseVoucherLedgers,
  direction: PurchaseDirection,
): Pick<VoucherInput, 'type' | 'date' | 'lines'> {
  const debits: Array<{ ledgerId: string; amount: Decimal }> = [];
  const credits: Array<{ ledgerId: string; amount: Decimal }> = [];
  const put = (side: typeof debits, ledgerId: string, raw: string | Decimal): void => {
    const amount = new Decimal(raw);
    if (amount.gt(ZERO)) side.push({ ledgerId, amount });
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
    if (!ledgers.roundOff) throw new PurchaseVoucherBuildError('round_off_ledger_missing');
    if (roundOff.gt(ZERO)) put(debits, ledgers.roundOff, roundOff);
    else put(credits, ledgers.roundOff, roundOff.abs());
  }

  const toLine = (side: 'debit' | 'credit') => (e: { ledgerId: string; amount: Decimal }): VoucherLineInput => ({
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
  partyNames: repo.partyNames,
});

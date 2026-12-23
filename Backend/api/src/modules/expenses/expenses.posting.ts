import { Decimal } from 'decimal.js';

import { registerVoucherSource } from '../accounting/accounting.service.js';
import type { VoucherInput, VoucherLineInput } from '../accounting/accounting.types.js';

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
  /** M21: the cost centre the expense lines carry (never the tax or payment lines). */
  costCentreId?: string | null;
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

const ZERO = new Decimal(0);

export class ExpenseVoucherBuildError extends Error {
  constructor(readonly reason: 'round_off_ledger_missing') {
    super(reason);
    this.name = 'ExpenseVoucherBuildError';
  }
}

export interface TaxComponents {
  cgst: Decimal;
  sgst: Decimal;
  igst: Decimal;
  cess: Decimal;
}

/** The ITC claimed and the reverse-charge tax payable, per component, summed over the lines. */
export function expenseTaxComponents(lines: readonly ExpenseVoucherLine[]): { itc: TaxComponents; rcm: TaxComponents } {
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

/** Sum of (taxable + cost tax) per line ledger, in order of first appearance (T-1501 D7). */
export function expenseLedgerTotals(lines: readonly Pick<ExpenseVoucherLine, 'ledgerId' | 'taxableAmount' | 'costTaxAmount'>[]): Array<{ ledgerId: string; amount: string }> {
  const totals = new Map<string, Decimal>();
  for (const l of lines) totals.set(l.ledgerId, (totals.get(l.ledgerId) ?? ZERO).plus(l.taxableAmount).plus(l.costTaxAmount));
  return [...totals.entries()].map(([ledgerId, amount]) => ({ ledgerId, amount: amount.toFixed(2) }));
}

export function buildExpenseVoucher(
  doc: ExpenseVoucherDoc,
  lines: readonly ExpenseVoucherLine[],
  ledgers: ExpenseVoucherLedgers,
): Pick<VoucherInput, 'type' | 'date' | 'lines'> {
  const debits: Array<{ ledgerId: string; amount: Decimal; costCentreId?: string | null }> = [];
  const credits: typeof debits = [];
  const put = (side: typeof debits, ledgerId: string, raw: string | Decimal, costCentreId?: string | null): void => {
    const amount = new Decimal(raw);
    if (amount.gt(ZERO)) side.push({ ledgerId, amount, ...(costCentreId ? { costCentreId } : {}) });
  };

  const { itc, rcm } = expenseTaxComponents(lines);

  for (const lt of expenseLedgerTotals(lines)) put(debits, lt.ledgerId, lt.amount, doc.costCentreId);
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
    if (!ledgers.roundOff) throw new ExpenseVoucherBuildError('round_off_ledger_missing');
    if (roundOff.gt(ZERO)) put(debits, ledgers.roundOff, roundOff);
    else put(credits, ledgers.roundOff, roundOff.abs());
  }

  const toLine = (side: 'debit' | 'credit') => (e: (typeof debits)[number]): VoucherLineInput => ({
    ledgerId: e.ledgerId,
    debit: side === 'debit' ? e.amount.toFixed(2) : '0.00',
    credit: side === 'credit' ? e.amount.toFixed(2) : '0.00',
    ...(e.costCentreId ? { costCentreId: e.costCentreId } : {}),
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

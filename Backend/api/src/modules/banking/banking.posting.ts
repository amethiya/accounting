import type { BankingInstrument } from '@books/shared';
import { Decimal } from 'decimal.js';

import type { VoucherInput, VoucherLineInput } from '../accounting/accounting.types.js';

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

const INSTRUMENT_LABEL: Record<BankingInstrument, string> = {
  cash: 'Cash',
  cheque: 'Cheque',
  bank_transfer: 'Bank transfer',
  upi: 'UPI',
  card: 'Card',
  other: 'Other',
};

export const instrumentLabel = (instrument: BankingInstrument): string => INSTRUMENT_LABEL[instrument];

/** The reference shown against the instrument: the cheque number, else the typed instrument reference. */
export const instrumentRefOf = (doc: Pick<BankingVoucherDoc, 'chequeNumber' | 'instrumentReference'>): string | null =>
  doc.chequeNumber ?? doc.instrumentReference;

export function buildBankingVoucher(doc: BankingVoucherDoc, ledgers: BankingVoucherLedgers): Pick<VoucherInput, 'type' | 'date' | 'lines'> {
  const amount = new Decimal(doc.amount).toFixed(2);
  const ref = instrumentRefOf(doc);
  const narration = ref ? `${instrumentLabel(doc.instrument)} ${ref}` : null;
  const line = (ledgerId: string, side: 'debit' | 'credit'): VoucherLineInput => ({
    ledgerId,
    debit: side === 'debit' ? amount : '0.00',
    credit: side === 'credit' ? amount : '0.00',
    narration,
  });
  // receipt: Dr cash/bank, Cr counterparty. payment and contra: Dr counterparty (or the contra "to" ledger), Cr cash/bank (or the "from" ledger).
  const lines =
    doc.docType === 'receipt'
      ? [line(ledgers.cashBank, 'debit'), line(ledgers.counterparty, 'credit')]
      : [line(ledgers.counterparty, 'debit'), line(ledgers.cashBank, 'credit')];
  return { type: doc.docType, date: doc.date, lines };
}

// ------------------------------------------------------------------ bounce (T-1606 D5)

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
export function buildBounceVoucher(
  doc: BounceVoucherDoc,
  ledgers: BounceVoucherLedgers,
  charges: { amount: string; ledgerId: string } | null,
): Pick<VoucherInput, 'type' | 'lines'> {
  const amount = new Decimal(doc.amount);
  const fee = charges ? new Decimal(charges.amount) : new Decimal(0);
  const line = (ledgerId: string, debit: Decimal, credit: Decimal): VoucherLineInput => ({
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
    if (charges) lines.push(line(charges.ledgerId, fee, zero));
    lines.push(line(ledgers.cashBank, zero, amount.plus(fee)));
    return { type: 'payment', lines };
  }
  const lines = [line(ledgers.cashBank, amount, zero), line(ledgers.counterparty, zero, amount)];
  if (charges) lines.push(line(charges.ledgerId, fee, zero), line(ledgers.cashBank, zero, fee));
  return { type: 'receipt', lines };
}

/** `Cheque <no.> returned: <reason>`; the preview has no reason yet, so it reads `Cheque <no.> returned`. */
export const bounceNarration = (chequeNumber: string, reason: string): string => `Cheque ${chequeNumber} returned${reason ? `: ${reason}` : ''}`.slice(0, 1000);

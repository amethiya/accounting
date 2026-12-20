import { Decimal } from 'decimal.js';

import { computeSalesTax, type SalesTaxLineResult, type SalesTaxTotals } from './compute.js';

/**
 * The credit-note line computation (T-1305 D3). Pure: no I/O, no clock, no globals. A credit
 * note never recomputes the sale from scratch: it takes a share of the posted invoice line so
 * the credits on one invoice can add up to exactly the invoice and never a paisa more.
 *
 * Return line (quantity q of an invoice line with quantity Q):
 *   taxable = round2(L.taxable x q / Q); each tax component the same way.
 *   When q equals the WHOLE remaining quantity (Q minus what live returns already took), the
 *   line takes "invoice amount minus already credited" instead, so the final return closes the
 *   invoice line exactly. "Already credited" counts every live credit note on the line.
 *   Display: rate = L.rate, gross = round2(q x L.rate), discount = max(gross - taxable, 0) for
 *   exclusive pricing and 0 for inclusive pricing.
 * Adjustment (value) line: taxable = round2(amount); the taxes are computed from it at the
 *   invoice line's rates with the T-1301 rules (`kind: 'value'`), then capped at what is left of
 *   the invoice line's tax so an adjustment cannot credit more tax than was charged.
 *
 * Totals and round-off follow T-1301 steps 5 and 6. Rates come from the invoice line, nothing is
 * hard-coded (HANDOFF section 9.5). Money is decimal.js, never a number (section 9.7).
 */

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const ZERO = new D(0);

/** The posted invoice line a credit line refers to. */
export interface CreditInvoiceLine {
  quantity: string | null;
  rate: string | null;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  cessAmount: string;
  /** Percent strings as stored on the invoice line. */
  taxRate: string;
  cessRate: string;
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
}

/** What live credit notes (other than the one being computed) already took from that invoice line. */
export interface CreditedSoFar {
  /** Quantity taken by live returns. */
  quantity: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
}

export interface CreditContext {
  /** Invoice header values, copied to the credit note. */
  supplierStateCode: string;
  placeOfSupply: string;
  pricesIncludeTax: boolean;
}

export type CreditLineInput =
  | { kind: 'return'; quantity: string; invoice: CreditInvoiceLine; credited: CreditedSoFar }
  | { kind: 'adjustment'; amount: string; invoice: CreditInvoiceLine; credited: CreditedSoFar };

const round2 = (v: Decimal): Decimal => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const money = (v: Decimal): string => v.toFixed(2);

export function computeCreditLine(ctx: CreditContext, input: CreditLineInput): SalesTaxLineResult {
  const L = input.invoice;
  const credited = input.credited;
  const left = {
    taxable: Decimal.max(new D(L.taxableAmount).minus(credited.taxable), ZERO),
    cgst: Decimal.max(new D(L.cgstAmount).minus(credited.cgst), ZERO),
    sgst: Decimal.max(new D(L.sgstAmount).minus(credited.sgst), ZERO),
    igst: Decimal.max(new D(L.igstAmount).minus(credited.igst), ZERO),
    cess: Decimal.max(new D(L.cessAmount).minus(credited.cess), ZERO),
  };

  let gross: Decimal;
  let discount = ZERO;
  let taxable: Decimal;
  let cgst: Decimal;
  let sgst: Decimal;
  let igst: Decimal;
  let cess: Decimal;

  if (input.kind === 'return') {
    const q = new D(input.quantity);
    const total = new D(L.quantity ?? '0');
    if (!q.gt(0) || !total.gt(0)) throw new Error('computeCreditLine: a return needs a positive quantity against a quantity line.');
    const remainingQty = total.minus(credited.quantity);
    const share = (invoiceAmount: string, remaining: Decimal): Decimal => (q.eq(remainingQty) ? remaining : round2(new D(invoiceAmount).mul(q).div(total)));
    taxable = share(L.taxableAmount, left.taxable);
    cgst = share(L.cgstAmount, left.cgst);
    sgst = share(L.sgstAmount, left.sgst);
    igst = share(L.igstAmount, left.igst);
    cess = share(L.cessAmount, left.cess);
    gross = round2(q.mul(L.rate ?? '0'));
    discount = ctx.pricesIncludeTax ? ZERO : Decimal.max(gross.minus(taxable), ZERO);
  } else {
    const computed = computeSalesTax(
      { supplierStateCode: ctx.supplierStateCode, placeOfSupply: ctx.placeOfSupply, pricesIncludeTax: false, roundOff: false },
      [{ kind: 'value', amount: input.amount, taxRate: L.taxRate, cessRate: L.cessRate }],
    ).lines[0]!;
    taxable = new D(computed.taxableAmount);
    gross = taxable;
    cgst = Decimal.min(new D(computed.cgstAmount), left.cgst);
    sgst = Decimal.min(new D(computed.sgstAmount), left.sgst);
    igst = Decimal.min(new D(computed.igstAmount), left.igst);
    cess = Decimal.min(new D(computed.cessAmount), left.cess);
  }

  return {
    grossAmount: money(gross),
    discountAmount: money(discount),
    taxableAmount: money(taxable),
    cgstRate: L.cgstRate,
    cgstAmount: money(cgst),
    sgstRate: L.sgstRate,
    sgstAmount: money(sgst),
    igstRate: L.igstRate,
    igstAmount: money(igst),
    cessAmount: money(cess),
    lineTotal: money(taxable.plus(cgst).plus(sgst).plus(igst).plus(cess)),
  };
}

/** Totals and round-off of computed credit lines (T-1301 steps 5 and 6). */
export function computeCreditTotals(lines: SalesTaxLineResult[], roundOff: boolean): SalesTaxTotals {
  const sum = (pick: (l: SalesTaxLineResult) => string): Decimal => lines.reduce((s, l) => s.plus(pick(l)), ZERO);
  const taxable = sum((l) => l.taxableAmount);
  const cgst = sum((l) => l.cgstAmount);
  const sgst = sum((l) => l.sgstAmount);
  const igst = sum((l) => l.igstAmount);
  const cess = sum((l) => l.cessAmount);
  const preRound = taxable.plus(cgst).plus(sgst).plus(igst).plus(cess);
  const grand = roundOff ? preRound.toDecimalPlaces(0, Decimal.ROUND_HALF_UP) : preRound;
  return {
    grossTotal: money(sum((l) => l.grossAmount)),
    discountTotal: money(sum((l) => l.discountAmount)),
    taxableTotal: money(taxable),
    cgstTotal: money(cgst),
    sgstTotal: money(sgst),
    igstTotal: money(igst),
    cessTotal: money(cess),
    roundOff: money(grand.minus(preRound)),
    grandTotal: money(grand),
  };
}

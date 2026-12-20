import { Decimal } from 'decimal.js';

import { PLACE_OF_SUPPLY_CODES, stateKindOf } from '../masters/indian-states.js';

/**
 * The one GST tax computation for sales documents (T-1301 D4, D5). Pure: no I/O,
 * no clock, no globals. The server calls it to compute and store every amount on
 * every save; the web imports the same function to show live totals (display
 * only, after a save the server's figures win). Money is decimal.js end to end
 * (HANDOFF section 9.7), never a JavaScript number. Every rate comes from the
 * caller (`tax_rates` data), nothing is hard-coded here (section 9.5).
 *
 * Rules (precision 40, ROUND_HALF_UP, rounded only where stated):
 *  1. regime = intra when placeOfSupply === supplierStateCode, else inter.
 *     Places 96 and 97 are always inter (Q-SAL-04 A).
 *  2. Quantity line: gross = round2(qty x rate). Percent discount =
 *     round2(gross x value / 100) with value <= 100; amount discount =
 *     round2(value) with value <= gross; otherwise SALES_DISCOUNT_INVALID.
 *     net = gross - discount.
 *  3. Exclusive pricing: taxable = net. Inclusive: taxable =
 *     round2(net x 100 / (100 + taxRate + cessRate)); tax is then computed on
 *     taxable as usual, so lineTotal may differ from the typed price by a paisa
 *     that ends in round-off (Q-SAL-24 A). Value line: gross = taxable =
 *     round2(amount), discount = 0.
 *  4. Intra: cgstRate = sgstRate = taxRate / 2, each amount =
 *     round2(taxable x half / 100), igst = 0. Inter: igstRate = taxRate,
 *     igst = round2(taxable x taxRate / 100), cgst = sgst = 0. cess =
 *     round2(taxable x cessRate / 100). Tax is per line, per component (Q-SAL-05 A).
 *  5. lineTotal = taxable + cgst + sgst + igst + cess. Totals sum the lines.
 *  6. preRound = taxableTotal + the four tax totals. Round-off on:
 *     grandTotal = round0(preRound) half-up, roundOff = grandTotal - preRound
 *     (range -0.49 to +0.50). Off: roundOff = 0.00, grandTotal = preRound.
 *  7. stateHalfLabel = 'UTGST' when the supplier state is a UT without a
 *     legislature (kind 'ut'), else 'SGST'. A label only: stored and posted as SGST.
 *
 * Worked examples (must be reproduced exactly; scripts/dev/sales-compute.ts prints them):
 *  E1 supplier 27, POS 27, exclusive, round-off on. Lines: (a) qty 3 x 1250.0000,
 *     10% discount, GST 18%; (b) qty 1 x 999.99, GST 12%.
 *     (a) gross 3750.00, discount 375.00, taxable 3375.00, CGST 303.75, SGST 303.75.
 *     (b) taxable 999.99, CGST 60.00 (59.9994), SGST 60.00.
 *     Totals: taxable 4374.99, CGST 363.75, SGST 363.75, preRound 5102.49,
 *     roundOff -0.49, grand 5102.00.
 *  E2 as E1, POS 29: IGST (a) 607.50, (b) 120.00 (119.9988), IGST total 727.50,
 *     grand 5102.00, roundOff -0.49.
 *  E3 supplier 27, POS 27, inclusive: qty 1 x 100.00, GST 18%: taxable 84.75
 *     (84.7457...), CGST 7.63, SGST 7.63, lineTotal 100.01, roundOff -0.01, grand 100.00.
 *  E4 supplier 04 (UT), POS 04: qty 2 x 50.00, GST 5%: intra, stateHalfLabel UTGST,
 *     CGST 2.50, SGST 2.50, grand 105.00.
 *  E5 supplier 27, POS 96: qty 1 x 1000.00, GST 18%, cess 0: inter, IGST 180.00, grand 1180.00.
 */

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export interface TaxLineInput {
  kind: 'quantity' | 'value';
  /** NUMERIC(18,4) string, > 0 (quantity lines). */
  quantity?: string;
  /** NUMERIC(18,4) string, >= 0 (quantity lines). */
  rate?: string;
  /** Quantity lines only. */
  discount?: { kind: 'percent' | 'amount'; value: string } | null;
  /** Taxable amount (value lines), >= 0. */
  amount?: string;
  /** Percent, from tax_rates.rate. */
  taxRate: string;
  /** Percent, from tax_rates.cess_rate. */
  cessRate: string;
}

export interface TaxContext {
  /** Company state, 2 digits. */
  supplierStateCode: string;
  /** 2 digits, in PLACE_OF_SUPPLY_CODES. */
  placeOfSupply: string;
  pricesIncludeTax: boolean;
  roundOff: boolean;
}

export interface SalesTaxLineResult {
  grossAmount: string;
  discountAmount: string;
  taxableAmount: string;
  cgstRate: string;
  cgstAmount: string;
  sgstRate: string;
  sgstAmount: string;
  igstRate: string;
  igstAmount: string;
  cessAmount: string;
  lineTotal: string;
}

export interface SalesTaxTotals {
  grossTotal: string;
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  cessTotal: string;
  roundOff: string;
  grandTotal: string;
}

export interface SalesTaxBreakupRow {
  taxRate: string;
  cessRate: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
}

export interface SalesTaxResult {
  regime: 'intra' | 'inter';
  stateHalfLabel: 'SGST' | 'UTGST';
  lines: SalesTaxLineResult[];
  totals: SalesTaxTotals;
  /** Grouped by (taxRate, cessRate), ascending. */
  breakup: SalesTaxBreakupRow[];
}

/** Reasons the compute itself can refuse; the server maps them onto the error catalog. */
export class SalesTaxError extends Error {
  constructor(
    readonly reason: 'SALES_DISCOUNT_INVALID' | 'SALES_PLACE_OF_SUPPLY_INVALID',
    readonly params: Record<string, string | number>,
  ) {
    super(reason);
    this.name = 'SalesTaxError';
  }
}

const ZERO = new D(0);
const HUNDRED = new D(100);

function round2(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

function money(value: Decimal): string {
  return value.toFixed(2);
}

/** A percentage with at most 4 decimal places and at least 2 ("9.00", "2.50", "0.125"). */
function percent(value: Decimal): string {
  const fixed = value.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
  return fixed.replace(/0{1,2}$/, '');
}

function requireDecimal(raw: string | undefined, what: string, lineNo: number): Decimal {
  if (raw === undefined) throw new Error(`computeSalesTax: line ${lineNo} is missing ${what}.`);
  const value = new D(raw);
  if (!value.isFinite()) throw new Error(`computeSalesTax: line ${lineNo} has a non-numeric ${what}.`);
  return value;
}

export function computeSalesTax(ctx: TaxContext, lines: TaxLineInput[]): SalesTaxResult {
  if (!PLACE_OF_SUPPLY_CODES.includes(ctx.placeOfSupply)) {
    throw new SalesTaxError('SALES_PLACE_OF_SUPPLY_INVALID', { code: ctx.placeOfSupply });
  }
  const special = ctx.placeOfSupply === '96' || ctx.placeOfSupply === '97';
  const regime: 'intra' | 'inter' = !special && ctx.placeOfSupply === ctx.supplierStateCode ? 'intra' : 'inter';
  const stateHalfLabel = stateKindOf(ctx.supplierStateCode) === 'ut' ? 'UTGST' : 'SGST';

  const results: SalesTaxLineResult[] = [];
  const sums = { gross: ZERO, discount: ZERO, taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO };
  const groups = new Map<string, { taxRate: Decimal; cessRate: Decimal; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal; cess: Decimal }>();

  lines.forEach((line, index) => {
    const lineNo = index + 1;
    const taxRate = requireDecimal(line.taxRate, 'taxRate', lineNo);
    const cessRate = requireDecimal(line.cessRate, 'cessRate', lineNo);

    let gross: Decimal;
    let discount = ZERO;
    let taxable: Decimal;

    if (line.kind === 'quantity') {
      const quantity = requireDecimal(line.quantity, 'quantity', lineNo);
      const rate = requireDecimal(line.rate, 'rate', lineNo);
      if (quantity.lte(0) || rate.lt(0)) throw new Error(`computeSalesTax: line ${lineNo} has a non-positive quantity or negative rate.`);
      gross = round2(quantity.mul(rate));
      if (line.discount) {
        const value = new D(line.discount.value);
        if (!value.isFinite() || value.lt(0)) throw new SalesTaxError('SALES_DISCOUNT_INVALID', { lineNo });
        if (line.discount.kind === 'percent') {
          if (value.gt(100)) throw new SalesTaxError('SALES_DISCOUNT_INVALID', { lineNo });
          discount = round2(gross.mul(value).div(HUNDRED));
        } else {
          discount = round2(value);
          if (discount.gt(gross)) throw new SalesTaxError('SALES_DISCOUNT_INVALID', { lineNo });
        }
      }
      const net = gross.minus(discount);
      taxable = ctx.pricesIncludeTax ? round2(net.mul(HUNDRED).div(HUNDRED.plus(taxRate).plus(cessRate))) : net;
    } else {
      const amount = requireDecimal(line.amount, 'amount', lineNo);
      if (amount.lt(0)) throw new Error(`computeSalesTax: line ${lineNo} has a negative amount.`);
      gross = round2(amount);
      taxable = gross;
    }

    let cgstRate = ZERO;
    let sgstRate = ZERO;
    let igstRate = ZERO;
    let cgst = ZERO;
    let sgst = ZERO;
    let igst = ZERO;
    if (regime === 'intra') {
      const half = taxRate.div(2);
      cgstRate = half;
      sgstRate = half;
      cgst = round2(taxable.mul(half).div(HUNDRED));
      sgst = round2(taxable.mul(half).div(HUNDRED));
    } else {
      igstRate = taxRate;
      igst = round2(taxable.mul(taxRate).div(HUNDRED));
    }
    const cess = round2(taxable.mul(cessRate).div(HUNDRED));
    const lineTotal = taxable.plus(cgst).plus(sgst).plus(igst).plus(cess);

    results.push({
      grossAmount: money(gross),
      discountAmount: money(discount),
      taxableAmount: money(taxable),
      cgstRate: percent(cgstRate),
      cgstAmount: money(cgst),
      sgstRate: percent(sgstRate),
      sgstAmount: money(sgst),
      igstRate: percent(igstRate),
      igstAmount: money(igst),
      cessAmount: money(cess),
      lineTotal: money(lineTotal),
    });

    sums.gross = sums.gross.plus(gross);
    sums.discount = sums.discount.plus(discount);
    sums.taxable = sums.taxable.plus(taxable);
    sums.cgst = sums.cgst.plus(cgst);
    sums.sgst = sums.sgst.plus(sgst);
    sums.igst = sums.igst.plus(igst);
    sums.cess = sums.cess.plus(cess);

    const groupKey = `${taxRate.toFixed(4)}|${cessRate.toFixed(4)}`;
    const group = groups.get(groupKey) ?? { taxRate, cessRate, taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO };
    group.taxable = group.taxable.plus(taxable);
    group.cgst = group.cgst.plus(cgst);
    group.sgst = group.sgst.plus(sgst);
    group.igst = group.igst.plus(igst);
    group.cess = group.cess.plus(cess);
    groups.set(groupKey, group);
  });

  const preRound = sums.taxable.plus(sums.cgst).plus(sums.sgst).plus(sums.igst).plus(sums.cess);
  const grandTotal = ctx.roundOff ? preRound.toDecimalPlaces(0, Decimal.ROUND_HALF_UP) : preRound;
  const roundOff = grandTotal.minus(preRound);

  const breakup = [...groups.values()]
    .sort((a, b) => a.taxRate.comparedTo(b.taxRate) || a.cessRate.comparedTo(b.cessRate))
    .map((g) => ({
      taxRate: percent(g.taxRate),
      cessRate: percent(g.cessRate),
      taxable: money(g.taxable),
      cgst: money(g.cgst),
      sgst: money(g.sgst),
      igst: money(g.igst),
      cess: money(g.cess),
    }));

  return {
    regime,
    stateHalfLabel,
    lines: results,
    totals: {
      grossTotal: money(sums.gross),
      discountTotal: money(sums.discount),
      taxableTotal: money(sums.taxable),
      cgstTotal: money(sums.cgst),
      sgstTotal: money(sums.sgst),
      igstTotal: money(sums.igst),
      cessTotal: money(sums.cess),
      roundOff: money(roundOff),
      grandTotal: money(grandTotal),
    },
    breakup,
  };
}

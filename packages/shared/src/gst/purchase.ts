import { Decimal } from 'decimal.js';

import {
  computeSalesTax,
  SalesTaxError,
  type SalesTaxLineResult,
  type TaxLineInput,
} from './compute.js';

/**
 * Purchase tax computation (T-1401 D10): input tax credit (ITC) and reverse charge (RCM)
 * on top of `computeSalesTax`. Pure: no I/O, no clock, no globals. The server stores
 * and the web previews from this one function. It CALLS `computeSalesTax` for every
 * per-line amount and never re-implements GST rounding (HANDOFF section 9.5, 9.7).
 *
 * Context: the "supplier state" of the sales arithmetic is the SUPPLIER's state, the place of
 * supply defaults to the company's state (Q-PUR-19 A), so regime = intra when they are equal.
 *
 * Rules (precision 40, ROUND_HALF_UP, rounded only where stated; money out is 2 dp, unit cost 4 dp):
 *  1. When the supplier is unregistered and the line is not reverse charge, the line's tax and
 *     cess rate are replaced by "0" before computing (D5). Those are the applied rates.
 *  2. Amounts per line come from `computeSalesTax` with roundOff false: one call for the
 *     non-RCM lines with `pricesIncludeTax` as given, one for the RCM lines with
 *     `pricesIncludeTax` false (D8); results go back in input order.
 *  3. lineTax = cgst + sgst + igst + cess. itcAmount = lineTax when the recipient is registered
 *     and the line is `eligible`, else 0 (per component too). costTaxAmount = lineTax - itcAmount.
 *     payableTax = 0 for an RCM line, else lineTax. supplierLineTotal = taxable + payableTax.
 *     Goods quantity lines: stockUnitCost = round4((taxable + costTaxAmount) / quantity).
 *  4. Totals are sums of the lines; rcm* sum the components of RCM lines; itc* sum itcAmount per component.
 *  5. preRound = taxable + cgst + sgst + igst + cess - rcmTaxTotal (= sum of supplierLineTotal).
 *     Round-off as sales step 6 on preRound. grandTotal is the amount payable to the supplier.
 *  6. Breakup groups by (taxRate, cessRate, reverseCharge) ascending, RCM groups last.
 *
 * Worked examples (scripts/dev/purchase-compute.ts prints and checks them):
 *  P1 supplier 27 registered, POS 27, recipient registered, exclusive, round-off on.
 *     (a) goods 10 x 450.00, 18 %, eligible; (b) service 1 x 2000.00, 18 %, ineligible;
 *     (c) service 1 x 1000.00, 18 %, RCM, eligible.
 *     (a) taxable 4500.00, CGST 405.00, SGST 405.00, unit cost 450.0000.
 *     (b) taxable 2000.00, CGST 180.00, SGST 180.00, costTax 360.00.
 *     (c) taxable 1000.00, CGST 90.00, SGST 90.00, payableTax 0.
 *     Totals: taxable 7500.00, CGST 675.00, SGST 675.00, rcmTax 180.00, itc 990.00 (CGST 495.00,
 *     SGST 495.00), costTax 360.00, preRound 8670.00, roundOff 0.00, grand 8670.00.
 *  P2 supplier 29 registered, POS 27, exclusive, round-off on: goods 3 x 333.33, 12 %, eligible.
 *     gross 999.99, IGST 120.00 (119.9988), preRound 1119.99, roundOff +0.01, grand 1120.00, unit cost 333.3300.
 *  P3 supplier 27 unregistered, POS 27: (a) goods 2 x 500.00 at item rate 18 %: applied rate 0, tax 0,
 *     unit cost 500.0000; (b) service 1 x 300.00, 5 %, RCM, eligible: CGST 7.50, SGST 7.50, rcmTax 15.00,
 *     itc 15.00. Totals: taxable 1300.00, grand 1300.00.
 *  P4 supplier 27 registered, POS 27, inclusive: goods 1 x 118.00, 18 %, ineligible: taxable 100.00,
 *     CGST 9.00, SGST 9.00, lineTotal 118.00, costTax 18.00, unit cost 118.0000, grand 118.00.
 *  P5 as P1 with the recipient unregistered, line (a) only: itc 0, costTax 810.00, unit cost 531.0000, grand 5310.00.
 */

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const ZERO = new D(0);

export type ItcEligibility = 'eligible' | 'ineligible' | 'reversal';

export interface PurchaseLineInput extends TaxLineInput {
  reverseCharge: boolean;
  itcEligibility: ItcEligibility;
  /** Goods quantity lines get a stock unit cost (D9); services never do. */
  itemType: 'goods' | 'service';
}

export interface PurchaseTaxContext {
  /** Supplier's state (2 digits; 96/97 allowed). */
  supplierStateCode: string;
  /** PLACE_OF_SUPPLY_CODES; defaults to the company state. */
  placeOfSupply: string;
  pricesIncludeTax: boolean;
  roundOff: boolean;
  /** Supplier GSTIN present (D5). */
  supplierRegistered: boolean;
  /** Company GSTIN present (D6). */
  recipientRegistered: boolean;
}

/** A line already taxed by `computeSalesTax` (or a debit-note line computation), with the rates that were applied. */
export interface TaxedLine extends SalesTaxLineResult {
  /** Applied GST rate percent and cess percent, for the breakup. */
  taxRate: string;
  cessRate: string;
}

export interface PurchaseLineSummaryInput extends TaxedLine {
  reverseCharge: boolean;
  itcEligibility: ItcEligibility;
  /** Present on quantity lines. */
  quantity?: string;
  itemType: 'goods' | 'service';
}

export interface PurchaseTaxLineResult extends SalesTaxLineResult {
  appliedTaxRate: string;
  appliedCessRate: string;
  lineTax: string;
  itcAmount: string;
  itcCgst: string;
  itcSgst: string;
  itcIgst: string;
  itcCess: string;
  costTaxAmount: string;
  payableTax: string;
  supplierLineTotal: string;
  stockUnitCost: string | null;
}

export interface PurchaseTaxTotals {
  grossTotal: string;
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  cessTotal: string;
  rcmCgst: string;
  rcmSgst: string;
  rcmIgst: string;
  rcmCess: string;
  rcmTaxTotal: string;
  itcCgst: string;
  itcSgst: string;
  itcIgst: string;
  itcCess: string;
  itcTotal: string;
  costTaxTotal: string;
  roundOff: string;
  grandTotal: string;
}

export interface PurchaseBreakupRow {
  taxRate: string;
  cessRate: string;
  reverseCharge: boolean;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
}

export interface PurchaseTaxResult {
  regime: 'intra' | 'inter';
  stateHalfLabel: 'SGST' | 'UTGST';
  lines: PurchaseTaxLineResult[];
  totals: PurchaseTaxTotals;
  breakup: PurchaseBreakupRow[];
}

const round2 = (v: Decimal): Decimal => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const money = (v: Decimal): string => v.toFixed(2);

/** A percentage with at most 4 decimal places and at least 2, as the sales breakup prints it. */
function percent(value: Decimal): string {
  return value.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4).replace(/0{1,2}$/, '');
}

/** Runs `computeSalesTax` on a subset of lines and puts any line number in an error back to the original numbering. */
function computeSubset(
  ctx: { supplierStateCode: string; placeOfSupply: string; pricesIncludeTax: boolean },
  lines: TaxLineInput[],
  originalNos: number[],
): ReturnType<typeof computeSalesTax> {
  try {
    return computeSalesTax({ ...ctx, roundOff: false }, lines);
  } catch (err) {
    if (err instanceof SalesTaxError && typeof err.params.lineNo === 'number') {
      throw new SalesTaxError(err.reason, { ...err.params, lineNo: originalNos[err.params.lineNo - 1] ?? err.params.lineNo });
    }
    throw err;
  }
}

export function computePurchaseTax(ctx: PurchaseTaxContext, lines: PurchaseLineInput[]): PurchaseTaxResult {
  const applied = lines.map((line): PurchaseLineInput =>
    !ctx.supplierRegistered && !line.reverseCharge ? { ...line, taxRate: '0', cessRate: '0' } : line,
  );
  const base = { supplierStateCode: ctx.supplierStateCode, placeOfSupply: ctx.placeOfSupply };

  const normalIdx: number[] = [];
  const rcmIdx: number[] = [];
  applied.forEach((l, i) => (l.reverseCharge ? rcmIdx : normalIdx).push(i));
  const strip = (l: PurchaseLineInput): TaxLineInput => {
    const { reverseCharge: _r, itcEligibility: _i, itemType: _t, ...tax } = l;
    return tax;
  };

  // Always call at least once so an invalid place of supply is refused even for an empty document.
  const normalCall = computeSubset({ ...base, pricesIncludeTax: ctx.pricesIncludeTax }, normalIdx.map((i) => strip(applied[i]!)), normalIdx.map((i) => i + 1));
  const rcmCall = rcmIdx.length > 0 ? computeSubset({ ...base, pricesIncludeTax: false }, rcmIdx.map((i) => strip(applied[i]!)), rcmIdx.map((i) => i + 1)) : null;

  const taxed: SalesTaxLineResult[] = new Array<SalesTaxLineResult>(applied.length);
  normalIdx.forEach((origin, k) => (taxed[origin] = normalCall.lines[k]!));
  rcmIdx.forEach((origin, k) => (taxed[origin] = rcmCall!.lines[k]!));

  const summaryLines: PurchaseLineSummaryInput[] = applied.map((l, i) => ({
    ...taxed[i]!,
    taxRate: l.taxRate,
    cessRate: l.cessRate,
    reverseCharge: l.reverseCharge,
    itcEligibility: l.itcEligibility,
    ...(l.kind === 'quantity' && l.quantity !== undefined ? { quantity: l.quantity } : {}),
    itemType: l.itemType,
  }));

  return summarizePurchaseLines(summaryLines, {
    roundOff: ctx.roundOff,
    recipientRegistered: ctx.recipientRegistered,
    regime: normalCall.regime,
    stateHalfLabel: normalCall.stateHalfLabel,
  });
}

/**
 * Shared by bills (after `computeSalesTax`) and debit notes (after `computeCreditLine`, wired in T-1405).
 * `regime` and `stateHalfLabel` depend only on the document context, so the caller passes them; when
 * omitted the regime is inferred from the lines (any IGST means inter) and the label is SGST.
 */
export function summarizePurchaseLines(
  lines: PurchaseLineSummaryInput[],
  opts: { roundOff: boolean; recipientRegistered: boolean; regime?: 'intra' | 'inter'; stateHalfLabel?: 'SGST' | 'UTGST' },
): PurchaseTaxResult {
  const t = {
    gross: ZERO, discount: ZERO, taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO,
    rcmCgst: ZERO, rcmSgst: ZERO, rcmIgst: ZERO, rcmCess: ZERO,
    itcCgst: ZERO, itcSgst: ZERO, itcIgst: ZERO, itcCess: ZERO, costTax: ZERO, supplier: ZERO,
  };
  const groups = new Map<string, { taxRate: Decimal; cessRate: Decimal; reverseCharge: boolean; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal; cess: Decimal }>();
  let anyIgst = false;

  const out = lines.map((line): PurchaseTaxLineResult => {
    const taxable = new D(line.taxableAmount);
    const cgst = new D(line.cgstAmount);
    const sgst = new D(line.sgstAmount);
    const igst = new D(line.igstAmount);
    const cess = new D(line.cessAmount);
    const lineTax = cgst.plus(sgst).plus(igst).plus(cess);
    const claim = opts.recipientRegistered && line.itcEligibility === 'eligible';
    const itcCgst = claim ? cgst : ZERO;
    const itcSgst = claim ? sgst : ZERO;
    const itcIgst = claim ? igst : ZERO;
    const itcCess = claim ? cess : ZERO;
    const itc = itcCgst.plus(itcSgst).plus(itcIgst).plus(itcCess);
    const costTax = lineTax.minus(itc);
    const payable = line.reverseCharge ? ZERO : lineTax;
    const supplierLineTotal = taxable.plus(payable);

    let stockUnitCost: string | null = null;
    if (line.itemType === 'goods' && line.quantity !== undefined) {
      const qty = new D(line.quantity);
      if (qty.gt(0)) stockUnitCost = taxable.plus(costTax).div(qty).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
    }

    t.gross = t.gross.plus(line.grossAmount);
    t.discount = t.discount.plus(line.discountAmount);
    t.taxable = t.taxable.plus(taxable);
    t.cgst = t.cgst.plus(cgst);
    t.sgst = t.sgst.plus(sgst);
    t.igst = t.igst.plus(igst);
    t.cess = t.cess.plus(cess);
    if (line.reverseCharge) {
      t.rcmCgst = t.rcmCgst.plus(cgst);
      t.rcmSgst = t.rcmSgst.plus(sgst);
      t.rcmIgst = t.rcmIgst.plus(igst);
      t.rcmCess = t.rcmCess.plus(cess);
    }
    t.itcCgst = t.itcCgst.plus(itcCgst);
    t.itcSgst = t.itcSgst.plus(itcSgst);
    t.itcIgst = t.itcIgst.plus(itcIgst);
    t.itcCess = t.itcCess.plus(itcCess);
    t.costTax = t.costTax.plus(costTax);
    t.supplier = t.supplier.plus(supplierLineTotal);
    if (igst.gt(0)) anyIgst = true;

    const taxRate = new D(line.taxRate);
    const cessRate = new D(line.cessRate);
    const key = `${taxRate.toFixed(4)}|${cessRate.toFixed(4)}|${line.reverseCharge ? 1 : 0}`;
    const g = groups.get(key) ?? { taxRate, cessRate, reverseCharge: line.reverseCharge, taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO };
    g.taxable = g.taxable.plus(taxable);
    g.cgst = g.cgst.plus(cgst);
    g.sgst = g.sgst.plus(sgst);
    g.igst = g.igst.plus(igst);
    g.cess = g.cess.plus(cess);
    groups.set(key, g);

    return {
      grossAmount: line.grossAmount,
      discountAmount: line.discountAmount,
      taxableAmount: line.taxableAmount,
      cgstRate: line.cgstRate,
      cgstAmount: line.cgstAmount,
      sgstRate: line.sgstRate,
      sgstAmount: line.sgstAmount,
      igstRate: line.igstRate,
      igstAmount: line.igstAmount,
      cessAmount: line.cessAmount,
      lineTotal: line.lineTotal,
      appliedTaxRate: percent(taxRate),
      appliedCessRate: percent(cessRate),
      lineTax: money(lineTax),
      itcAmount: money(itc),
      itcCgst: money(itcCgst),
      itcSgst: money(itcSgst),
      itcIgst: money(itcIgst),
      itcCess: money(itcCess),
      costTaxAmount: money(costTax),
      payableTax: money(payable),
      supplierLineTotal: money(supplierLineTotal),
      stockUnitCost,
    };
  });

  const rcmTax = t.rcmCgst.plus(t.rcmSgst).plus(t.rcmIgst).plus(t.rcmCess);
  const itcTotal = t.itcCgst.plus(t.itcSgst).plus(t.itcIgst).plus(t.itcCess);
  const preRound = t.taxable.plus(t.cgst).plus(t.sgst).plus(t.igst).plus(t.cess).minus(rcmTax);
  const grand = opts.roundOff ? round2(preRound.toDecimalPlaces(0, Decimal.ROUND_HALF_UP)) : preRound;

  const breakup = [...groups.values()]
    .sort((a, b) => Number(a.reverseCharge) - Number(b.reverseCharge) || a.taxRate.comparedTo(b.taxRate) || a.cessRate.comparedTo(b.cessRate))
    .map((g) => ({
      taxRate: percent(g.taxRate),
      cessRate: percent(g.cessRate),
      reverseCharge: g.reverseCharge,
      taxable: money(g.taxable),
      cgst: money(g.cgst),
      sgst: money(g.sgst),
      igst: money(g.igst),
      cess: money(g.cess),
    }));

  return {
    regime: opts.regime ?? (anyIgst ? 'inter' : 'intra'),
    stateHalfLabel: opts.stateHalfLabel ?? 'SGST',
    lines: out,
    totals: {
      grossTotal: money(t.gross),
      discountTotal: money(t.discount),
      taxableTotal: money(t.taxable),
      cgstTotal: money(t.cgst),
      sgstTotal: money(t.sgst),
      igstTotal: money(t.igst),
      cessTotal: money(t.cess),
      rcmCgst: money(t.rcmCgst),
      rcmSgst: money(t.rcmSgst),
      rcmIgst: money(t.rcmIgst),
      rcmCess: money(t.rcmCess),
      rcmTaxTotal: money(rcmTax),
      itcCgst: money(t.itcCgst),
      itcSgst: money(t.itcSgst),
      itcIgst: money(t.itcIgst),
      itcCess: money(t.itcCess),
      itcTotal: money(itcTotal),
      costTaxTotal: money(t.costTax),
      roundOff: money(grand.minus(preRound)),
      grandTotal: money(grand),
    },
    breakup,
  };
}

import { Decimal } from 'decimal.js';

import {
  computePurchaseTax,
  type PurchaseLineInput,
  type PurchaseTaxLineResult,
  type PurchaseTaxResult,
} from '../gst/purchase.js';

/**
 * Expense tax computation (T-1501 D6): a thin mapping onto T-1401's `computePurchaseTax`. Pure: no I/O,
 * no clock, no globals. The server stores and the web previews from this one function. It contains NO
 * GST arithmetic or rounding of its own (HANDOFF section 9.5, 9.7): the unregistered-vendor rule (0 % on
 * non-RCM lines, Q-PUR-05 A), ITC and cost treatment (Q-PUR-02 A), reverse charge (Q-PUR-04 A) and the
 * company-without-GSTIN rule (Q-PUR-21 A) all come from `computePurchaseTax` unchanged.
 *
 * Each line is an amount, not a quantity (D4): it becomes a quantity-1 service line at `rate = amount`.
 * A line without a tax rate ("No GST", D4) is computed at 0 % and cannot be reverse charge.
 *
 * `ledgerTotals` (D7): per line ledger, sum of (taxable + cost tax), in order of first appearance. The
 * voucher builder (T-1503) writes one debit line per entry. Additions only; the amounts being added are
 * already rounded 2 dp strings.
 *
 * Worked examples (company state 27 with a GSTIN unless stated; scripts/dev/expense-compute.ts prints and
 * checks them; test-engineer turns them into fixtures later):
 *  E1 vendor 27 registered, POS 27, exclusive, round-off off.
 *     (a) Printing & Stationery 1000.00, 18 %, eligible; (b) Staff Welfare 500.00, 5 %, ineligible.
 *     (a) taxable 1000.00, CGST 90.00, SGST 90.00, itc 180.00. (b) taxable 500.00, CGST 12.50, SGST 12.50,
 *     costTax 25.00. Totals: taxable 1500.00, CGST 102.50, SGST 102.50, itc 180.00, costTax 25.00,
 *     grand 1705.00. ledgerTotals: Printing 1000.00, Staff Welfare 525.00.
 *  E2 vendor unregistered (no party, no GSTIN), POS 27, inclusive, round-off off.
 *     Travel & Conveyance 349.50, no tax rate: taxable 349.50, tax 0, grand 349.50.
 *  E3 party 27 registered, payable, exclusive: Professional & Legal Fees 10000.00, 18 %, RCM, eligible.
 *     CGST 900.00, SGST 900.00, rcmTax 1800.00, itc 1800.00, payableTax 0, grand 10000.00.
 *  E4 vendor GSTIN 29, POS 27, inclusive: Software & IT Subscriptions 1180.00, 18 %, eligible.
 *     taxable 1000.00, IGST 180.00, grand 1180.00.
 *  E5 as E1 line (a) only, company without GSTIN: itc 0, costTax 180.00, grand 1180.00,
 *     ledgerTotals Printing 1180.00.
 *  E6 vendor unregistered, inclusive: Repairs & Maintenance 590.00 with GST 18 % chosen:
 *     applied rate 0, taxable 590.00, grand 590.00 (Q-PUR-05 A).
 */

export type ExpenseItcEligibility = 'eligible' | 'ineligible' | 'reversal';

export interface ExpenseLineCalcInput {
  /** The category's ledger (D7); the web passes the category's ledger from GET /expenses/defaults. */
  ledgerId: string;
  /** 2 dp, > 0, inclusive or exclusive per ctx.pricesIncludeTax. */
  amount: string;
  /** Percent from tax_rates.rate; null = "No GST" (D4). */
  taxRate: string | null;
  /** Percent from tax_rates.cess_rate; null when there is no tax rate. */
  cessRate: string | null;
  /** Must be false when taxRate is null. */
  reverseCharge: boolean;
  itcEligibility: ExpenseItcEligibility;
}

export interface ExpenseTaxContext {
  vendorStateCode: string;
  placeOfSupply: string;
  pricesIncludeTax: boolean;
  roundOff: boolean;
  /** A vendor GSTIN is present. */
  vendorRegistered: boolean;
  /** The company GSTIN is present. */
  recipientRegistered: boolean;
}

/** A purchase line result without the stock unit cost (an expense never moves stock). */
export type ExpenseTaxLineResult = Omit<PurchaseTaxLineResult, 'stockUnitCost'>;

export type ExpenseTaxResult = Omit<PurchaseTaxResult, 'lines'> & {
  lines: ExpenseTaxLineResult[];
  /** D7: 2 dp strings, in order of first appearance of the line ledger. */
  ledgerTotals: Array<{ ledgerId: string; amount: string }>;
};

/** The compute's own refusal; the server maps `reason` onto the error catalog. */
export class ExpenseTaxError extends Error {
  constructor(
    readonly reason: 'EXPENSE_RCM_NEEDS_TAX_RATE',
    readonly params: Record<string, string | number>,
  ) {
    super(reason);
    this.name = 'ExpenseTaxError';
  }
}

export function computeExpenseTax(ctx: ExpenseTaxContext, lines: ExpenseLineCalcInput[]): ExpenseTaxResult {
  const mapped = lines.map((line, i): PurchaseLineInput => {
    if (line.taxRate === null && line.reverseCharge) {
      throw new ExpenseTaxError('EXPENSE_RCM_NEEDS_TAX_RATE', { lineNo: i + 1 });
    }
    return {
      kind: 'quantity',
      quantity: '1',
      rate: line.amount,
      discount: null,
      taxRate: line.taxRate ?? '0',
      cessRate: line.taxRate === null ? '0' : (line.cessRate ?? '0'),
      reverseCharge: line.reverseCharge,
      itcEligibility: line.itcEligibility,
      itemType: 'service',
    };
  });

  const result = computePurchaseTax(
    {
      supplierStateCode: ctx.vendorStateCode,
      placeOfSupply: ctx.placeOfSupply,
      pricesIncludeTax: ctx.pricesIncludeTax,
      roundOff: ctx.roundOff,
      supplierRegistered: ctx.vendorRegistered,
      recipientRegistered: ctx.recipientRegistered,
    },
    mapped,
  );

  const totals = new Map<string, Decimal>();
  result.lines.forEach((line, i) => {
    const ledgerId = lines[i]!.ledgerId;
    const add = new Decimal(line.taxableAmount).plus(line.costTaxAmount);
    totals.set(ledgerId, (totals.get(ledgerId) ?? new Decimal(0)).plus(add));
  });

  return {
    ...result,
    lines: result.lines.map(({ stockUnitCost: _stockUnitCost, ...rest }) => rest),
    ledgerTotals: [...totals.entries()].map(([ledgerId, amount]) => ({ ledgerId, amount: amount.toFixed(2) })),
  };
}

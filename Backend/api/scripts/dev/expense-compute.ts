/**
 * T-1501 AC 2: prints the worked examples E1 to E6 through `computeExpenseTax`, checks them against the
 * ticket's table, and checks that the E1, E3 and E4 vouchers balance when built from `ledgerTotals` and the
 * totals as T-1503 D6 describes. Not shipped in a route. Run:
 *   pnpm --filter @books/backend exec tsx scripts/dev/expense-compute.ts
 */
import { computeExpenseTax, type ExpenseLineCalcInput, type ExpenseTaxContext, type ExpenseTaxResult } from '@books/shared';
import { Decimal } from 'decimal.js';

let failures = 0;
function check(label: string, actual: string | null, expected: string): void {
  const ok = actual !== null && new Decimal(actual).eq(expected);
  if (!ok) failures += 1;
  console.warn(`  ${ok ? 'PASS' : 'FAIL'}  ${label}: ${actual} ${ok ? '' : `(expected ${expected})`}`);
}
function checkTotals(r: ExpenseTaxResult, expected: Record<string, string>): void {
  for (const [k, v] of Object.entries(expected)) check(k, (r.totals as unknown as Record<string, string>)[k]!, v);
}

const L = {
  printing: 'ledger-printing-stationery',
  welfare: 'ledger-staff-welfare',
  travel: 'ledger-travel-conveyance',
  legal: 'ledger-professional-legal-fees',
  software: 'ledger-software-it',
  repairs: 'ledger-repairs-maintenance',
};
const line = (ledgerId: string, amount: string, taxRate: string | null, extra: Partial<ExpenseLineCalcInput> = {}): ExpenseLineCalcInput => ({
  ledgerId, amount, taxRate, cessRate: taxRate === null ? null : '0', reverseCharge: false, itcEligibility: 'eligible', ...extra,
});
const base: ExpenseTaxContext = {
  vendorStateCode: '27', placeOfSupply: '27', pricesIncludeTax: false, roundOff: false, vendorRegistered: true, recipientRegistered: true,
};

function show(name: string, r: ExpenseTaxResult): void {
  console.warn(`${name}  regime=${r.regime}`);
  r.lines.forEach((l, i) => console.warn(`    line ${i + 1}: taxable ${l.taxableAmount} cgst ${l.cgstAmount} sgst ${l.sgstAmount} igst ${l.igstAmount} applied ${l.appliedTaxRate} itc ${l.itcAmount} costTax ${l.costTaxAmount} payable ${l.payableTax}`));
  console.warn(`    totals ${JSON.stringify(r.totals)}`);
  console.warn(`    ledgerTotals ${JSON.stringify(r.ledgerTotals)}`);
}

/**
 * The voucher of T-1503 D6: Dr one line per ledgerTotals entry, Dr input tax per component (ITC), Dr/Cr round-off,
 * Cr RCM payable per component, Cr the paid-from or party ledger = grand total.
 */
function voucher(r: ExpenseTaxResult): { dr: Decimal; cr: Decimal } {
  const t = r.totals;
  const round = new Decimal(t.roundOff);
  let dr = new Decimal(0);
  for (const lt of r.ledgerTotals) dr = dr.plus(lt.amount);
  dr = dr.plus(t.itcTotal).plus(round.gt(0) ? round : 0);
  const cr = new Decimal(t.rcmTaxTotal).plus(t.grandTotal).plus(round.lt(0) ? round.abs() : 0);
  return { dr, cr };
}
function checkVoucher(name: string, r: ExpenseTaxResult, expected: string): void {
  const v = voucher(r);
  check(`${name} voucher Dr`, v.dr.toFixed(2), expected);
  check(`${name} voucher Cr`, v.cr.toFixed(2), expected);
}

// E1
console.warn('E1');
const e1 = computeExpenseTax(base, [line(L.printing, '1000.00', '18'), line(L.welfare, '500.00', '5', { itcEligibility: 'ineligible' })]);
show('E1', e1);
check('a taxable', e1.lines[0]!.taxableAmount, '1000.00');
check('a cgst', e1.lines[0]!.cgstAmount, '90.00');
check('a sgst', e1.lines[0]!.sgstAmount, '90.00');
check('a itc', e1.lines[0]!.itcAmount, '180.00');
check('b taxable', e1.lines[1]!.taxableAmount, '500.00');
check('b cgst', e1.lines[1]!.cgstAmount, '12.50');
check('b sgst', e1.lines[1]!.sgstAmount, '12.50');
check('b costTax', e1.lines[1]!.costTaxAmount, '25.00');
checkTotals(e1, { taxableTotal: '1500.00', cgstTotal: '102.50', sgstTotal: '102.50', itcTotal: '180.00', costTaxTotal: '25.00', grandTotal: '1705.00' });
check('ledgerTotals[0] Printing', e1.ledgerTotals[0]!.amount, '1000.00');
check('ledgerTotals[1] Staff Welfare', e1.ledgerTotals[1]!.amount, '525.00');
checkVoucher('E1 (paid, Cash)', e1, '1705.00');
// E1 voucher as written in the ticket: Dr Printing 1000, Dr Staff Welfare 525, Dr Input CGST 90, Dr Input SGST 90, Cr Cash 1705.
check('E1 Dr Input CGST', e1.totals.itcCgst, '90.00');
check('E1 Dr Input SGST', e1.totals.itcSgst, '90.00');

// E2
console.warn('E2');
const e2 = computeExpenseTax({ ...base, vendorRegistered: false, pricesIncludeTax: true }, [line(L.travel, '349.50', null)]);
show('E2', e2);
checkTotals(e2, { taxableTotal: '349.50', cgstTotal: '0.00', sgstTotal: '0.00', igstTotal: '0.00', grandTotal: '349.50' });

// E3
console.warn('E3');
const e3 = computeExpenseTax(base, [line(L.legal, '10000.00', '18', { reverseCharge: true })]);
show('E3', e3);
checkTotals(e3, { cgstTotal: '900.00', sgstTotal: '900.00', rcmTaxTotal: '1800.00', itcTotal: '1800.00', grandTotal: '10000.00' });
check('payableTax', e3.lines[0]!.payableTax, '0');
checkVoucher('E3 (payable)', e3, '11800.00');

// E4
console.warn('E4');
const e4 = computeExpenseTax({ ...base, vendorStateCode: '29', pricesIncludeTax: true }, [line(L.software, '1180.00', '18')]);
show('E4', e4);
checkTotals(e4, { taxableTotal: '1000.00', igstTotal: '180.00', cgstTotal: '0.00', sgstTotal: '0.00', grandTotal: '1180.00' });
checkVoucher('E4 (paid, bank)', e4, '1180.00');

// E5
console.warn('E5');
const e5 = computeExpenseTax({ ...base, recipientRegistered: false }, [line(L.printing, '1000.00', '18')]);
show('E5', e5);
checkTotals(e5, { itcTotal: '0.00', costTaxTotal: '180.00', grandTotal: '1180.00' });
check('ledgerTotals Printing', e5.ledgerTotals[0]!.amount, '1180.00');

// E6
console.warn('E6');
const e6 = computeExpenseTax({ ...base, vendorRegistered: false, pricesIncludeTax: true }, [line(L.repairs, '590.00', '18')]);
show('E6', e6);
check('applied rate', e6.lines[0]!.appliedTaxRate, '0');
checkTotals(e6, { taxableTotal: '590.00', grandTotal: '590.00' });

// RCM without a tax rate is refused (D4).
console.warn('RCM without a tax rate');
try {
  computeExpenseTax(base, [line(L.legal, '100.00', null, { reverseCharge: true })]);
  failures += 1;
  console.warn('  FAIL  expected EXPENSE_RCM_NEEDS_TAX_RATE');
} catch (err) {
  const ok = err instanceof Error && err.message === 'EXPENSE_RCM_NEEDS_TAX_RATE';
  if (!ok) failures += 1;
  console.warn(`  ${ok ? 'PASS' : 'FAIL'}  refused with ${(err as Error).message}`);
}

console.warn(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);

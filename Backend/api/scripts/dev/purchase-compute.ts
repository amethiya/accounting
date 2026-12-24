/**
 * T-1401 AC 2: prints the worked examples P1 to P5 through `computePurchaseTax`, checks them against the
 * ticket's table, and checks that the P1 and P2 vouchers balance when built from the totals. Not shipped
 * in a route. Run:
 *   pnpm --filter @books/backend exec tsx scripts/dev/purchase-compute.ts
 */
import { computePurchaseTax, type PurchaseLineInput, type PurchaseTaxContext, type PurchaseTaxResult } from '@books/shared';
import { Decimal } from 'decimal.js';

let failures = 0;
function check(label: string, actual: string | null, expected: string): void {
  const ok = actual !== null && new Decimal(actual).eq(expected);
  if (!ok) failures += 1;
  console.warn(`  ${ok ? 'PASS' : 'FAIL'}  ${label}: ${actual} ${ok ? '' : `(expected ${expected})`}`);
}

const q = (quantity: string, rate: string, taxRate: string, itemType: 'goods' | 'service', extra: Partial<PurchaseLineInput> = {}): PurchaseLineInput => ({
  kind: 'quantity', quantity, rate, taxRate, cessRate: '0', itemType, reverseCharge: false, itcEligibility: 'eligible', ...extra,
});
const base: PurchaseTaxContext = { supplierStateCode: '27', placeOfSupply: '27', pricesIncludeTax: false, roundOff: true, supplierRegistered: true, recipientRegistered: true };

const p1Lines = [
  q('10', '450.00', '18', 'goods'),
  q('1', '2000.00', '18', 'service', { itcEligibility: 'ineligible' }),
  q('1', '1000.00', '18', 'service', { reverseCharge: true }),
];

function show(name: string, r: PurchaseTaxResult): void {
  console.warn(`${name}  regime=${r.regime}`);
  r.lines.forEach((l, i) => console.warn(`    line ${i + 1}: taxable ${l.taxableAmount} cgst ${l.cgstAmount} sgst ${l.sgstAmount} igst ${l.igstAmount} applied ${l.appliedTaxRate} itc ${l.itcAmount} costTax ${l.costTaxAmount} payable ${l.payableTax} unitCost ${l.stockUnitCost}`));
  console.warn(`    totals ${JSON.stringify(r.totals)}`);
}

/** The voucher of T-1402 as the ticket describes it: Dr purchase (taxable + cost tax), Dr input, Dr/Cr round-off, Cr RCM payable, Cr supplier. */
function voucher(r: PurchaseTaxResult): { dr: Decimal; cr: Decimal } {
  const t = r.totals;
  const round = new Decimal(t.roundOff);
  const dr = new Decimal(t.taxableTotal).plus(t.costTaxTotal).plus(t.itcTotal).plus(round.gt(0) ? round : 0);
  const cr = new Decimal(t.rcmTaxTotal).plus(t.grandTotal).plus(round.lt(0) ? round.abs() : 0);
  return { dr, cr };
}

// P1
console.warn('P1');
const p1 = computePurchaseTax(base, p1Lines);
show('P1', p1);
check('a taxable', p1.lines[0]!.taxableAmount, '4500.00');
check('a cgst', p1.lines[0]!.cgstAmount, '405.00');
check('a unit cost', p1.lines[0]!.stockUnitCost, '450.0000');
check('b costTax', p1.lines[1]!.costTaxAmount, '360.00');
check('c payableTax', p1.lines[2]!.payableTax, '0');
for (const [k, v] of Object.entries({ taxableTotal: '7500.00', cgstTotal: '675.00', sgstTotal: '675.00', rcmTaxTotal: '180.00', itcTotal: '990.00', itcCgst: '495.00', itcSgst: '495.00', costTaxTotal: '360.00', roundOff: '0.00', grandTotal: '8670.00' })) {
  check(k, (p1.totals as unknown as Record<string, string>)[k]!, v);
}
{
  const v = voucher(p1);
  check('P1 voucher Dr = 8850.00', v.dr.toFixed(2), '8850.00');
  check('P1 voucher Cr = 8850.00', v.cr.toFixed(2), '8850.00');
  check('P1 Dr Purchase = 7860.00', new Decimal(p1.totals.taxableTotal).plus(p1.totals.costTaxTotal).toFixed(2), '7860.00');
  console.warn(`  breakup: ${JSON.stringify(p1.breakup)}`);
}

// P2
console.warn('P2');
const p2 = computePurchaseTax({ ...base, supplierStateCode: '29' }, [q('3', '333.33', '12', 'goods')]);
show('P2', p2);
check('gross', p2.totals.grossTotal, '999.99');
check('igst', p2.totals.igstTotal, '120.00');
check('roundOff', p2.totals.roundOff, '0.01');
check('grand', p2.totals.grandTotal, '1120.00');
check('unit cost', p2.lines[0]!.stockUnitCost, '333.3300');
{
  const v = voucher(p2);
  check('P2 voucher balances (Dr = Cr)', v.dr.minus(v.cr).toFixed(2), '0.00');
  check('P2 Dr Purchase = 999.99', new Decimal(p2.totals.taxableTotal).plus(p2.totals.costTaxTotal).toFixed(2), '999.99');
}

// P3
console.warn('P3');
const p3 = computePurchaseTax({ ...base, supplierRegistered: false }, [q('2', '500.00', '18', 'goods'), q('1', '300.00', '5', 'service', { reverseCharge: true })]);
show('P3', p3);
check('a applied rate', p3.lines[0]!.appliedTaxRate, '0');
check('a tax', p3.lines[0]!.lineTax, '0');
check('a unit cost', p3.lines[0]!.stockUnitCost, '500.0000');
check('b cgst', p3.lines[1]!.cgstAmount, '7.50');
check('b sgst', p3.lines[1]!.sgstAmount, '7.50');
check('rcmTax', p3.totals.rcmTaxTotal, '15.00');
check('itc', p3.totals.itcTotal, '15.00');
check('taxable', p3.totals.taxableTotal, '1300.00');
check('grand', p3.totals.grandTotal, '1300.00');

// P4
console.warn('P4');
const p4 = computePurchaseTax({ ...base, pricesIncludeTax: true }, [q('1', '118.00', '18', 'goods', { itcEligibility: 'ineligible' })]);
show('P4', p4);
check('taxable', p4.lines[0]!.taxableAmount, '100.00');
check('cgst', p4.lines[0]!.cgstAmount, '9.00');
check('sgst', p4.lines[0]!.sgstAmount, '9.00');
check('lineTotal', p4.lines[0]!.lineTotal, '118.00');
check('costTax', p4.lines[0]!.costTaxAmount, '18.00');
check('unit cost', p4.lines[0]!.stockUnitCost, '118.0000');
check('grand', p4.totals.grandTotal, '118.00');

// P5
console.warn('P5');
const p5 = computePurchaseTax({ ...base, recipientRegistered: false }, [p1Lines[0]!]);
show('P5', p5);
check('itc', p5.totals.itcTotal, '0');
check('costTax', p5.totals.costTaxTotal, '810.00');
check('unit cost', p5.lines[0]!.stockUnitCost, '531.0000');
check('grand', p5.totals.grandTotal, '5310.00');

// Properties from the ticket's "test-engineer later" list, spot-checked on P1
check('sum supplierLineTotal = grand - roundOff', p1.lines.reduce((s, l) => s.plus(l.supplierLineTotal), new Decimal(0)).toFixed(2), new Decimal(p1.totals.grandTotal).minus(p1.totals.roundOff).toFixed(2));
check('itc + costTax = tax', new Decimal(p1.totals.itcTotal).plus(p1.totals.costTaxTotal).toFixed(2), new Decimal(p1.totals.cgstTotal).plus(p1.totals.sgstTotal).plus(p1.totals.igstTotal).plus(p1.totals.cessTotal).toFixed(2));

console.warn(failures === 0 ? '\nAll worked examples reproduced.' : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);

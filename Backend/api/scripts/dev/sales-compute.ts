/**
 * T-1301 AC 2: prints the worked examples E1 to E5 through `computeSalesTax` and
 * checks them against the ticket's table. Not shipped in a route. Run:
 *   pnpm --filter @books/backend exec tsx scripts/dev/sales-compute.ts
 */
import { computeSalesTax, type TaxContext, type TaxLineInput } from '@books/shared';

interface Case {
  name: string;
  ctx: TaxContext;
  lines: TaxLineInput[];
  expect: Record<string, string>;
}

const e1Lines: TaxLineInput[] = [
  { kind: 'quantity', quantity: '3', rate: '1250.0000', discount: { kind: 'percent', value: '10' }, taxRate: '18', cessRate: '0' },
  { kind: 'quantity', quantity: '1', rate: '999.99', taxRate: '12', cessRate: '0' },
];

const cases: Case[] = [
  {
    name: 'E1 intra, exclusive, round-off',
    ctx: { supplierStateCode: '27', placeOfSupply: '27', pricesIncludeTax: false, roundOff: true },
    lines: e1Lines,
    expect: {
      'l0.grossAmount': '3750.00', 'l0.discountAmount': '375.00', 'l0.taxableAmount': '3375.00', 'l0.cgstAmount': '303.75', 'l0.sgstAmount': '303.75',
      'l1.taxableAmount': '999.99', 'l1.cgstAmount': '60.00', 'l1.sgstAmount': '60.00',
      'taxableTotal': '4374.99', 'cgstTotal': '363.75', 'sgstTotal': '363.75', 'roundOff': '-0.49', 'grandTotal': '5102.00',
    },
  },
  {
    name: 'E2 inter, exclusive, round-off',
    ctx: { supplierStateCode: '27', placeOfSupply: '29', pricesIncludeTax: false, roundOff: true },
    lines: e1Lines,
    expect: { 'l0.igstAmount': '607.50', 'l1.igstAmount': '120.00', igstTotal: '727.50', roundOff: '-0.49', grandTotal: '5102.00' },
  },
  {
    name: 'E3 intra, inclusive',
    ctx: { supplierStateCode: '27', placeOfSupply: '27', pricesIncludeTax: true, roundOff: true },
    lines: [{ kind: 'quantity', quantity: '1', rate: '100.00', taxRate: '18', cessRate: '0' }],
    expect: { 'l0.taxableAmount': '84.75', 'l0.cgstAmount': '7.63', 'l0.sgstAmount': '7.63', 'l0.lineTotal': '100.01', roundOff: '-0.01', grandTotal: '100.00' },
  },
  {
    name: 'E4 UT (04), intra',
    ctx: { supplierStateCode: '04', placeOfSupply: '04', pricesIncludeTax: false, roundOff: true },
    lines: [{ kind: 'quantity', quantity: '2', rate: '50.00', taxRate: '5', cessRate: '0' }],
    expect: { regime: 'intra', stateHalfLabel: 'UTGST', 'l0.cgstAmount': '2.50', 'l0.sgstAmount': '2.50', grandTotal: '105.00' },
  },
  {
    name: 'E5 export POS 96',
    ctx: { supplierStateCode: '27', placeOfSupply: '96', pricesIncludeTax: false, roundOff: true },
    lines: [{ kind: 'quantity', quantity: '1', rate: '1000.00', taxRate: '18', cessRate: '0' }],
    expect: { regime: 'inter', 'l0.igstAmount': '180.00', grandTotal: '1180.00' },
  },
];

let failures = 0;
for (const c of cases) {
  const result = computeSalesTax(c.ctx, c.lines);
  console.warn(`\n${c.name}`);
  console.warn(JSON.stringify({ regime: result.regime, stateHalfLabel: result.stateHalfLabel, totals: result.totals, breakup: result.breakup }, null, 2));
  result.lines.forEach((l, i) => console.warn(`  line ${i + 1}: ${JSON.stringify(l)}`));
  for (const [path, want] of Object.entries(c.expect)) {
    let got: unknown;
    const m = /^l(\d+)\.(\w+)$/.exec(path);
    if (m) got = (result.lines[Number(m[1])] as unknown as Record<string, string>)[m[2]!];
    else if (path === 'regime' || path === 'stateHalfLabel') got = (result as unknown as Record<string, string>)[path];
    else got = (result.totals as unknown as Record<string, string>)[path];
    const ok = got === want;
    if (!ok) failures += 1;
    console.warn(`  ${ok ? 'OK  ' : 'FAIL'} ${path} = ${String(got)}${ok ? '' : ` (expected ${want})`}`);
  }
}
console.warn(failures === 0 ? '\nAll worked examples reproduced.' : `\n${failures} mismatch(es).`);
process.exitCode = failures === 0 ? 0 : 1;

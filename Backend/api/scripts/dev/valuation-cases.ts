/**
 * T-1202 verification (tests are paused): runs the pure valuation core over the worked
 * cases of the ticket (AC 1-6) and prints the results. No database.
 *
 *   tsx scripts/dev/valuation-cases.ts
 */
import { type ReplayResult, type StreamRow, replayFifo, replayStream, replayWeightedAverage } from '../../src/modules/inventory/inventory.valuation.js';

let failures = 0;
function check(label: string, ok: boolean, detail?: unknown): void {
  if (!ok) failures += 1;
  console.warn(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail === undefined ? '' : `  ${JSON.stringify(detail)}`}`);
}

let n = 0;
function mv(date: string, direction: 'in' | 'out', quantity: string, unitCost: string | null, extra: Partial<StreamRow> = {}): StreamRow {
  n += 1;
  return { id: `m${n}`, date, seq: String(n), direction, valued: true, quantity, unitCost, ...extra };
}
const opening = (qty: string, rate: string): StreamRow => ({ id: 'opening', date: '2026-04-01', seq: '-1', direction: 'in', valued: true, quantity: qty, unitCost: rate, isOpening: true });
const last = (r: ReplayResult) => r.rows[r.rows.length - 1]!;
const show = (title: string, r: ReplayResult): void => {
  console.warn(`--- ${title}`);
  for (const row of r.rows) {
    console.warn(`    ${row.date} ${row.id.padEnd(7)} ${row.direction.padEnd(3)} unit=${row.unitCost} in=${row.inValue} out=${row.outValue} bal=${row.balanceQty}/${row.balanceValue} missing=${row.costMissing}`);
  }
  console.warn(`    state: ${JSON.stringify(r.state)}`);
};

// AC 1: WA. Opening 10 @ 100; in 10 @ 130; out 5.
const wa = [opening('10', '100'), mv('2026-04-02', 'in', '10', '130'), mv('2026-04-03', 'out', '5', null)];
const waR = replayWeightedAverage(wa);
show('AC1 WA', waR);
check('AC1 avg after in = 115.0000', waR.rows[1]!.companyUnitCost === '115.0000', waR.rows[1]!.companyUnitCost);
check('AC1 out value 575.00', waR.rows[2]!.outValue === '575.00', waR.rows[2]!.outValue);
check('AC1 balance 15 / 1725.00', last(waR).balanceQty === '15.0000' && last(waR).balanceValue === '1725.00', last(waR));

// AC 1 back-dated: in 5 @ 70 dated before the out (it sorts before in (date, seq) order: date 04-02/seq earlier).
const waBefore = [opening('10', '100'), mv('2026-04-02', 'in', '10', '130'), mv('2026-04-02', 'in', '5', '70', { seq: '2.5' }), mv('2026-04-03', 'out', '5', null)];
const waBeforeR = replayWeightedAverage(waBefore);
show('AC1 WA with the back-dated in BEFORE the out', waBeforeR);
check('AC1 back-dated before out: avg 106.0000, out 530.00', waBeforeR.rows[3]!.companyUnitCost === '106.0000' && waBeforeR.rows[3]!.outValue === '530.00', waBeforeR.rows[3]);
// ...and the other order: the back-dated row sorts AFTER the out.
const waAfter = [opening('10', '100'), mv('2026-04-02', 'in', '10', '130'), mv('2026-04-03', 'out', '5', null), mv('2026-04-04', 'in', '5', '70')];
const waAfterR = replayWeightedAverage(waAfter);
show('AC1 WA with the in AFTER the out', waAfterR);
check('AC1 in after out: out stays 575.00, final avg = (1725+350)/20 = 103.7500', waAfterR.rows[2]!.outValue === '575.00' && last(waAfterR).companyUnitCost === '103.7500', last(waAfterR));

// AC 2: FIFO, same movements.
const fifo = replayFifo([opening('10', '100'), mv('2026-04-02', 'in', '10', '130'), mv('2026-04-03', 'out', '5', null)]);
show('AC2 FIFO', fifo);
check('AC2 out value 500.00', fifo.rows[2]!.outValue === '500.00', fifo.rows[2]!.outValue);
check('AC2 layers 5@100, 10@130 = 1800.00', JSON.stringify(fifo.state.layers) === JSON.stringify([{ quantity: '5.0000', unitCost: '100.0000' }, { quantity: '10.0000', unitCost: '130.0000' }]) && fifo.state.value === '1800.00', fifo.state);

// AC 3: negative.
const neg = [mv('2026-04-02', 'out', '3', null), mv('2026-04-03', 'in', '5', '40')];
const negWa = replayWeightedAverage(neg);
show('AC3 WA', negWa);
check('AC3 WA out value 0.00 costMissing', negWa.rows[0]!.outValue === '0.00' && negWa.rows[0]!.costMissing === true, negWa.rows[0]);
check('AC3 WA avg 40.0000, closing 2 @ 40 = 80.00', last(negWa).companyUnitCost === '40.0000' && last(negWa).balanceQty === '2.0000' && last(negWa).balanceValue === '80.00', last(negWa));
const negFifo = replayFifo(neg);
show('AC3 FIFO', negFifo);
check('AC3 FIFO out 0.00 costMissing; closing layer 2 @ 40 = 80.00',
  negFifo.rows[0]!.outValue === '0.00' && negFifo.rows[0]!.costMissing && JSON.stringify(negFifo.state.layers) === JSON.stringify([{ quantity: '2.0000', unitCost: '40.0000' }]) && negFifo.state.value === '80.00', negFifo.state);

// AC 4: adjustment-in with NULL cost.
const adj = [opening('10', '100'), mv('2026-04-02', 'in', '10', '130'), mv('2026-04-03', 'in', '4', null)];
const adjWa = replayWeightedAverage(adj);
show('AC4 WA', adjWa);
check('AC4 WA avg unchanged (115.0000); qty 24; value 2760.00', adjWa.rows[2]!.companyUnitCost === '115.0000' && last(adjWa).balanceQty === '24.0000' && last(adjWa).balanceValue === '2760.00' && adjWa.rows[2]!.inValue === '460.00', last(adjWa));
const adjFifo = replayFifo(adj);
check('AC4 FIFO new layer at the current unit cost 115.0000', adjFifo.state.layers.at(-1)?.unitCost === '115.0000' && adjFifo.state.value === '2760.00', adjFifo.state);

// AC 5: transfers never change company unit cost or value.
const tr = [opening('10', '100'), mv('2026-04-02', 'out', '4', null, { valued: false }), mv('2026-04-02', 'in', '4', null, { valued: false })];
for (const [name, r] of [['WA', replayWeightedAverage(tr)], ['FIFO', replayFifo(tr)]] as const) {
  check(`AC5 ${name} transfers leave qty 10, unit 100.0000, value 1000.00`, r.rows.slice(1).every((x) => x.balanceQty === '10.0000' && x.balanceValue === '1000.00' && x.companyUnitCost === '100.0000' && x.inValue === '0.00' && x.outValue === '0.00'), r.rows.slice(1));
}

// AC 6: FY switch WA -> FIFO at FY start (2027-04-01). FY 26-27 WA, FY 27-28 FIFO.
const fy = [opening('10', '100'), mv('2026-05-01', 'in', '10', '130'), mv('2026-06-01', 'out', '5', null), mv('2027-04-10', 'out', '5', null), mv('2027-05-01', 'in', '10', '150'), mv('2027-05-02', 'out', '12', null)];
const methodAt = (d: string) => (d >= '2027-04-01' ? 'fifo' as const : 'weighted_average' as const);
const fyR = replayStream(fy, { methodAt });
const wholeWa = replayWeightedAverage(fy.slice(0, 3));
show('AC6 WA -> FIFO at 2027-04-01', fyR);
check('AC6 conversion layer = prior closing qty and avg (15 @ 115.0000)', fyR.conversions.length === 1 && fyR.conversions[0]!.quantity === '15.0000' && fyR.conversions[0]!.unitCost === '115.0000', fyR.conversions);
check('AC6 prior-FY values unchanged after the switch', JSON.stringify(fyR.rows.slice(0, 3)) === JSON.stringify(wholeWa.rows), 'rows 1-3 identical to a pure-WA replay');
check('AC6 first FIFO out (5) consumes the converted layer @ 115: 575.00', fyR.rows[3]!.outValue === '575.00', fyR.rows[3]!.outValue);
check('AC6 then out 12: 10 @ 115 + 2 @ 150 = 1450.00', fyR.rows[5]!.outValue === '1450.00', fyR.rows[5]!.outValue);
// reverse direction: FIFO -> WA
const back = replayStream([opening('10', '100'), mv('2026-05-01', 'in', '10', '130'), mv('2027-04-02', 'in', '10', '160')], { methodAt: (d) => (d >= '2027-04-01' ? 'weighted_average' : 'fifo') });
check('FIFO -> WA converts avg = value/qty (115.0000) then averages the next in: (2300+1600)/30 = 130.0000', back.conversions[0]?.unitCost === '115.0000' && last(back).companyUnitCost === '130.0000', { c: back.conversions, last: last(back) });

console.warn(failures === 0 ? 'ALL PASS' : `${failures} FAILED`);
process.exitCode = failures === 0 ? 0 : 1;

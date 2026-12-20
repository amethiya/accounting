import type { ValuationMethod } from '@books/shared';
import { Decimal } from 'decimal.js';

/**
 * T-1202 D1: the pure valuation core. No I/O, `decimal.js` only. It replays an
 * ordered movement stream (`(movement_date, seq)`, the virtual opening first) and
 * derives the cost of every outflow on read, so a back-dated entry can never leave
 * a stale stored cost behind (D2).
 *
 * Precision: intermediates are 20 significant digits (a private Decimal clone, the
 * global config is untouched). Rounding happens only at output: unit costs to 4 dp,
 * values to 2 dp, quantities to 4 dp, ROUND_HALF_UP; the balance value is carried
 * unrounded and rounded once per output row (no drift).
 */
const D = Decimal.clone({ precision: 20, rounding: Decimal.ROUND_HALF_UP });
type Dec = InstanceType<typeof D>;

const ZERO = new D(0);

export interface StreamRow {
  /** Movement id, or `opening` for the item master's virtual opening (T-1201 D7). */
  id: string;
  date: string;
  /** Position within the date; compared by the caller's ordering, carried through. */
  seq: string;
  direction: 'in' | 'out';
  /** `false` for transfers: skipped (D3), the row only carries the unchanged state. */
  valued: boolean;
  /** Decimal string, positive. */
  quantity: string;
  /** Decimal string; `null` = value at the current unit cost (Q-INV-14 A). */
  unitCost: string | null;
  isOpening?: boolean;
}

export interface ReplayOptions {
  /** The effective method for a movement date (D6). */
  methodAt: (date: string) => ValuationMethod;
}

export interface ReplayRow {
  id: string;
  date: string;
  seq: string;
  direction: 'in' | 'out';
  valued: boolean;
  isOpening: boolean;
  /** Per-unit cost of this row: in = inValue / qty, out = outValue / qty, skipped = the current unit cost. 4 dp. */
  unitCost: string;
  /** 2 dp; `0.00` unless this is a valued inflow. */
  inValue: string;
  /** 2 dp; `0.00` unless this is a valued outflow. */
  outValue: string;
  /** Company-wide quantity after this row, 4 dp. May be negative (Q-INV-05 A). */
  balanceQty: string;
  /** Company-wide value after this row, 2 dp. */
  balanceValue: string;
  /** The cost of this row could not be known (an outflow with no cost ever seen). */
  costMissing: boolean;
  /** Company unit cost after this row, 4 dp (the figure a godown's stock is valued at, D3). */
  companyUnitCost: string;
}

export interface FifoLayerOut {
  quantity: string;
  unitCost: string;
}

export interface MethodConversion {
  atDate: string;
  from: ValuationMethod;
  to: ValuationMethod;
  quantity: string;
  unitCost: string;
}

export interface ReplayState {
  method: ValuationMethod;
  quantity: string;
  value: string;
  unitCost: string;
  /** Sticky: some row up to here had to be valued at an unknown cost. */
  costMissing: boolean;
  /** FIFO layers, oldest first (empty under weighted average). */
  layers: FifoLayerOut[];
}

export interface ReplayResult {
  rows: ReplayRow[];
  state: ReplayState;
  conversions: MethodConversion[];
}

export const round2 = (v: Dec): string => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
export const round4 = (v: Dec): string => v.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);

interface Layer {
  qty: Dec;
  cost: Dec;
}

/**
 * Incremental replay for ONE item. `apply` rows in `(date, seq)` order; the service
 * feeds it from a batched cursor so a large ledger never sits in memory (D2).
 */
export class ValuationReplay {
  private method: ValuationMethod | null = null;
  private qty: Dec = ZERO;
  /** Weighted-average state. */
  private value: Dec = ZERO;
  private avg: Dec | null = null;
  /** FIFO state. */
  private layers: Layer[] = [];
  private lastCost: Dec | null = null;
  private missing = false;
  readonly conversions: MethodConversion[] = [];

  constructor(private readonly opts: ReplayOptions) {}

  apply(row: StreamRow): ReplayRow {
    const method = this.opts.methodAt(row.date);
    if (this.method === null) {
      this.method = method;
    } else if (this.method !== method) {
      this.convert(row.date, method);
    }

    const q = new D(row.quantity);
    const given = row.unitCost === null ? null : new D(row.unitCost);
    let inValue = ZERO;
    let outValue = ZERO;
    let rowMissing = false;
    let rowUnit: Dec;

    if (!row.valued) {
      rowUnit = this.unitCost();
    } else if (row.direction === 'in') {
      const r = this.method === 'fifo' ? this.fifoIn(q, given) : this.waIn(q, given);
      inValue = r.value;
      rowMissing = r.missing;
      rowUnit = q.isZero() ? ZERO : inValue.div(q);
    } else {
      const r = this.method === 'fifo' ? this.fifoOut(q) : this.waOut(q);
      outValue = r.value;
      rowMissing = r.missing;
      rowUnit = q.isZero() ? ZERO : outValue.div(q);
    }
    if (rowMissing) this.missing = true;

    return {
      id: row.id,
      date: row.date,
      seq: row.seq,
      direction: row.direction,
      valued: row.valued,
      isOpening: row.isOpening === true,
      unitCost: round4(rowUnit),
      inValue: round2(inValue),
      outValue: round2(outValue),
      balanceQty: round4(this.qty),
      balanceValue: round2(this.balanceValue()),
      costMissing: rowMissing,
      companyUnitCost: round4(this.unitCost()),
    };
  }

  /** The state after the last applied row (an item with no rows: zero, weighted average). */
  state(): ReplayState {
    return {
      method: this.method ?? 'weighted_average',
      quantity: round4(this.qty),
      value: round2(this.balanceValue()),
      unitCost: round4(this.unitCost()),
      costMissing: this.missing,
      layers: this.method === 'fifo' ? this.layers.map((l) => ({ quantity: round4(l.qty), unitCost: round4(l.cost) })) : [],
    };
  }

  /** D3: `quantity` of stock valued at the company unit cost now (a godown's value). 2 dp. */
  valueAt(quantity: string): string {
    return round2(new D(quantity).times(this.unitCost()));
  }

  // ------------------------------------------------------------ shared

  private balanceValue(): Dec {
    if (this.method === 'fifo') return this.layers.reduce((s, l) => s.plus(l.qty.times(l.cost)), ZERO);
    return this.value;
  }

  /** The company unit cost now (D3, D5): the figure outflows and godown values use. */
  private unitCost(): Dec {
    if (this.method === 'fifo') {
      if (!this.qty.isZero()) return this.balanceValue().div(this.qty);
      return this.lastCost ?? ZERO;
    }
    return this.avg ?? ZERO;
  }

  /** D6: convert the closing state at a financial-year boundary where the method differs. */
  private convert(atDate: string, to: ValuationMethod): void {
    const from = this.method!;
    if (from === 'weighted_average') {
      // WA -> FIFO: a single layer { closingQty, closingAvg }.
      const cost = this.avg ?? ZERO;
      this.layers = this.qty.isZero() ? [] : [{ qty: this.qty, cost }];
      this.lastCost = this.avg;
    } else {
      // FIFO -> WA: avg = closingValue / closingQty.
      const value = this.balanceValue();
      this.value = value;
      this.avg = this.qty.isZero() ? this.lastCost : value.div(this.qty);
      this.layers = [];
    }
    this.method = to;
    this.conversions.push({ atDate, from, to, quantity: round4(this.qty), unitCost: round4(this.unitCost()) });
  }

  // ------------------------------------------------------------ weighted average (D4)

  private waIn(q: Dec, given: Dec | null): { value: Dec; missing: boolean } {
    let missing = false;
    let cost: Dec;
    if (given !== null) {
      cost = given;
    } else if (this.avg !== null) {
      cost = this.avg;
    } else {
      cost = ZERO;
      missing = true;
    }
    const newQty = this.qty.plus(q);
    if (this.qty.lte(0)) {
      // Stock was empty or negative: the average restarts at this inflow's cost.
      this.avg = cost;
      this.value = newQty.times(cost);
    } else if (given === null) {
      // Valued at the current average: the average does not move.
      this.value = this.value.plus(q.times(cost));
    } else {
      this.value = this.value.plus(q.times(cost));
      this.avg = this.value.div(newQty);
    }
    this.qty = newQty;
    if (this.qty.isZero()) this.value = ZERO;
    return { value: q.times(cost), missing };
  }

  private waOut(q: Dec): { value: Dec; missing: boolean } {
    const missing = this.avg === null;
    const cost = this.avg ?? ZERO;
    const out = q.times(cost);
    this.qty = this.qty.minus(q);
    this.value = this.qty.isZero() ? ZERO : this.value.minus(out);
    return { value: out, missing };
  }

  // ------------------------------------------------------------ FIFO (D5)

  private fifoIn(q: Dec, given: Dec | null): { value: Dec; missing: boolean } {
    let missing = false;
    // Resolve the cost of the unsettled remainder BEFORE touching the layers.
    let remainderCost: Dec;
    if (given !== null) {
      remainderCost = given;
    } else if (this.qty.gt(0) || this.lastCost !== null) {
      remainderCost = this.unitCost();
    } else {
      remainderCost = ZERO;
      missing = true;
    }

    let left = q;
    // Negative layers (a shortfall) are settled first, at their recorded cost.
    while (left.gt(0) && this.layers.length > 0 && this.layers[0]!.qty.lt(0)) {
      const layer = this.layers[0]!;
      const settle = D.min(left, layer.qty.abs());
      layer.qty = layer.qty.plus(settle);
      left = left.minus(settle);
      if (layer.qty.isZero()) this.layers.shift();
    }
    if (left.gt(0)) {
      this.layers.push({ qty: left, cost: remainderCost });
    }
    this.qty = this.qty.plus(q);
    // Reported like weighted average: the inflow's own value (q x its cost). Settling a
    // shortfall at the old cost only reconciles the balance, it is not a purchase value.
    return { value: q.times(remainderCost), missing };
  }

  private fifoOut(q: Dec): { value: Dec; missing: boolean } {
    let left = q;
    let value = ZERO;
    while (left.gt(0) && this.layers.length > 0 && this.layers[0]!.qty.gt(0)) {
      const layer = this.layers[0]!;
      const take = D.min(left, layer.qty);
      value = value.plus(take.times(layer.cost));
      this.lastCost = layer.cost;
      layer.qty = layer.qty.minus(take);
      left = left.minus(take);
      if (layer.qty.isZero()) this.layers.shift();
    }
    let missing = false;
    if (left.gt(0)) {
      // Shortfall (Q-INV-10 A): a negative layer at the last consumed cost.
      missing = this.lastCost === null;
      const cost = this.lastCost ?? ZERO;
      value = value.plus(left.times(cost));
      this.layers.push({ qty: left.negated(), cost });
    }
    this.qty = this.qty.minus(q);
    return { value, missing };
  }
}

/** Replays a whole stream with the method given by `opts` (D1). */
export function replayStream(stream: StreamRow[], opts: ReplayOptions): ReplayResult {
  const replay = new ValuationReplay(opts);
  const rows = stream.map((r) => replay.apply(r));
  return { rows, state: replay.state(), conversions: replay.conversions };
}

export function replayWeightedAverage(stream: StreamRow[]): ReplayResult {
  return replayStream(stream, { methodAt: () => 'weighted_average' });
}

export function replayFifo(stream: StreamRow[]): ReplayResult {
  return replayStream(stream, { methodAt: () => 'fifo' });
}

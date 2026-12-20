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
declare const D: typeof Decimal;
type Dec = InstanceType<typeof D>;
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
export declare const round2: (v: Dec) => string;
export declare const round4: (v: Dec) => string;
/**
 * Incremental replay for ONE item. `apply` rows in `(date, seq)` order; the service
 * feeds it from a batched cursor so a large ledger never sits in memory (D2).
 */
export declare class ValuationReplay {
    private readonly opts;
    private method;
    private qty;
    /** Weighted-average state. */
    private value;
    private avg;
    /** FIFO state. */
    private layers;
    private lastCost;
    private missing;
    readonly conversions: MethodConversion[];
    constructor(opts: ReplayOptions);
    apply(row: StreamRow): ReplayRow;
    /** The state after the last applied row (an item with no rows: zero, weighted average). */
    state(): ReplayState;
    /** D3: `quantity` of stock valued at the company unit cost now (a godown's value). 2 dp. */
    valueAt(quantity: string): string;
    private balanceValue;
    /** The company unit cost now (D3, D5): the figure outflows and godown values use. */
    private unitCost;
    /** D6: convert the closing state at a financial-year boundary where the method differs. */
    private convert;
    private waIn;
    private waOut;
    private fifoIn;
    private fifoOut;
}
/** Replays a whole stream with the method given by `opts` (D1). */
export declare function replayStream(stream: StreamRow[], opts: ReplayOptions): ReplayResult;
export declare function replayWeightedAverage(stream: StreamRow[]): ReplayResult;
export declare function replayFifo(stream: StreamRow[]): ReplayResult;
export {};

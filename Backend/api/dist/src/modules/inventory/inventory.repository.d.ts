import type { StockDirection, StockMovementKind } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * Inventory data access. Plain SQL through the caller's client (the session
 * variables already scope every read to the company; every query also filters
 * `company_id` explicitly, HANDOFF §9.8). No business logic here.
 *
 * Sections are owned per ticket; add yours under your own banner and do not edit
 * another ticket's functions.
 */
export interface GodownRow {
    id: string;
    name: string;
    isDefault: boolean;
    status: 'active' | 'inactive';
}
export declare function findGodownsByIds(client: PoolClient, companyId: string, ids: string[]): Promise<GodownRow[]>;
export declare function findDefaultGodown(client: PoolClient, companyId: string): Promise<GodownRow | null>;
/** Idempotent: does nothing when the company already has a default godown. Returns true when a row was created. */
export declare function insertDefaultGodownIfAbsent(client: PoolClient, companyId: string, name: string, createdBy: string | null): Promise<boolean>;
export interface NewMovement {
    itemId: string;
    godownId: string;
    movementDate: string;
    kind: StockMovementKind;
    direction: StockDirection;
    quantity: string;
    unitCost: string | null;
    sourceModule: string;
    sourceType: string;
    sourceId: string;
    sourceLineId: string | null;
    createdBy: string;
}
/** The only INSERT into `stock_movements` in the codebase (T-1201 D9). One round trip for all lines. */
export declare function insertStockMovements(client: PoolClient, companyId: string, rows: NewMovement[]): Promise<string[]>;
export interface LiveSourceMovement {
    id: string;
    itemId: string;
    godownId: string;
    movementDate: string;
}
/** Locks and returns the live (not voided) movements of a source document. */
export declare function lockLiveMovementsOfSource(client: PoolClient, companyId: string, sourceType: string, sourceId: string): Promise<LiveSourceMovement[]>;
/** Stamps the one-time void on the given movements (the guard allows nothing else). */
export declare function stampMovementsVoided(client: PoolClient, companyId: string, ids: string[], voidedBy: string, reason: string): Promise<number>;
export interface QuantityDbRow {
    itemId: string;
    quantity: string;
}
/**
 * Quantity on hand per goods item at `asOf` (T-1201 D10): the item master's virtual
 * opening movement (D7; only when it belongs to the scope, i.e. no godown filter or
 * the default godown, and `asOf` is on or after the books start) plus the signed sum
 * of live movements dated on or before `asOf`. Voided rows are excluded.
 */
export declare function sumQuantityOnHand(client: PoolClient, q: {
    companyId: string;
    itemIds: string[] | null;
    godownId: string | null;
    asOf: string;
    includeOpening: boolean;
}): Promise<QuantityDbRow[]>;
export interface StockPair {
    itemId: string;
    godownId: string;
}
export interface HypotheticalMovement extends StockPair {
    movementDate: string;
    direction: StockDirection;
    quantity: string;
}
export interface NegativeRun {
    itemId: string;
    godownId: string;
    /** The date on which the running quantity is lowest, on or after `fromDate`. */
    date: string;
    /** That lowest running quantity (negative). */
    quantity: string;
}
/**
 * For each item x godown pair, the lowest running quantity on or after `fromDate`,
 * returned only when it is below zero (Q-INV-05 A: a warning, never a block).
 * `hypothetical` rows are added to the live ledger for a dry run (they sort after
 * the live rows of their date). The virtual opening (D7) belongs to the default godown.
 */
export declare function findNegativeRuns(client: PoolClient, companyId: string, pairs: StockPair[], fromDate: string, hypothetical: HypotheticalMovement[]): Promise<NegativeRun[]>;
/** Items (of the given ids) that have at least one live movement. */
export declare function findItemIdsWithMovements(client: PoolClient, companyId: string, itemIds: string[]): Promise<string[]>;
export interface GoodsItemOpening {
    itemId: string;
    openingStock: string;
    openingStockRate: string;
}
/** Goods items (all, or the given ids) with the opening quantity and rate of the item master (T-1201 D7). */
export declare function listGoodsItemOpenings(client: PoolClient, companyId: string, itemIds: string[] | null): Promise<GoodsItemOpening[]>;
export interface StreamMovementRow {
    id: string;
    seq: string;
    itemId: string;
    godownId: string;
    date: string;
    kind: StockMovementKind;
    direction: StockDirection;
    quantity: string;
    unitCost: string | null;
    sourceModule: string;
    sourceType: string;
    sourceId: string;
}
export interface StreamCursor {
    itemId: string;
    date: string;
    seq: string;
}
/**
 * One keyset page of live movements dated on or before `asOf`, ordered by
 * `(item_id, movement_date, seq)` (T-1202 D2). `after` is the last row of the previous page.
 */
export declare function pageMovementStream(client: PoolClient, q: {
    companyId: string;
    itemIds: string[] | null;
    asOf: string;
    after: StreamCursor | null;
    limit: number;
}): Promise<StreamMovementRow[]>;
export interface ValuationMethodRow {
    financialYearId: string;
    startDate: string;
    method: 'weighted_average' | 'fifo';
    setBy: string;
    setAt: string;
}
/** The explicit per-year method rows, oldest financial year first. */
export declare function listValuationMethodRows(client: PoolClient, companyId: string): Promise<ValuationMethodRow[]>;
export declare function upsertValuationMethod(client: PoolClient, companyId: string, financialYearId: string, method: 'weighted_average' | 'fifo', userId: string): Promise<void>;
/** True when a live movement of one of `kinds` is dated in `[from, before)` (`before` null = open-ended). */
export declare function existsLiveMovementInRange(client: PoolClient, companyId: string, kinds: string[], from: string, before: string | null): Promise<boolean>;

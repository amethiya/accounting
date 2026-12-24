import type { LotPick, LotPickView, StockDirection, StockMovementKind, StockWarning } from '@books/shared';
import type { PoolClient } from 'pg';

import type { AppError } from '../../common/errors.js';

/**
 * Every inventory service function runs in the CALLER's transaction through
 * `ctx.client` (already carrying the company session variables) and never
 * begins, commits or rolls back. The services take no permission decisions
 * (the routes do), exactly like the voucher engine (T-0801 D9).
 */
export interface InventoryActor {
  userId: string;
  ip?: string;
  requestId?: string;
}

export interface InventoryCtx {
  client: PoolClient;
  companyId: string;
  actor: InventoryActor;
}

/** The document a stock movement belongs to (T-1201 D9). */
export interface StockSource {
  module: string;
  type: string;
  id: string;
}

export interface MovementLineInput {
  itemId: string;
  godownId: string;
  direction: StockDirection;
  kind: StockMovementKind;
  /** Decimal string, strictly positive. */
  quantity: string;
  /** Decimal string; `in` movements of a valued kind only (T-1201 D8). */
  unitCost?: string | null;
  sourceLineId?: string | null;
  /** The batches or serial numbers chosen on the line. What is left out is worked out on posting (`inventory.lots.rules.ts`). */
  lots?: readonly LotPick[];
  /** The arriving half of a move between stores: takes the lots of the line just before it. */
  sameLotsAsPrevious?: boolean;
}

export interface RecordMovementsInput {
  /** The single movement date of the document (Q-REV-07 A: stock date = document date). */
  date: string;
  lines: MovementLineInput[];
}

export interface RecordMovementsResult {
  movementIds: string[];
  warnings: StockWarning[];
  /** The batches that moved, by `sourceLineId`. The document keeps them on its line. */
  lots: Map<string, LotPickView[]>;
}

export interface PreviewMovementsResult {
  /** `STOCK_LOT_PROBLEM` among them says the same as `lotError`. */
  warnings: StockWarning[];
  /** A batch or serial number to put right before the document can be posted. A draft may keep it. */
  lotError: AppError | null;
}

export interface VoidMovementsResult {
  voidedCount: number;
  warnings: StockWarning[];
}

export interface QuantityOnHandQuery {
  itemIds?: string[];
  godownId?: string;
  asOf: string;
}

export interface QuantityRow {
  itemId: string;
  /** Decimal string, 4 dp. May be negative (Q-INV-05 A). */
  quantity: string;
}

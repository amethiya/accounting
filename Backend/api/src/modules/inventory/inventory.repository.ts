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

// ===================================================================== T-1201

export interface GodownRow {
  id: string;
  name: string;
  isDefault: boolean;
  status: 'active' | 'inactive';
}

interface GodownDbRow {
  id: string;
  name: string;
  is_default: boolean;
  status: 'active' | 'inactive';
}

const mapGodown = (r: GodownDbRow): GodownRow => ({ id: r.id, name: r.name, isDefault: r.is_default, status: r.status });

export async function findGodownsByIds(client: PoolClient, companyId: string, ids: string[]): Promise<GodownRow[]> {
  if (ids.length === 0) return [];
  const { rows } = await client.query<GodownDbRow>(
    `SELECT id, name, is_default, status FROM godowns WHERE company_id = $1 AND id = ANY($2::uuid[])`,
    [companyId, ids],
  );
  return rows.map(mapGodown);
}

export async function findDefaultGodown(client: PoolClient, companyId: string): Promise<GodownRow | null> {
  const { rows } = await client.query<GodownDbRow>(
    `SELECT id, name, is_default, status FROM godowns WHERE company_id = $1 AND is_default`,
    [companyId],
  );
  return rows[0] ? mapGodown(rows[0]) : null;
}

/** Idempotent: does nothing when the company already has a default godown. Returns true when a row was created. */
export async function insertDefaultGodownIfAbsent(
  client: PoolClient,
  companyId: string,
  name: string,
  createdBy: string | null,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO godowns (company_id, name, is_default, status, created_by)
     SELECT $1, $2, true, 'active', $3
      WHERE NOT EXISTS (SELECT 1 FROM godowns WHERE company_id = $1 AND is_default)
     ON CONFLICT DO NOTHING`,
    [companyId, name, createdBy],
  );
  return (rowCount ?? 0) > 0;
}

/** The one store that holds our goods while job workers have them; made the first time it is needed. */
export async function findJobWorkGodown(client: PoolClient, companyId: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(`SELECT id FROM godowns WHERE company_id = $1 AND job_work`, [companyId]);
  return rows[0]?.id ?? null;
}
export async function insertJobWorkGodown(client: PoolClient, companyId: string, name: string, userId: string): Promise<void> {
  // A store of the person's own may already have the name.
  await client.query(
    `INSERT INTO godowns (company_id, name, job_work, status, created_by)
     SELECT $1, CASE WHEN EXISTS (SELECT 1 FROM godowns WHERE company_id = $1 AND lower(name) = lower($2)) THEN $2 || ' (job work)' ELSE $2 END, true, 'active', $3
     ON CONFLICT DO NOTHING`,
    [companyId, name, userId],
  );
}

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
export async function insertStockMovements(client: PoolClient, companyId: string, rows: NewMovement[]): Promise<string[]> {
  if (rows.length === 0) return [];
  const { rows: out } = await client.query<{ id: string }>(
    `INSERT INTO stock_movements
       (company_id, item_id, godown_id, movement_date, kind, direction, quantity, unit_cost,
        source_module, source_type, source_id, source_line_id, created_by)
     SELECT $1, t.item_id, t.godown_id, t.movement_date, t.kind::stock_movement_kind, t.direction::stock_direction,
            t.quantity, t.unit_cost, t.source_module, t.source_type, t.source_id, t.source_line_id, t.created_by
       FROM unnest($2::uuid[], $3::uuid[], $4::date[], $5::text[], $6::text[], $7::numeric[], $8::numeric[],
                   $9::text[], $10::text[], $11::uuid[], $12::uuid[], $13::uuid[])
            WITH ORDINALITY AS t(item_id, godown_id, movement_date, kind, direction, quantity, unit_cost,
                                 source_module, source_type, source_id, source_line_id, created_by, ord)
      ORDER BY t.ord
     RETURNING id`,
    [
      companyId,
      rows.map((r) => r.itemId),
      rows.map((r) => r.godownId),
      rows.map((r) => r.movementDate),
      rows.map((r) => r.kind),
      rows.map((r) => r.direction),
      rows.map((r) => r.quantity),
      rows.map((r) => r.unitCost),
      rows.map((r) => r.sourceModule),
      rows.map((r) => r.sourceType),
      rows.map((r) => r.sourceId),
      rows.map((r) => r.sourceLineId),
      rows.map((r) => r.createdBy),
    ],
  );
  return out.map((r) => r.id);
}

export interface LiveSourceMovement {
  id: string;
  itemId: string;
  godownId: string;
  movementDate: string;
}

/** Locks and returns the live (not voided) movements of a source document. */
export async function lockLiveMovementsOfSource(
  client: PoolClient,
  companyId: string,
  sourceType: string,
  sourceId: string,
): Promise<LiveSourceMovement[]> {
  const { rows } = await client.query<{ id: string; item_id: string; godown_id: string; movement_date: string }>(
    `SELECT id, item_id, godown_id, to_char(movement_date, 'YYYY-MM-DD') AS movement_date
       FROM stock_movements
      WHERE company_id = $1 AND source_type = $2 AND source_id = $3 AND voided_at IS NULL
      ORDER BY seq
        FOR UPDATE`,
    [companyId, sourceType, sourceId],
  );
  return rows.map((r) => ({ id: r.id, itemId: r.item_id, godownId: r.godown_id, movementDate: r.movement_date }));
}

/** Stamps the one-time void on the given movements (the guard allows nothing else). */
export async function stampMovementsVoided(
  client: PoolClient,
  companyId: string,
  ids: string[],
  voidedBy: string,
  reason: string,
): Promise<number> {
  if (ids.length === 0) return 0;
  const { rowCount } = await client.query(
    `UPDATE stock_movements SET voided_at = now(), voided_by = $3, void_reason = $4
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND voided_at IS NULL`,
    [companyId, ids, voidedBy, reason],
  );
  return rowCount ?? 0;
}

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
export async function sumQuantityOnHand(
  client: PoolClient,
  q: { companyId: string; itemIds: string[] | null; godownId: string | null; asOf: string; includeOpening: boolean },
): Promise<QuantityDbRow[]> {
  const { rows } = await client.query<{ item_id: string; quantity: string }>(
    `SELECT i.id AS item_id,
            (CASE WHEN $5::boolean THEN i.opening_stock ELSE 0 END
             + COALESCE((SELECT SUM(CASE m.direction WHEN 'in' THEN m.quantity ELSE -m.quantity END)
                           FROM stock_movements m
                          WHERE m.company_id = $1 AND m.item_id = i.id AND m.voided_at IS NULL
                            AND m.movement_date <= $3::date
                            AND ($4::uuid IS NULL OR m.godown_id = $4::uuid)), 0))::numeric(18,4)::text AS quantity
       FROM items i
      WHERE i.company_id = $1 AND i.item_type = 'goods'
        AND ($2::uuid[] IS NULL OR i.id = ANY($2::uuid[]))`,
    [q.companyId, q.itemIds, q.asOf, q.godownId, q.includeOpening],
  );
  return rows.map((r) => ({ itemId: r.item_id, quantity: r.quantity }));
}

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
export async function findNegativeRuns(
  client: PoolClient,
  companyId: string,
  pairs: StockPair[],
  fromDate: string,
  hypothetical: HypotheticalMovement[],
): Promise<NegativeRun[]> {
  if (pairs.length === 0) return [];
  const { rows } = await client.query<{ item_id: string; godown_id: string; d: string; bal: string }>(
    `WITH pairs AS (
       SELECT p.item_id, p.godown_id FROM unnest($2::uuid[], $3::uuid[]) AS p(item_id, godown_id)
     ), live AS (
       SELECT m.item_id, m.godown_id, m.movement_date AS d, m.seq,
              CASE m.direction WHEN 'in' THEN m.quantity ELSE -m.quantity END AS q
         FROM stock_movements m
         JOIN pairs p ON p.item_id = m.item_id AND p.godown_id = m.godown_id
        WHERE m.company_id = $1 AND m.voided_at IS NULL
     ), hyp AS (
       SELECT h.item_id, h.godown_id, h.movement_date AS d, 9223372036854775807::bigint AS seq,
              CASE h.direction WHEN 'in' THEN h.quantity ELSE -h.quantity END AS q
         FROM unnest($5::uuid[], $6::uuid[], $7::date[], $8::text[], $9::numeric[]) AS h(item_id, godown_id, movement_date, direction, quantity)
     ), allm AS (
       SELECT * FROM live UNION ALL SELECT * FROM hyp
     ), run AS (
       SELECT a.item_id, a.godown_id, a.d,
              COALESCE(CASE WHEN g.is_default THEN i.opening_stock END, 0)
                + SUM(a.q) OVER (PARTITION BY a.item_id, a.godown_id ORDER BY a.d, a.seq ROWS UNBOUNDED PRECEDING) AS bal
         FROM allm a
         JOIN items i ON i.company_id = $1 AND i.id = a.item_id
         JOIN godowns g ON g.company_id = $1 AND g.id = a.godown_id
     )
     SELECT DISTINCT ON (item_id, godown_id) item_id, godown_id, to_char(d, 'YYYY-MM-DD') AS d, bal::numeric(18,4)::text AS bal
       FROM run
      WHERE d >= $4::date AND bal < 0
      ORDER BY run.item_id, run.godown_id, run.bal ASC, run.d ASC`,
    [
      companyId,
      pairs.map((p) => p.itemId),
      pairs.map((p) => p.godownId),
      fromDate,
      hypothetical.map((h) => h.itemId),
      hypothetical.map((h) => h.godownId),
      hypothetical.map((h) => h.movementDate),
      hypothetical.map((h) => h.direction),
      hypothetical.map((h) => h.quantity),
    ],
  );
  return rows.map((r) => ({ itemId: r.item_id, godownId: r.godown_id, date: r.d, quantity: r.bal }));
}

/** Items (of the given ids) that have at least one live movement. */
export async function findItemIdsWithMovements(client: PoolClient, companyId: string, itemIds: string[]): Promise<string[]> {
  if (itemIds.length === 0) return [];
  const { rows } = await client.query<{ item_id: string }>(
    `SELECT DISTINCT item_id FROM stock_movements WHERE company_id = $1 AND item_id = ANY($2::uuid[]) AND voided_at IS NULL`,
    [companyId, itemIds],
  );
  return rows.map((r) => r.item_id);
}

// ===================================================================== T-1202
// Valuation reads (movement streams, item openings, per-FY methods). Read-only
// except the method upsert; no business logic.

export interface GoodsItemOpening {
  itemId: string;
  openingStock: string;
  openingStockRate: string;
}

/** Goods items (all, or the given ids) with the opening quantity and rate of the item master (T-1201 D7). */
export async function listGoodsItemOpenings(client: PoolClient, companyId: string, itemIds: string[] | null): Promise<GoodsItemOpening[]> {
  const { rows } = await client.query<{ id: string; opening_stock: string; opening_stock_rate: string }>(
    `SELECT id, opening_stock::text AS opening_stock, opening_stock_rate::text AS opening_stock_rate
       FROM items
      WHERE company_id = $1 AND item_type = 'goods' AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[]))
      ORDER BY id`,
    [companyId, itemIds],
  );
  return rows.map((r) => ({ itemId: r.id, openingStock: r.opening_stock, openingStockRate: r.opening_stock_rate }));
}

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
export async function pageMovementStream(
  client: PoolClient,
  q: { companyId: string; itemIds: string[] | null; asOf: string; after: StreamCursor | null; limit: number },
): Promise<StreamMovementRow[]> {
  const { rows } = await client.query<{
    id: string;
    seq: string;
    item_id: string;
    godown_id: string;
    d: string;
    kind: StockMovementKind;
    direction: StockDirection;
    quantity: string;
    unit_cost: string | null;
    source_module: string;
    source_type: string;
    source_id: string;
  }>(
    `SELECT id, seq::text AS seq, item_id, godown_id, to_char(movement_date, 'YYYY-MM-DD') AS d, kind::text AS kind,
            direction::text AS direction, quantity::text AS quantity, unit_cost::text AS unit_cost,
            source_module, source_type, source_id
       FROM stock_movements
      WHERE company_id = $1 AND voided_at IS NULL AND movement_date <= $3::date
        AND ($2::uuid[] IS NULL OR item_id = ANY($2::uuid[]))
        AND ($4::uuid IS NULL OR (item_id, movement_date, seq) > ($4::uuid, $5::date, $6::numeric))
      ORDER BY stock_movements.item_id, stock_movements.movement_date, stock_movements.seq
      LIMIT $7`,
    [q.companyId, q.itemIds, q.asOf, q.after?.itemId ?? null, q.after?.date ?? null, q.after?.seq ?? null, q.limit],
  );
  return rows.map((r) => ({
    id: r.id,
    seq: r.seq,
    itemId: r.item_id,
    godownId: r.godown_id,
    date: r.d,
    kind: r.kind,
    direction: r.direction,
    quantity: r.quantity,
    unitCost: r.unit_cost,
    sourceModule: r.source_module,
    sourceType: r.source_type,
    sourceId: r.source_id,
  }));
}

export interface ValuationMethodRow {
  financialYearId: string;
  startDate: string;
  method: 'weighted_average' | 'fifo';
  setBy: string;
  setAt: string;
}

/** The explicit per-year method rows, oldest financial year first. */
export async function listValuationMethodRows(client: PoolClient, companyId: string): Promise<ValuationMethodRow[]> {
  const { rows } = await client.query<{ financial_year_id: string; start_date: string; method: 'weighted_average' | 'fifo'; set_by: string; set_at: string }>(
    `SELECT m.financial_year_id, fy.start_date::text AS start_date, m.method::text AS method, m.set_by, m.set_at::text AS set_at
       FROM inventory_valuation_methods m
       JOIN financial_years fy ON fy.company_id = m.company_id AND fy.id = m.financial_year_id
      WHERE m.company_id = $1
      ORDER BY fy.start_date`,
    [companyId],
  );
  return rows.map((r) => ({ financialYearId: r.financial_year_id, startDate: r.start_date, method: r.method, setBy: r.set_by, setAt: r.set_at }));
}

export async function upsertValuationMethod(
  client: PoolClient,
  companyId: string,
  financialYearId: string,
  method: 'weighted_average' | 'fifo',
  userId: string,
): Promise<void> {
  await client.query(
    `INSERT INTO inventory_valuation_methods (company_id, financial_year_id, method, set_by)
     VALUES ($1, $2, $3::valuation_method, $4)
     ON CONFLICT (company_id, financial_year_id)
     DO UPDATE SET method = EXCLUDED.method, set_by = EXCLUDED.set_by, set_at = now()`,
    [companyId, financialYearId, method, userId],
  );
}

/** True when a live movement of one of `kinds` is dated in `[from, before)` (`before` null = open-ended). */
export async function existsLiveMovementInRange(
  client: PoolClient,
  companyId: string,
  kinds: string[],
  from: string,
  before: string | null,
  itemId: string | null = null,
): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1 FROM stock_movements
      WHERE company_id = $1 AND voided_at IS NULL AND kind::text = ANY($2::text[])
        AND movement_date >= $3::date AND ($4::date IS NULL OR movement_date < $4::date)
        AND ($5::uuid IS NULL OR item_id = $5::uuid)
      LIMIT 1`,
    [companyId, kinds, from, before, itemId],
  );
  return rows.length > 0;
}

// ===================================================================== T-6606

export interface ItemValuationMethodRow {
  itemId: string;
  financialYearId: string;
  startDate: string;
  /** Null = from this year on the item follows the company again. */
  method: 'weighted_average' | 'fifo' | null;
}

/** The items' own value methods, oldest financial year first. */
export async function listItemValuationMethodRows(client: PoolClient, companyId: string, itemId: string | null): Promise<ItemValuationMethodRow[]> {
  const { rows } = await client.query<ItemValuationMethodRow>(
    `SELECT m.item_id AS "itemId", m.financial_year_id AS "financialYearId", fy.start_date::text AS "startDate", m.method::text AS method
       FROM item_valuation_methods m
       JOIN financial_years fy ON fy.company_id = m.company_id AND fy.id = m.financial_year_id
      WHERE m.company_id = $1 AND ($2::uuid IS NULL OR m.item_id = $2::uuid)
      ORDER BY fy.start_date`,
    [companyId, itemId],
  );
  return rows;
}

export async function upsertItemValuationMethod(
  client: PoolClient,
  companyId: string,
  v: { itemId: string; financialYearId: string; method: 'weighted_average' | 'fifo' | null; userId: string },
): Promise<void> {
  await client.query(
    `INSERT INTO item_valuation_methods (company_id, item_id, financial_year_id, method, set_by)
     VALUES ($1, $2, $3, $4::valuation_method, $5)
     ON CONFLICT (company_id, item_id, financial_year_id)
     DO UPDATE SET method = EXCLUDED.method, set_by = EXCLUDED.set_by, set_at = now()`,
    [companyId, v.itemId, v.financialYearId, v.method, v.userId],
  );
}

// ===================================================================== T-6702

export interface ItemFlowRow {
  itemId: string;
  inward: string;
  outward: string;
  lastOutOn: string | null;
}

/**
 * What came in and what went out per item between two dates, and the last day anything went out up to `to`. Outward is sales
 * and challans less what customers returned, plus production use; a transfer moves stock, it does not use it.
 */
export async function sumItemFlow(client: PoolClient, companyId: string, from: string, to: string): Promise<ItemFlowRow[]> {
  const { rows } = await client.query<{ item_id: string; inward: string; outward: string; last_out_on: string | null }>(
    `SELECT item_id,
            COALESCE(sum(quantity) FILTER (WHERE movement_date >= $2::date AND kind::text IN ('purchase_in', 'production_in')), 0)::numeric(18,4)::text AS inward,
            COALESCE(sum(CASE WHEN kind::text = 'sales_return_in' THEN -quantity ELSE quantity END)
              FILTER (WHERE movement_date >= $2::date AND kind::text IN ('sale_out', 'challan_out', 'production_out', 'sales_return_in')), 0)::numeric(18,4)::text AS outward,
            max(movement_date) FILTER (WHERE kind::text IN ('sale_out', 'challan_out', 'production_out'))::text AS last_out_on
       FROM stock_movements
      WHERE company_id = $1 AND voided_at IS NULL AND movement_date <= $3::date
      GROUP BY item_id`,
    [companyId, from, to],
  );
  return rows.map((r) => ({ itemId: r.item_id, inward: r.inward, outward: r.outward, lastOutOn: r.last_out_on }));
}

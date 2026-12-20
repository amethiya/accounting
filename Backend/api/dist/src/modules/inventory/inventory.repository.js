const mapGodown = (r) => ({ id: r.id, name: r.name, isDefault: r.is_default, status: r.status });
export async function findGodownsByIds(client, companyId, ids) {
    if (ids.length === 0)
        return [];
    const { rows } = await client.query(`SELECT id, name, is_default, status FROM godowns WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
    return rows.map(mapGodown);
}
export async function findDefaultGodown(client, companyId) {
    const { rows } = await client.query(`SELECT id, name, is_default, status FROM godowns WHERE company_id = $1 AND is_default`, [companyId]);
    return rows[0] ? mapGodown(rows[0]) : null;
}
/** Idempotent: does nothing when the company already has a default godown. Returns true when a row was created. */
export async function insertDefaultGodownIfAbsent(client, companyId, name, createdBy) {
    const { rowCount } = await client.query(`INSERT INTO godowns (company_id, name, is_default, status, created_by)
     SELECT $1, $2, true, 'active', $3
      WHERE NOT EXISTS (SELECT 1 FROM godowns WHERE company_id = $1 AND is_default)
     ON CONFLICT DO NOTHING`, [companyId, name, createdBy]);
    return (rowCount ?? 0) > 0;
}
/** The only INSERT into `stock_movements` in the codebase (T-1201 D9). One round trip for all lines. */
export async function insertStockMovements(client, companyId, rows) {
    if (rows.length === 0)
        return [];
    const { rows: out } = await client.query(`INSERT INTO stock_movements
       (company_id, item_id, godown_id, movement_date, kind, direction, quantity, unit_cost,
        source_module, source_type, source_id, source_line_id, created_by)
     SELECT $1, t.item_id, t.godown_id, t.movement_date, t.kind::stock_movement_kind, t.direction::stock_direction,
            t.quantity, t.unit_cost, t.source_module, t.source_type, t.source_id, t.source_line_id, t.created_by
       FROM unnest($2::uuid[], $3::uuid[], $4::date[], $5::text[], $6::text[], $7::numeric[], $8::numeric[],
                   $9::text[], $10::text[], $11::uuid[], $12::uuid[], $13::uuid[])
            WITH ORDINALITY AS t(item_id, godown_id, movement_date, kind, direction, quantity, unit_cost,
                                 source_module, source_type, source_id, source_line_id, created_by, ord)
      ORDER BY t.ord
     RETURNING id`, [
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
    ]);
    return out.map((r) => r.id);
}
/** Locks and returns the live (not voided) movements of a source document. */
export async function lockLiveMovementsOfSource(client, companyId, sourceType, sourceId) {
    const { rows } = await client.query(`SELECT id, item_id, godown_id, to_char(movement_date, 'YYYY-MM-DD') AS movement_date
       FROM stock_movements
      WHERE company_id = $1 AND source_type = $2 AND source_id = $3 AND voided_at IS NULL
      ORDER BY seq
        FOR UPDATE`, [companyId, sourceType, sourceId]);
    return rows.map((r) => ({ id: r.id, itemId: r.item_id, godownId: r.godown_id, movementDate: r.movement_date }));
}
/** Stamps the one-time void on the given movements (the guard allows nothing else). */
export async function stampMovementsVoided(client, companyId, ids, voidedBy, reason) {
    if (ids.length === 0)
        return 0;
    const { rowCount } = await client.query(`UPDATE stock_movements SET voided_at = now(), voided_by = $3, void_reason = $4
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND voided_at IS NULL`, [companyId, ids, voidedBy, reason]);
    return rowCount ?? 0;
}
/**
 * Quantity on hand per goods item at `asOf` (T-1201 D10): the item master's virtual
 * opening movement (D7; only when it belongs to the scope, i.e. no godown filter or
 * the default godown, and `asOf` is on or after the books start) plus the signed sum
 * of live movements dated on or before `asOf`. Voided rows are excluded.
 */
export async function sumQuantityOnHand(client, q) {
    const { rows } = await client.query(`SELECT i.id AS item_id,
            (CASE WHEN $5::boolean THEN i.opening_stock ELSE 0 END
             + COALESCE((SELECT SUM(CASE m.direction WHEN 'in' THEN m.quantity ELSE -m.quantity END)
                           FROM stock_movements m
                          WHERE m.company_id = $1 AND m.item_id = i.id AND m.voided_at IS NULL
                            AND m.movement_date <= $3::date
                            AND ($4::uuid IS NULL OR m.godown_id = $4::uuid)), 0))::numeric(18,4)::text AS quantity
       FROM items i
      WHERE i.company_id = $1 AND i.item_type = 'goods'
        AND ($2::uuid[] IS NULL OR i.id = ANY($2::uuid[]))`, [q.companyId, q.itemIds, q.asOf, q.godownId, q.includeOpening]);
    return rows.map((r) => ({ itemId: r.item_id, quantity: r.quantity }));
}
/**
 * For each item x godown pair, the lowest running quantity on or after `fromDate`,
 * returned only when it is below zero (Q-INV-05 A: a warning, never a block).
 * `hypothetical` rows are added to the live ledger for a dry run (they sort after
 * the live rows of their date). The virtual opening (D7) belongs to the default godown.
 */
export async function findNegativeRuns(client, companyId, pairs, fromDate, hypothetical) {
    if (pairs.length === 0)
        return [];
    const { rows } = await client.query(`WITH pairs AS (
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
      ORDER BY run.item_id, run.godown_id, run.bal ASC, run.d ASC`, [
        companyId,
        pairs.map((p) => p.itemId),
        pairs.map((p) => p.godownId),
        fromDate,
        hypothetical.map((h) => h.itemId),
        hypothetical.map((h) => h.godownId),
        hypothetical.map((h) => h.movementDate),
        hypothetical.map((h) => h.direction),
        hypothetical.map((h) => h.quantity),
    ]);
    return rows.map((r) => ({ itemId: r.item_id, godownId: r.godown_id, date: r.d, quantity: r.bal }));
}
/** Items (of the given ids) that have at least one live movement. */
export async function findItemIdsWithMovements(client, companyId, itemIds) {
    if (itemIds.length === 0)
        return [];
    const { rows } = await client.query(`SELECT DISTINCT item_id FROM stock_movements WHERE company_id = $1 AND item_id = ANY($2::uuid[]) AND voided_at IS NULL`, [companyId, itemIds]);
    return rows.map((r) => r.item_id);
}
/** Goods items (all, or the given ids) with the opening quantity and rate of the item master (T-1201 D7). */
export async function listGoodsItemOpenings(client, companyId, itemIds) {
    const { rows } = await client.query(`SELECT id, opening_stock::text AS opening_stock, opening_stock_rate::text AS opening_stock_rate
       FROM items
      WHERE company_id = $1 AND item_type = 'goods' AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[]))
      ORDER BY id`, [companyId, itemIds]);
    return rows.map((r) => ({ itemId: r.id, openingStock: r.opening_stock, openingStockRate: r.opening_stock_rate }));
}
/**
 * One keyset page of live movements dated on or before `asOf`, ordered by
 * `(item_id, movement_date, seq)` (T-1202 D2). `after` is the last row of the previous page.
 */
export async function pageMovementStream(client, q) {
    const { rows } = await client.query(`SELECT id, seq::text AS seq, item_id, godown_id, to_char(movement_date, 'YYYY-MM-DD') AS d, kind::text AS kind,
            direction::text AS direction, quantity::text AS quantity, unit_cost::text AS unit_cost,
            source_module, source_type, source_id
       FROM stock_movements
      WHERE company_id = $1 AND voided_at IS NULL AND movement_date <= $3::date
        AND ($2::uuid[] IS NULL OR item_id = ANY($2::uuid[]))
        AND ($4::uuid IS NULL OR (item_id, movement_date, seq) > ($4::uuid, $5::date, $6::numeric))
      ORDER BY stock_movements.item_id, stock_movements.movement_date, stock_movements.seq
      LIMIT $7`, [q.companyId, q.itemIds, q.asOf, q.after?.itemId ?? null, q.after?.date ?? null, q.after?.seq ?? null, q.limit]);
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
/** The explicit per-year method rows, oldest financial year first. */
export async function listValuationMethodRows(client, companyId) {
    const { rows } = await client.query(`SELECT m.financial_year_id, fy.start_date::text AS start_date, m.method::text AS method, m.set_by, m.set_at::text AS set_at
       FROM inventory_valuation_methods m
       JOIN financial_years fy ON fy.company_id = m.company_id AND fy.id = m.financial_year_id
      WHERE m.company_id = $1
      ORDER BY fy.start_date`, [companyId]);
    return rows.map((r) => ({ financialYearId: r.financial_year_id, startDate: r.start_date, method: r.method, setBy: r.set_by, setAt: r.set_at }));
}
export async function upsertValuationMethod(client, companyId, financialYearId, method, userId) {
    await client.query(`INSERT INTO inventory_valuation_methods (company_id, financial_year_id, method, set_by)
     VALUES ($1, $2, $3::valuation_method, $4)
     ON CONFLICT (company_id, financial_year_id)
     DO UPDATE SET method = EXCLUDED.method, set_by = EXCLUDED.set_by, set_at = now()`, [companyId, financialYearId, method, userId]);
}
/** True when a live movement of one of `kinds` is dated in `[from, before)` (`before` null = open-ended). */
export async function existsLiveMovementInRange(client, companyId, kinds, from, before) {
    const { rows } = await client.query(`SELECT 1 FROM stock_movements
      WHERE company_id = $1 AND voided_at IS NULL AND kind::text = ANY($2::text[])
        AND movement_date >= $3::date AND ($4::date IS NULL OR movement_date < $4::date)
      LIMIT 1`, [companyId, kinds, from, before]);
    return rows.length > 0;
}
//# sourceMappingURL=inventory.repository.js.map
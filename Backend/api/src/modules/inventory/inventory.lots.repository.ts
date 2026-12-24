import type { ItemTracking, LotListQuery, StockDirection } from '@books/shared';
import type { PoolClient } from 'pg';

import { likeTerm, many, one, pageQuery } from '../../common/module-kit.js';

/** Data access for batches and serial numbers. Every query filters `company_id` on top of forced row security. */
interface Db {
  client: PoolClient;
  companyId: string;
}

/** An entry counts while the stock movement it belongs to stands; one without a movement always counts. */
const LIVE_ENTRIES = `(SELECT e.company_id, e.lot_id, e.item_id, e.godown_id, CASE e.direction WHEN 'in' THEN e.quantity ELSE -e.quantity END AS q
  FROM stock_lot_entries e LEFT JOIN stock_movements m ON m.id = e.movement_id WHERE e.company_id = $1 AND m.voided_at IS NULL)`;

export async function lockItems(db: Db, itemIds: string[]): Promise<void> {
  await db.client.query(`SELECT pg_advisory_xact_lock(hashtext('stock-lots:' || id)) FROM unnest($1::text[]) AS id ORDER BY id`, [[...itemIds].sort()]);
}

export interface TrackedItemRow {
  id: string;
  name: string;
  tracking: ItemTracking;
  tracksExpiry: boolean;
}
export const trackedItems = (db: Db, itemIds: string[]) =>
  many<TrackedItemRow & { tracking: 'batch' | 'serial' }>(
    db,
    `SELECT id, name, tracking, tracks_expiry AS "tracksExpiry" FROM items WHERE company_id = $1 AND id = ANY($2::uuid[]) AND tracking <> 'none'`,
    [db.companyId, itemIds],
  );

export interface LotLeftRow {
  id: string;
  itemId: string;
  code: string;
  expiryOn: string | null;
  godownId: string | null;
  quantity: string | null;
}
/** Lots with something left (or below zero) per store, and those with one of `codes` even when used up. */
export const lotsLeft = (db: Db, itemIds: string[], codes: string[]) =>
  many<LotLeftRow>(
    db,
    `SELECT l.id, l.item_id AS "itemId", l.code, l.expiry_on::text AS "expiryOn", s.godown_id AS "godownId", s.q::text AS quantity
       FROM stock_lots l
       LEFT JOIN (SELECT lot_id, godown_id, sum(q) AS q FROM ${LIVE_ENTRIES} e WHERE item_id = ANY($2::uuid[]) GROUP BY lot_id, godown_id HAVING sum(q) <> 0) s ON s.lot_id = l.id
      WHERE l.company_id = $1 AND l.item_id = ANY($2::uuid[]) AND (s.lot_id IS NOT NULL OR lower(l.code) = ANY($3::text[]))
      ORDER BY l.created_at, l.code`,
    [db.companyId, itemIds, codes],
  );

/** Quantity on hand per item and store, whatever the date. */
export const onHand = (db: Db, itemIds: string[] | null) =>
  many<{ itemId: string; godownId: string; quantity: string }>(
    db,
    `SELECT t.item_id AS "itemId", t.godown_id AS "godownId", sum(t.q)::text AS quantity FROM (
       SELECT m.item_id, m.godown_id, CASE m.direction WHEN 'in' THEN m.quantity ELSE -m.quantity END AS q
         FROM stock_movements m JOIN items i ON i.company_id = m.company_id AND i.id = m.item_id AND i.tracking <> 'none'
        WHERE m.company_id = $1 AND m.voided_at IS NULL AND ($2::uuid[] IS NULL OR m.item_id = ANY($2::uuid[]))
       UNION ALL
       SELECT i.id, g.id, i.opening_stock FROM items i JOIN godowns g ON g.company_id = i.company_id AND g.is_default
        WHERE i.company_id = $1 AND i.tracking <> 'none' AND i.opening_stock <> 0 AND ($2::uuid[] IS NULL OR i.id = ANY($2::uuid[]))
     ) t GROUP BY t.item_id, t.godown_id`,
    [db.companyId, itemIds],
  );

export async function insertLots(db: Db, lots: Array<{ itemId: string; code: string; expiryOn: string | null }>, by: string): Promise<string[]> {
  if (lots.length === 0) return [];
  const rows = await many<{ id: string; itemId: string; code: string }>(
    db,
    `INSERT INTO stock_lots (company_id, item_id, code, expiry_on, created_by, updated_by)
     SELECT $1, t.item_id, t.code, t.expiry_on, $5, $5 FROM unnest($2::uuid[], $3::text[], $4::date[]) WITH ORDINALITY AS t(item_id, code, expiry_on, ord) ORDER BY t.ord
     RETURNING id, item_id AS "itemId", code`,
    [db.companyId, lots.map((l) => l.itemId), lots.map((l) => l.code), lots.map((l) => l.expiryOn), by],
  );
  const ids = new Map(rows.map((r) => [`${r.itemId}|${r.code}`, r.id]));
  return lots.map((l) => ids.get(`${l.itemId}|${l.code}`)!);
}

export const setMissingExpiry = (db: Db, id: string, expiryOn: string) =>
  db.client.query(`UPDATE stock_lots SET expiry_on = $3, version = version + 1, updated_at = now() WHERE company_id = $1 AND id = $2 AND expiry_on IS NULL`, [db.companyId, id, expiryOn]);

export interface NewEntry {
  lotId: string;
  itemId: string;
  godownId: string;
  movementId: string | null;
  direction: StockDirection;
  quantity: string;
}
export async function insertEntries(db: Db, rows: NewEntry[], by: string): Promise<void> {
  if (rows.length === 0) return;
  await db.client.query(
    `INSERT INTO stock_lot_entries (company_id, lot_id, item_id, godown_id, movement_id, direction, quantity, created_by)
     SELECT $1, t.lot_id, t.item_id, t.godown_id, t.movement_id, t.direction::stock_direction, t.quantity, $8
       FROM unnest($2::uuid[], $3::uuid[], $4::uuid[], $5::uuid[], $6::text[], $7::numeric[]) AS t(lot_id, item_id, godown_id, movement_id, direction, quantity)`,
    [db.companyId, rows.map((r) => r.lotId), rows.map((r) => r.itemId), rows.map((r) => r.godownId), rows.map((r) => r.movementId), rows.map((r) => r.direction), rows.map((r) => r.quantity), by],
  );
}

export const itemHasLots = async (db: Db, itemId: string): Promise<boolean> =>
  (await one(db, `SELECT 1 FROM stock_lots WHERE company_id = $1 AND item_id = $2 LIMIT 1`, [db.companyId, itemId])) !== null;

// ------------------------------------------------------------------ screens

export interface LotRecord {
  id: string;
  code: string;
  madeOn: string | null;
  expiryOn: string | null;
  note: string | null;
  version: number;
  itemId: string;
  itemName: string;
  itemCode: string | null;
  unit: string;
  tracking: ItemTracking;
  quantity: string;
}
const LOT = `SELECT l.id, l.code, l.made_on::text AS "madeOn", l.expiry_on::text AS "expiryOn", l.note, l.version, i.id AS "itemId", i.name AS "itemName", i.code AS "itemCode",
    i.unit, i.tracking, COALESCE(s.q, 0)::numeric(18,4)::text AS quantity`;

export const listLots = (db: Db, q: LotListQuery, today: string) =>
  pageQuery<LotRecord, LotRecord>(
    db,
    q,
    `${LOT}, count(*) OVER () AS total_rows
       FROM stock_lots l JOIN items i ON i.company_id = l.company_id AND i.id = l.item_id
       LEFT JOIN (SELECT lot_id, sum(q) AS q FROM ${LIVE_ENTRIES} e WHERE $4::uuid IS NULL OR godown_id = $4 GROUP BY lot_id) s ON s.lot_id = l.id
      WHERE l.company_id = $1 AND ($2::text IS NULL OR l.code ILIKE $2 OR i.name ILIKE $2 OR i.code ILIKE $2) AND ($3::uuid IS NULL OR l.item_id = $3)
        AND CASE $5 WHEN 'all' THEN true
              WHEN 'expiring' THEN COALESCE(s.q, 0) > 0 AND l.expiry_on BETWEEN $6::date AND $6::date + $7::int
              WHEN 'expired' THEN COALESCE(s.q, 0) > 0 AND l.expiry_on < $6::date
              ELSE COALESCE(s.q, 0) <> 0 END
      ORDER BY l.expiry_on NULLS LAST, lower(i.name), l.code`,
    [db.companyId, likeTerm(q.search), q.itemId ?? null, q.godownId ?? null, q.show, today, q.days],
    (r) => r,
  );

export const findLot = (db: Db, id: string) =>
  one<LotRecord>(
    db,
    `${LOT} FROM stock_lots l JOIN items i ON i.company_id = l.company_id AND i.id = l.item_id
       LEFT JOIN (SELECT lot_id, sum(q) AS q FROM ${LIVE_ENTRIES} e WHERE lot_id = $2 GROUP BY lot_id) s ON s.lot_id = l.id
      WHERE l.company_id = $1 AND l.id = $2`,
    [db.companyId, id],
  );

export const countLots = (db: Db, today: string, days: number) =>
  one<{ inStock: number; expiring: number; expired: number }>(
    db,
    `SELECT count(*)::int AS "inStock", count(*) FILTER (WHERE l.expiry_on BETWEEN $2::date AND $2::date + $3::int)::int AS expiring,
            count(*) FILTER (WHERE l.expiry_on < $2::date)::int AS expired
       FROM stock_lots l JOIN (SELECT lot_id FROM ${LIVE_ENTRIES} e GROUP BY lot_id HAVING sum(q) > 0) s ON s.lot_id = l.id WHERE l.company_id = $1`,
    [db.companyId, today, days],
  );

export const lotByGodown = (db: Db, id: string) =>
  many<{ godownId: string; godownName: string; quantity: string }>(
    db,
    `SELECT g.id AS "godownId", g.name AS "godownName", sum(e.q)::numeric(18,4)::text AS quantity FROM ${LIVE_ENTRIES} e
       JOIN godowns g ON g.company_id = e.company_id AND g.id = e.godown_id WHERE e.lot_id = $2 GROUP BY g.id, g.name HAVING sum(e.q) <> 0 ORDER BY g.name`,
    [db.companyId, id],
  );

export interface LotHistoryRow {
  date: string;
  direction: StockDirection;
  quantity: string;
  godownId: string;
  godownName: string;
  kind: string;
  sourceType: string | null;
  sourceId: string | null;
  undone: boolean;
}
export const lotHistory = (db: Db, id: string) =>
  many<LotHistoryRow>(
    db,
    `SELECT COALESCE(m.movement_date, (e.created_at AT TIME ZONE 'Asia/Kolkata')::date)::text AS date, e.direction, e.quantity::text AS quantity,
            g.id AS "godownId", g.name AS "godownName", COALESCE(m.kind::text, 'assigned') AS kind, m.source_type AS "sourceType", m.source_id AS "sourceId",
            m.voided_at IS NOT NULL AS undone
       FROM stock_lot_entries e JOIN godowns g ON g.company_id = e.company_id AND g.id = e.godown_id LEFT JOIN stock_movements m ON m.id = e.movement_id
      WHERE e.company_id = $1 AND e.lot_id = $2 ORDER BY 1 DESC, e.created_at DESC, m.seq DESC NULLS LAST LIMIT 500`,
    [db.companyId, id],
  );

export const updateLot = (db: Db, id: string, v: { code: string; madeOn: string | null; expiryOn: string | null; note: string | null }, by: string) =>
  db.client.query(`UPDATE stock_lots SET code = $3, made_on = $4, expiry_on = $5, note = $6, updated_by = $7, updated_at = now(), version = version + 1 WHERE company_id = $1 AND id = $2`, [
    db.companyId,
    id,
    v.code,
    v.madeOn,
    v.expiryOn,
    v.note,
    by,
  ]);

/** Tracked stock whose lots do not add up to what is on hand, per store. */
export const withoutLots = (db: Db) =>
  many<{ itemId: string; itemName: string; itemCode: string | null; unit: string; tracking: ItemTracking; godownId: string; godownName: string; quantity: string }>(
    db,
    `SELECT i.id AS "itemId", i.name AS "itemName", i.code AS "itemCode", i.unit, i.tracking, g.id AS "godownId", g.name AS "godownName", sum(t.q)::numeric(18,4)::text AS quantity
       FROM (SELECT m.item_id, m.godown_id, CASE m.direction WHEN 'in' THEN m.quantity ELSE -m.quantity END AS q FROM stock_movements m WHERE m.company_id = $1 AND m.voided_at IS NULL
             UNION ALL SELECT i.id, g.id, i.opening_stock FROM items i JOIN godowns g ON g.company_id = i.company_id AND g.is_default WHERE i.company_id = $1
             UNION ALL SELECT e.item_id, e.godown_id, -e.q FROM ${LIVE_ENTRIES} e) t
       JOIN items i ON i.company_id = $1 AND i.id = t.item_id AND i.tracking <> 'none'
       JOIN godowns g ON g.company_id = $1 AND g.id = t.godown_id
      GROUP BY i.id, i.name, i.code, i.unit, i.tracking, g.id, g.name HAVING sum(t.q) <> 0 ORDER BY lower(i.name), g.name`,
    [db.companyId],
  );

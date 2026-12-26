import type { StockCountListQuery, StockCountStatus } from '@books/shared';
import type { PoolClient } from 'pg';

import { likeTerm } from '../../common/module-kit.js';

/** Counting sheets (T-6607). */
export interface CountRow {
  id: string;
  date: string;
  godownId: string;
  godownName: string;
  status: StockCountStatus;
  note: string | null;
  adjustmentId: string | null;
  version: number;
  createdBy: string;
  createdAt: Date;
  items: number;
  counted: number;
}
export interface CountLineRow {
  id: string;
  itemId: string;
  counted: string | null;
  book: string | null;
  note: string | null;
}

const COUNT = `SELECT c.id, to_char(c.counted_on, 'YYYY-MM-DD') AS date, c.godown_id AS "godownId", g.name AS "godownName", c.status, c.note,
        c.adjustment_id AS "adjustmentId", c.version, u.full_name AS "createdBy", c.created_at AS "createdAt",
        (SELECT count(*)::int FROM stock_count_lines l WHERE l.company_id = c.company_id AND l.count_id = c.id) AS items,
        (SELECT count(l.counted_quantity)::int FROM stock_count_lines l WHERE l.company_id = c.company_id AND l.count_id = c.id) AS counted
   FROM stock_counts c
   JOIN godowns g ON g.company_id = c.company_id AND g.id = c.godown_id
   JOIN users u ON u.id = c.created_by
  WHERE c.company_id = $1`;

export async function find(client: PoolClient, companyId: string, id: string): Promise<CountRow | null> {
  return (await client.query<CountRow>(`${COUNT} AND c.id = $2`, [companyId, id])).rows[0] ?? null;
}

/** Holds the sheet, so two people adding to it take turns. */
export async function lock(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query(`SELECT 1 FROM stock_counts WHERE company_id = $1 AND id = $2 FOR UPDATE`, [companyId, id]);
}

export async function list(client: PoolClient, companyId: string, q: StockCountListQuery): Promise<{ rows: CountRow[]; total: number }> {
  const params = [companyId, q.status ?? null, likeTerm(q.search)];
  const where = `AND ($2::text IS NULL OR c.status = $2) AND ($3::text IS NULL OR c.note ILIKE $3 OR g.name ILIKE $3)`;
  const { rows } = await client.query<CountRow & { total: string }>(
    `${COUNT.replace('SELECT c.id', 'SELECT count(*) OVER () AS total, c.id')} ${where} ORDER BY c.counted_on DESC, c.created_at DESC LIMIT $4 OFFSET $5`,
    [...params, q.pageSize, (q.page - 1) * q.pageSize],
  );
  return { rows, total: Number(rows[0]?.total ?? 0) };
}

export async function insert(client: PoolClient, companyId: string, v: { date: string; godownId: string; note: string | null; userId: string }): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO stock_counts (company_id, godown_id, counted_on, note, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [companyId, v.godownId, v.date, v.note, v.userId],
  );
  return rows[0]!.id;
}

/** Adds items at the end of the sheet; one that is on it already stays as it is. */
export async function addLines(client: PoolClient, companyId: string, countId: string, itemIds: string[]): Promise<void> {
  if (itemIds.length === 0) return;
  await client.query(
    `INSERT INTO stock_count_lines (company_id, count_id, line_no, item_id)
     SELECT $1, $2, (SELECT COALESCE(max(line_no), 0) FROM stock_count_lines WHERE company_id = $1 AND count_id = $2) + t.ord, t.item_id
       FROM unnest($3::uuid[]) WITH ORDINALITY AS t(item_id, ord)
     ON CONFLICT (count_id, item_id) DO NOTHING`,
    [companyId, countId, itemIds],
  );
}

export async function listLines(client: PoolClient, companyId: string, countId: string): Promise<CountLineRow[]> {
  const { rows } = await client.query<CountLineRow>(
    `SELECT id, item_id AS "itemId", counted_quantity::text AS counted, book_quantity::text AS book, note
       FROM stock_count_lines WHERE company_id = $1 AND count_id = $2 ORDER BY line_no, id`,
    [companyId, countId],
  );
  return rows;
}

/** Returns how many lines were found on the sheet. */
export async function saveLines(client: PoolClient, companyId: string, countId: string, lines: Array<{ id: string; counted: string | null; note: string | null }>): Promise<number> {
  const { rowCount } = await client.query(
    `UPDATE stock_count_lines l SET counted_quantity = t.counted, note = t.note
       FROM unnest($3::uuid[], $4::numeric[], $5::text[]) AS t(id, counted, note)
      WHERE l.company_id = $1 AND l.count_id = $2 AND l.id = t.id`,
    [companyId, countId, lines.map((l) => l.id), lines.map((l) => l.counted), lines.map((l) => l.note)],
  );
  return rowCount ?? 0;
}

export async function addCounted(client: PoolClient, companyId: string, countId: string, itemId: string, by: string): Promise<void> {
  await client.query(`UPDATE stock_count_lines SET counted_quantity = COALESCE(counted_quantity, 0) + $4 WHERE company_id = $1 AND count_id = $2 AND item_id = $3`, [companyId, countId, itemId, by]);
}

export async function fixBook(client: PoolClient, companyId: string, countId: string, rows: Array<{ itemId: string; book: string }>): Promise<void> {
  await client.query(
    `UPDATE stock_count_lines l SET book_quantity = t.book FROM unnest($3::uuid[], $4::numeric[]) AS t(item_id, book)
      WHERE l.company_id = $1 AND l.count_id = $2 AND l.item_id = t.item_id`,
    [companyId, countId, rows.map((r) => r.itemId), rows.map((r) => r.book)],
  );
}

export async function touch(client: PoolClient, companyId: string, id: string, userId: string, done?: { status: 'done' | 'discarded'; adjustmentId: string | null }): Promise<void> {
  await client.query(
    `UPDATE stock_counts SET version = version + 1, updated_by = $3, updated_at = now(), status = COALESCE($4, status), adjustment_id = $5,
            finished_at = CASE WHEN $4::text IS NULL THEN NULL ELSE now() END
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, userId, done?.status ?? null, done?.adjustmentId ?? null],
  );
}

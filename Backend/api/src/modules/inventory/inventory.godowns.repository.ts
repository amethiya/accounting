import type { GodownView } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * T-1203: godown and stock-by-godown data access. Plain SQL through the caller's client; every
 * query filters `company_id` explicitly (HANDOFF §9.8). No business logic here.
 */

interface GodownDbRow {
  id: string;
  name: string;
  code: string | null;
  address: string | null;
  is_default: boolean;
  status: 'active' | 'inactive';
  created_at: Date | string;
  updated_at: Date | string;
}

const COLUMNS = 'id, name, code, address, is_default, status, created_at, updated_at';

const iso = (v: Date | string): string => new Date(v).toISOString();

const mapGodown = (r: GodownDbRow): GodownView => ({
  id: r.id,
  name: r.name,
  code: r.code,
  address: r.address,
  isDefault: r.is_default,
  status: r.status,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

export interface ListGodownsFilter {
  companyId: string;
  status: 'active' | 'inactive' | 'all';
  search?: string;
  page: number;
  pageSize: number;
  sortColumn: 'name' | 'code';
  sortDir: 'asc' | 'desc';
}

export async function listGodowns(client: PoolClient, f: ListGodownsFilter): Promise<{ rows: GodownView[]; total: number }> {
  // The store for goods with job workers is kept by job work itself, never chosen by hand.
  const where = ['company_id = $1', 'NOT job_work', `($2::text = 'all' OR status::text = $2::text)`, `($3::text IS NULL OR name ILIKE $3 OR code ILIKE $3)`];
  const search = f.search ? `%${f.search.replace(/[\\%_]/g, '\\$&')}%` : null;
  const params = [f.companyId, f.status, search];
  const total = await client.query<{ count: string }>(`SELECT count(*)::text AS count FROM godowns WHERE ${where.join(' AND ')}`, params);
  // sortColumn / sortDir come from a whitelist in the service, never from the client verbatim.
  const order = f.sortColumn === 'code' ? `code ${f.sortDir} NULLS LAST` : `lower(name) ${f.sortDir}`;
  const { rows } = await client.query<GodownDbRow>(
    `SELECT ${COLUMNS} FROM godowns WHERE ${where.join(' AND ')} ORDER BY ${order}, id LIMIT $4 OFFSET $5`,
    [...params, f.pageSize, (f.page - 1) * f.pageSize],
  );
  return { rows: rows.map(mapGodown), total: Number(total.rows[0]?.count ?? '0') };
}

export async function findGodown(client: PoolClient, companyId: string, id: string, forUpdate = false): Promise<GodownView | null> {
  const { rows } = await client.query<GodownDbRow>(
    `SELECT ${COLUMNS} FROM godowns WHERE company_id = $1 AND id = $2${forUpdate ? ' FOR UPDATE' : ''}`,
    [companyId, id],
  );
  return rows[0] ? mapGodown(rows[0]) : null;
}

export async function countGodowns(client: PoolClient, companyId: string, status: 'active' | 'all'): Promise<number> {
  const { rows } = await client.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM godowns WHERE company_id = $1 AND NOT job_work AND ($2::text = 'all' OR status = 'active')`,
    [companyId, status],
  );
  return Number(rows[0]?.count ?? '0');
}

export async function insertGodown(
  client: PoolClient,
  companyId: string,
  input: { name: string; code: string | null; address: string | null },
  userId: string,
): Promise<GodownView> {
  const { rows } = await client.query<GodownDbRow>(
    `INSERT INTO godowns (company_id, name, code, address, is_default, status, created_by, updated_by)
     VALUES ($1, $2, $3, $4, false, 'active', $5, $5)
     RETURNING ${COLUMNS}`,
    [companyId, input.name, input.code, input.address, userId],
  );
  return mapGodown(rows[0]!);
}

export async function updateGodown(
  client: PoolClient,
  companyId: string,
  id: string,
  patch: { name?: string; code?: string | null; address?: string | null },
  userId: string,
): Promise<GodownView> {
  const sets: string[] = [];
  const params: unknown[] = [companyId, id, userId];
  const add = (col: string, value: unknown): void => {
    params.push(value);
    sets.push(`${col} = $${params.length}`);
  };
  if (patch.name !== undefined) add('name', patch.name);
  if (patch.code !== undefined) add('code', patch.code);
  if (patch.address !== undefined) add('address', patch.address);
  const { rows } = await client.query<GodownDbRow>(
    `UPDATE godowns SET ${[...sets, 'updated_by = $3', 'updated_at = now()'].join(', ')}
      WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    params,
  );
  return mapGodown(rows[0]!);
}

export async function setGodownStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive', userId: string): Promise<GodownView> {
  const { rows } = await client.query<GodownDbRow>(
    `UPDATE godowns SET status = $3::master_status, updated_by = $4, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    [companyId, id, status, userId],
  );
  return mapGodown(rows[0]!);
}

/** Moves the default flag in one statement pair inside the caller's transaction (the partial unique index holds between them). */
export async function moveDefaultGodown(client: PoolClient, companyId: string, id: string, userId: string): Promise<GodownView> {
  await client.query(`UPDATE godowns SET is_default = false, updated_by = $2, updated_at = now() WHERE company_id = $1 AND is_default`, [companyId, userId]);
  const { rows } = await client.query<GodownDbRow>(
    `UPDATE godowns SET is_default = true, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    [companyId, id, userId],
  );
  return mapGodown(rows[0]!);
}

export interface GodownStockRow {
  godownId: string;
  godownName: string;
  itemId: string;
  itemName: string;
  unit: string;
  /** 4 dp, never zero; may be negative (Q-INV-05 A). */
  quantity: string;
}

/**
 * Quantity per (goods item, godown) at `asOf`, zero rows omitted. The item master's virtual
 * opening (T-1201 D7) belongs to the default godown and counts only when `includeOpening`.
 * One keyset-free page (`limit` null = all). Item names are read for ordering and display only.
 */
export async function pageStockByGodown(
  client: PoolClient,
  q: { companyId: string; asOf: string; godownId: string | null; itemId: string | null; includeOpening: boolean; limit: number | null; offset: number },
): Promise<{ rows: GodownStockRow[]; total: number }> {
  const { rows } = await client.query<{
    godown_id: string;
    godown_name: string;
    item_id: string;
    item_name: string;
    unit: string;
    q: string;
    total: string;
  }>(
    `WITH mv AS (
       SELECT m.item_id, m.godown_id, SUM(CASE m.direction WHEN 'in' THEN m.quantity ELSE -m.quantity END) AS q
         FROM stock_movements m
        WHERE m.company_id = $1 AND m.voided_at IS NULL AND m.movement_date <= $2::date
          AND ($3::uuid IS NULL OR m.godown_id = $3::uuid) AND ($4::uuid IS NULL OR m.item_id = $4::uuid)
        GROUP BY m.item_id, m.godown_id
     ), op AS (
       SELECT i.id AS item_id, g.id AS godown_id, i.opening_stock AS q
         FROM items i
         JOIN godowns g ON g.company_id = i.company_id AND g.is_default
        WHERE $5::boolean AND i.company_id = $1 AND i.item_type = 'goods' AND i.opening_stock <> 0
          AND ($3::uuid IS NULL OR g.id = $3::uuid) AND ($4::uuid IS NULL OR i.id = $4::uuid)
     ), s AS (
       SELECT item_id, godown_id, SUM(q) AS q FROM (SELECT * FROM mv UNION ALL SELECT * FROM op) u
        GROUP BY item_id, godown_id HAVING SUM(q) <> 0
     )
     SELECT s.item_id, s.godown_id, g.name AS godown_name, i.name AS item_name, i.unit,
            s.q::numeric(18,4)::text AS q, count(*) OVER ()::text AS total
       FROM s
       JOIN godowns g ON g.company_id = $1 AND g.id = s.godown_id
       JOIN items i ON i.company_id = $1 AND i.id = s.item_id
      ORDER BY g.is_default DESC, lower(g.name), lower(i.name), s.item_id
      LIMIT $6::int OFFSET $7::int`,
    [q.companyId, q.asOf, q.godownId, q.itemId, q.includeOpening, q.limit, q.offset],
  );
  return {
    rows: rows.map((r) => ({ godownId: r.godown_id, godownName: r.godown_name, itemId: r.item_id, itemName: r.item_name, unit: r.unit, quantity: r.q })),
    total: rows[0] ? Number(rows[0].total) : 0,
  };
}

/** Godown names for the ledger's rows, one query. */
export async function godownNames(client: PoolClient, companyId: string, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; name: string }>(`SELECT id, name FROM godowns WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
  return new Map(rows.map((r) => [r.id, r.name]));
}

import type { PoolClient } from 'pg';

/** M21 — SQL only for `cost_centres`; every statement is scoped by `company_id` on top of RLS. */
export interface CostCentreRow {
  id: string;
  status: 'active' | 'inactive';
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  name: string;
  code: string | null;
}

interface DbRow {
  id: string;
  status: 'active' | 'inactive';
  is_system: boolean;
  created_at: Date;
  updated_at: Date;
  name: string;
  code: string | null;
}

const COLUMNS = 'id, status, is_system, created_at, updated_at, name, code';

const mapRow = (r: DbRow): CostCentreRow => ({
  id: r.id,
  status: r.status,
  isSystem: r.is_system,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
  name: r.name,
  code: r.code,
});

export interface ListCostCentresFilter {
  companyId: string;
  status: 'active' | 'inactive' | 'all';
  search: string | null;
  page: number;
  pageSize: number;
  sortColumn: 'name' | 'code' | 'created_at';
  sortDir: 'asc' | 'desc';
}

export async function listCostCentres(client: PoolClient, f: ListCostCentresFilter): Promise<{ rows: CostCentreRow[]; total: number }> {
  const where = `company_id = $1 AND ($2 = 'all' OR status::text = $2) AND ($3::text IS NULL OR name ILIKE '%' || $3 || '%' OR code ILIKE '%' || $3 || '%')`;
  const params = [f.companyId, f.status, f.search];
  const total = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM cost_centres WHERE ${where}`, params);
  const { rows } = await client.query<DbRow>(
    `SELECT ${COLUMNS} FROM cost_centres WHERE ${where} ORDER BY ${f.sortColumn} ${f.sortDir} NULLS LAST, id LIMIT $4 OFFSET $5`,
    [...params, f.pageSize, (f.page - 1) * f.pageSize],
  );
  return { rows: rows.map(mapRow), total: Number.parseInt(total.rows[0]?.n ?? '0', 10) };
}

/** By id, any status. */
export async function findCostCentresByIds(client: PoolClient, companyId: string, ids: string[]): Promise<CostCentreRow[]> {
  if (ids.length === 0) return [];
  const { rows } = await client.query<DbRow>(`SELECT ${COLUMNS} FROM cost_centres WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
  return rows.map(mapRow);
}

export async function insertCostCentre(client: PoolClient, companyId: string, name: string, code: string | null): Promise<CostCentreRow> {
  const { rows } = await client.query<DbRow>(`INSERT INTO cost_centres (company_id, name, code) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`, [companyId, name, code]);
  return mapRow(rows[0]!);
}

export async function updateCostCentre(
  client: PoolClient,
  companyId: string,
  id: string,
  next: { name: string; code: string | null; status: 'active' | 'inactive' },
): Promise<CostCentreRow | null> {
  const { rows } = await client.query<DbRow>(
    `UPDATE cost_centres SET name = $3, code = $4, status = $5, updated_at = now() WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    [companyId, id, next.name, next.code, next.status],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

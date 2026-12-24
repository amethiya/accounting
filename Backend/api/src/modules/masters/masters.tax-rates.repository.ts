import type { PoolClient } from 'pg';

export interface TaxRateRow {
  id: string;
  status: 'active' | 'inactive';
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  name: string;
  rate: string;
  cessRate: string;
}

interface TaxRateDbRow {
  id: string;
  status: 'active' | 'inactive';
  is_system: boolean;
  created_at: string;
  updated_at: string;
  name: string;
  rate: string;
  cess_rate: string;
}

function mapRow(row: TaxRateDbRow): TaxRateRow {
  return {
    id: row.id,
    status: row.status,
    isSystem: row.is_system,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    name: row.name,
    rate: row.rate,
    cessRate: row.cess_rate,
  };
}

const COLUMNS = `id, status, is_system, created_at, updated_at, name, rate, cess_rate`;

export interface ListTaxRatesFilter {
  companyId: string;
  status: 'active' | 'inactive' | 'all';
  search?: string;
  page: number;
  pageSize: number;
  sortColumn: 'name' | 'rate';
  sortDir: 'asc' | 'desc';
}

export async function listTaxRates(client: PoolClient, filter: ListTaxRatesFilter): Promise<{ rows: TaxRateRow[]; total: number }> {
  const conditions = ['company_id = $1'];
  const params: unknown[] = [filter.companyId];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.status !== 'all') add('status = ?', filter.status);
  if (filter.search) add('name ILIKE ?', `%${filter.search}%`);
  const where = `WHERE ${conditions.join(' AND ')}`;

  const totalResult = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM tax_rates ${where}`, params);
  const rowsResult = await client.query<TaxRateDbRow>(
    `SELECT ${COLUMNS} FROM tax_rates ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filter.pageSize, (filter.page - 1) * filter.pageSize],
  );
  return { rows: rowsResult.rows.map(mapRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}

export async function findTaxRateById(client: PoolClient, companyId: string, id: string): Promise<TaxRateRow | null> {
  const { rows } = await client.query<TaxRateDbRow>(`SELECT ${COLUMNS} FROM tax_rates WHERE id = $1 AND company_id = $2`, [id, companyId]);
  return rows[0] ? mapRow(rows[0]) : null;
}

/** Batched read (T-1302): the given ids that exist in this company. */
export async function findTaxRatesByIds(client: PoolClient, companyId: string, ids: string[]): Promise<TaxRateRow[]> {
  if (ids.length === 0) return [];
  const { rows } = await client.query<TaxRateDbRow>(`SELECT ${COLUMNS} FROM tax_rates WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
  return rows.map(mapRow);
}

export interface InsertTaxRateInput {
  companyId: string;
  name: string;
  rate: string;
  cessRate: string;
  isSystem: boolean;
}

export async function insertTaxRate(client: PoolClient, input: InsertTaxRateInput): Promise<TaxRateRow> {
  const { rows } = await client.query<TaxRateDbRow>(
    `INSERT INTO tax_rates (company_id, name, rate, cess_rate, is_system)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${COLUMNS}`,
    [input.companyId, input.name, input.rate, input.cessRate, input.isSystem],
  );
  const row = rows[0];
  if (!row) throw new Error('insertTaxRate: INSERT ... RETURNING produced no row.');
  return mapRow(row);
}

export interface UpdateTaxRateInput {
  name?: string;
  rate?: string;
  cessRate?: string;
}

export async function updateTaxRate(client: PoolClient, companyId: string, id: string, patch: UpdateTaxRateInput): Promise<TaxRateRow | null> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  const assign = (column: string, value: unknown): void => {
    sets.push(`${column} = $${i}`);
    values.push(value);
    i += 1;
  };
  if (patch.name !== undefined) assign('name', patch.name);
  if (patch.rate !== undefined) assign('rate', patch.rate);
  if (patch.cessRate !== undefined) assign('cess_rate', patch.cessRate);
  if (sets.length === 0) return findTaxRateById(client, companyId, id);
  sets.push('updated_at = now()');
  values.push(id, companyId);
  const { rows } = await client.query<TaxRateDbRow>(
    `UPDATE tax_rates SET ${sets.join(', ')} WHERE id = $${i} AND company_id = $${i + 1} RETURNING ${COLUMNS}`,
    values,
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function updateTaxRateStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<TaxRateRow | null> {
  const { rows } = await client.query<TaxRateDbRow>(
    `UPDATE tax_rates SET status = $1, updated_at = now() WHERE id = $2 AND company_id = $3 RETURNING ${COLUMNS}`,
    [status, id, companyId],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

/** Whether an active `items` row references this tax rate via `tax_rate_id` — used by the in-use check. */
export async function isReferencedByActiveItem(client: PoolClient, companyId: string, taxRateId: string): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1 FROM items WHERE company_id = $1 AND tax_rate_id = $2 AND status = 'active' LIMIT 1`,
    [companyId, taxRateId],
  );
  return rows.length > 0;
}

/** Whether an active `hsn_codes` row references this tax rate via `default_tax_rate_id` — used by the in-use check. */
export async function isReferencedByActiveHsnCode(client: PoolClient, companyId: string, taxRateId: string): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1 FROM hsn_codes WHERE company_id = $1 AND default_tax_rate_id = $2 AND status = 'active' LIMIT 1`,
    [companyId, taxRateId],
  );
  return rows.length > 0;
}

export async function listActiveRates(client: PoolClient, companyId: string): Promise<Array<{ id: string; rate: string; cessRate: string }>> {
  const { rows } = await client.query<{ id: string; rate: string; cessRate: string }>(
    `SELECT id, rate::text AS rate, cess_rate::text AS "cessRate" FROM tax_rates WHERE company_id = $1 AND status = 'active' ORDER BY cess_rate, name`,
    [companyId],
  );
  return rows;
}

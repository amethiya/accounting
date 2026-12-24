import type { PoolClient } from 'pg';

export interface HsnCodeRow {
  id: string;
  status: 'active' | 'inactive';
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  code: string;
  kind: 'hsn' | 'sac';
  description: string;
  defaultTaxRateId: string | null;
}

interface HsnCodeDbRow {
  id: string;
  status: 'active' | 'inactive';
  is_system: boolean;
  created_at: string;
  updated_at: string;
  code: string;
  kind: 'hsn' | 'sac';
  description: string;
  default_tax_rate_id: string | null;
}

function mapRow(row: HsnCodeDbRow): HsnCodeRow {
  return {
    id: row.id,
    status: row.status,
    isSystem: row.is_system,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    code: row.code,
    kind: row.kind,
    description: row.description,
    defaultTaxRateId: row.default_tax_rate_id,
  };
}

const COLUMNS = `id, status, is_system, created_at, updated_at, code, kind, description, default_tax_rate_id`;

export interface ListHsnCodesFilter {
  companyId: string;
  status: 'active' | 'inactive' | 'all';
  search?: string;
  kind?: string;
  page: number;
  pageSize: number;
  sortColumn: 'code' | 'created_at';
  sortDir: 'asc' | 'desc';
}

export async function listHsnCodes(client: PoolClient, filter: ListHsnCodesFilter): Promise<{ rows: HsnCodeRow[]; total: number }> {
  const conditions = ['company_id = $1'];
  const params: unknown[] = [filter.companyId];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.status !== 'all') add('status = ?', filter.status);
  if (filter.search) {
    params.push(`%${filter.search}%`);
    const p = params.length;
    conditions.push(`(code ILIKE $${p} OR description ILIKE $${p})`);
  }
  if (filter.kind) add('kind = ?', filter.kind);
  const where = `WHERE ${conditions.join(' AND ')}`;

  const totalResult = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM hsn_codes ${where}`, params);
  const rowsResult = await client.query<HsnCodeDbRow>(
    `SELECT ${COLUMNS} FROM hsn_codes ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filter.pageSize, (filter.page - 1) * filter.pageSize],
  );
  return { rows: rowsResult.rows.map(mapRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}

export async function findHsnCodeById(client: PoolClient, companyId: string, id: string): Promise<HsnCodeRow | null> {
  const { rows } = await client.query<HsnCodeDbRow>(`SELECT ${COLUMNS} FROM hsn_codes WHERE id = $1 AND company_id = $2`, [id, companyId]);
  return rows[0] ? mapRow(rows[0]) : null;
}

export interface InsertHsnCodeInput {
  companyId: string;
  code: string;
  kind: string;
  description: string;
  defaultTaxRateId: string | null;
}

export async function insertHsnCode(client: PoolClient, input: InsertHsnCodeInput): Promise<HsnCodeRow> {
  const { rows } = await client.query<HsnCodeDbRow>(
    `INSERT INTO hsn_codes (company_id, code, kind, description, default_tax_rate_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${COLUMNS}`,
    [input.companyId, input.code, input.kind, input.description, input.defaultTaxRateId],
  );
  const row = rows[0];
  if (!row) throw new Error('insertHsnCode: INSERT ... RETURNING produced no row.');
  return mapRow(row);
}

export interface UpdateHsnCodeInput {
  code?: string;
  kind?: string;
  description?: string;
  defaultTaxRateId?: string | null;
}

export async function updateHsnCode(client: PoolClient, companyId: string, id: string, patch: UpdateHsnCodeInput): Promise<HsnCodeRow | null> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  const assign = (column: string, value: unknown): void => {
    sets.push(`${column} = $${i}`);
    values.push(value);
    i += 1;
  };
  if (patch.code !== undefined) assign('code', patch.code);
  if (patch.kind !== undefined) assign('kind', patch.kind);
  if (patch.description !== undefined) assign('description', patch.description);
  if (patch.defaultTaxRateId !== undefined) assign('default_tax_rate_id', patch.defaultTaxRateId);
  if (sets.length === 0) return findHsnCodeById(client, companyId, id);
  sets.push('updated_at = now()');
  values.push(id, companyId);
  const { rows } = await client.query<HsnCodeDbRow>(
    `UPDATE hsn_codes SET ${sets.join(', ')} WHERE id = $${i} AND company_id = $${i + 1} RETURNING ${COLUMNS}`,
    values,
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function updateHsnCodeStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<HsnCodeRow | null> {
  const { rows } = await client.query<HsnCodeDbRow>(
    `UPDATE hsn_codes SET status = $1, updated_at = now() WHERE id = $2 AND company_id = $3 RETURNING ${COLUMNS}`,
    [status, id, companyId],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

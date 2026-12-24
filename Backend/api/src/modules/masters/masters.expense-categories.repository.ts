import type { PoolClient } from 'pg';

export interface ExpenseCategoryRow {
  id: string;
  status: 'active' | 'inactive';
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  name: string;
  ledgerId: string | null;
}

interface ExpenseCategoryDbRow {
  id: string;
  status: 'active' | 'inactive';
  is_system: boolean;
  created_at: string;
  updated_at: string;
  name: string;
  ledger_id: string | null;
}

function mapRow(row: ExpenseCategoryDbRow): ExpenseCategoryRow {
  return {
    id: row.id,
    status: row.status,
    isSystem: row.is_system,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    name: row.name,
    ledgerId: row.ledger_id,
  };
}

const COLUMNS = `id, status, is_system, created_at, updated_at, name, ledger_id`;

export interface ListExpenseCategoriesFilter {
  companyId: string;
  status: 'active' | 'inactive' | 'all';
  search?: string;
  page: number;
  pageSize: number;
  sortColumn: 'name' | 'created_at';
  sortDir: 'asc' | 'desc';
}

export async function listExpenseCategories(client: PoolClient, filter: ListExpenseCategoriesFilter): Promise<{ rows: ExpenseCategoryRow[]; total: number }> {
  const conditions = ['company_id = $1'];
  const params: unknown[] = [filter.companyId];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.status !== 'all') add('status = ?', filter.status);
  if (filter.search) add('name ILIKE ?', `%${filter.search}%`);
  const where = `WHERE ${conditions.join(' AND ')}`;

  const totalResult = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM expense_categories ${where}`, params);
  const rowsResult = await client.query<ExpenseCategoryDbRow>(
    `SELECT ${COLUMNS} FROM expense_categories ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filter.pageSize, (filter.page - 1) * filter.pageSize],
  );
  return { rows: rowsResult.rows.map(mapRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}

export async function findExpenseCategoryById(client: PoolClient, companyId: string, id: string): Promise<ExpenseCategoryRow | null> {
  const { rows } = await client.query<ExpenseCategoryDbRow>(`SELECT ${COLUMNS} FROM expense_categories WHERE id = $1 AND company_id = $2`, [
    id,
    companyId,
  ]);
  return rows[0] ? mapRow(rows[0]) : null;
}

export interface InsertExpenseCategoryInput {
  companyId: string;
  name: string;
  ledgerId: string | null;
  isSystem: boolean;
}

export async function insertExpenseCategory(client: PoolClient, input: InsertExpenseCategoryInput): Promise<ExpenseCategoryRow> {
  const { rows } = await client.query<ExpenseCategoryDbRow>(
    `INSERT INTO expense_categories (company_id, name, ledger_id, is_system)
     VALUES ($1, $2, $3, $4)
     RETURNING ${COLUMNS}`,
    [input.companyId, input.name, input.ledgerId, input.isSystem],
  );
  const row = rows[0];
  if (!row) throw new Error('insertExpenseCategory: INSERT ... RETURNING produced no row.');
  return mapRow(row);
}

export interface UpdateExpenseCategoryInput {
  name?: string;
  ledgerId?: string | null;
}

export async function updateExpenseCategory(client: PoolClient, companyId: string, id: string, patch: UpdateExpenseCategoryInput): Promise<ExpenseCategoryRow | null> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  const assign = (column: string, value: unknown): void => {
    sets.push(`${column} = $${i}`);
    values.push(value);
    i += 1;
  };
  if (patch.name !== undefined) assign('name', patch.name);
  if (patch.ledgerId !== undefined) assign('ledger_id', patch.ledgerId);
  if (sets.length === 0) return findExpenseCategoryById(client, companyId, id);
  sets.push('updated_at = now()');
  values.push(id, companyId);
  const { rows } = await client.query<ExpenseCategoryDbRow>(
    `UPDATE expense_categories SET ${sets.join(', ')} WHERE id = $${i} AND company_id = $${i + 1} RETURNING ${COLUMNS}`,
    values,
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function updateExpenseCategoryStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<ExpenseCategoryRow | null> {
  const { rows } = await client.query<ExpenseCategoryDbRow>(
    `UPDATE expense_categories SET status = $1, updated_at = now() WHERE id = $2 AND company_id = $3 RETURNING ${COLUMNS}`,
    [status, id, companyId],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

/** T-1503: categories by id (any status), for a module that snapshots them. Read-only. */
export async function findExpenseCategoriesByIds(client: PoolClient, companyId: string, ids: string[]): Promise<ExpenseCategoryRow[]> {
  if (ids.length === 0) return [];
  const { rows } = await client.query<ExpenseCategoryDbRow>(
    `SELECT ${COLUMNS} FROM expense_categories WHERE company_id = $1 AND id = ANY($2::uuid[])`,
    [companyId, ids],
  );
  return rows.map(mapRow);
}

/** T-1503: every active category of the company (capped), by name. Read-only. */
export async function listActiveExpenseCategories(client: PoolClient, companyId: string, cap: number): Promise<ExpenseCategoryRow[]> {
  const { rows } = await client.query<ExpenseCategoryDbRow>(
    `SELECT ${COLUMNS} FROM expense_categories WHERE company_id = $1 AND status = 'active' ORDER BY lower(name), id LIMIT $2`,
    [companyId, cap],
  );
  return rows.map(mapRow);
}

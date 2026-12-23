import type { PoolClient } from 'pg';

/** M21 — SQL only for `budgets` and `budget_lines`; every statement is scoped by `company_id` on top of RLS. */
export interface BudgetRow {
  id: string;
  name: string;
  yearStart: string;
  costCentreId: string | null;
  version: number;
  updatedAt: string;
}

export interface BudgetAmountRow {
  budgetId: string;
  ledgerId: string;
  month: string;
  amount: string;
}

interface DbRow {
  id: string;
  name: string;
  year_start: string;
  cost_centre_id: string | null;
  version: number;
  updated_at: Date;
}

const COLUMNS = 'id, name, year_start::text AS year_start, cost_centre_id, version, updated_at';

const toRow = (r: DbRow): BudgetRow => ({
  id: r.id,
  name: r.name,
  yearStart: r.year_start,
  costCentreId: r.cost_centre_id,
  version: r.version,
  updatedAt: r.updated_at.toISOString(),
});

export async function listBudgets(client: PoolClient, companyId: string, yearStart: string | null): Promise<BudgetRow[]> {
  const { rows } = await client.query<DbRow>(
    `SELECT ${COLUMNS} FROM budgets WHERE company_id = $1 AND ($2::date IS NULL OR year_start = $2::date) ORDER BY budgets.year_start DESC, lower(name)`,
    [companyId, yearStart],
  );
  return rows.map(toRow);
}

export async function findBudget(client: PoolClient, companyId: string, id: string, lock = false): Promise<BudgetRow | null> {
  const { rows } = await client.query<DbRow>(`SELECT ${COLUMNS} FROM budgets WHERE company_id = $1 AND id = $2 ${lock ? 'FOR UPDATE' : ''}`, [companyId, id]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function listAmounts(client: PoolClient, companyId: string, budgetIds: string[]): Promise<BudgetAmountRow[]> {
  if (budgetIds.length === 0) return [];
  const { rows } = await client.query<{ budget_id: string; ledger_id: string; month: string; amount: string }>(
    `SELECT budget_id, ledger_id, month::text AS month, amount::text AS amount FROM budget_lines
      WHERE company_id = $1 AND budget_id = ANY($2::uuid[]) ORDER BY budget_lines.month`,
    [companyId, budgetIds],
  );
  return rows.map((r) => ({ budgetId: r.budget_id, ledgerId: r.ledger_id, month: r.month, amount: r.amount }));
}

export interface BudgetWrite {
  name: string;
  yearStart: string;
  costCentreId: string | null;
}

export async function insertBudget(client: PoolClient, companyId: string, userId: string, w: BudgetWrite): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO budgets (company_id, name, year_start, cost_centre_id, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $5) RETURNING id`,
    [companyId, w.name, w.yearStart, w.costCentreId, userId],
  );
  return rows[0]!.id;
}

export async function updateBudget(client: PoolClient, companyId: string, id: string, userId: string, w: BudgetWrite): Promise<void> {
  await client.query(
    `UPDATE budgets SET name = $3, year_start = $4, cost_centre_id = $5, updated_by = $6, updated_at = now(), version = version + 1
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, w.name, w.yearStart, w.costCentreId, userId],
  );
}

export async function replaceAmounts(client: PoolClient, companyId: string, budgetId: string, rows: Omit<BudgetAmountRow, 'budgetId'>[]): Promise<void> {
  await client.query('DELETE FROM budget_lines WHERE company_id = $1 AND budget_id = $2', [companyId, budgetId]);
  await client.query(
    `INSERT INTO budget_lines (company_id, budget_id, ledger_id, month, amount)
     SELECT $1, $2, * FROM unnest($3::uuid[], $4::date[], $5::numeric[])`,
    [companyId, budgetId, rows.map((r) => r.ledgerId), rows.map((r) => r.month), rows.map((r) => r.amount)],
  );
}

export async function deleteBudget(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query('DELETE FROM budgets WHERE company_id = $1 AND id = $2', [companyId, id]);
}

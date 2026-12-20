import type { PoolClient } from 'pg';

/**
 * Data access for `mastersService.provisionCompanyDefaults` only (T-0301).
 * Every insert is insert-if-absent (`ON CONFLICT ... DO NOTHING`) so the
 * function is idempotent WITHOUT reverting a user's case-only rename of a
 * system row on every re-provisioning run — `DO UPDATE SET name =
 * EXCLUDED.name` did exactly that, silently, with no audit trail (T-0301
 * review finding). When the row already exists the id is resolved with a
 * follow-up `SELECT` on the same `(company_id, lower(name))` unique index.
 *
 * `tax_rates`/`expense_categories` full CRUD repositories
 * (`masters.tax-rates.repository.ts`, `masters.expense-categories.repository.ts`)
 * are separate — this file exists only for the provisioning seed path.
 */

export async function upsertSystemTaxRate(client: PoolClient, companyId: string, name: string, rate: string): Promise<string> {
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO tax_rates (company_id, name, rate, cess_rate, is_system)
     VALUES ($1, $2, $3, 0, true)
     ON CONFLICT (company_id, lower(name)) DO NOTHING
     RETURNING id`,
    [companyId, name, rate],
  );
  if (inserted.rows[0]) return inserted.rows[0].id;

  const existing = await client.query<{ id: string }>(
    `SELECT id FROM tax_rates WHERE company_id = $1 AND lower(name) = lower($2)`,
    [companyId, name],
  );
  const row = existing.rows[0];
  if (!row) throw new Error('upsertSystemTaxRate: no row after DO NOTHING and no row found by name.');
  return row.id;
}

export async function upsertSystemExpenseCategory(
  client: PoolClient,
  companyId: string,
  name: string,
  ledgerId: string,
): Promise<string> {
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO expense_categories (company_id, name, ledger_id, is_system)
     VALUES ($1, $2, $3, true)
     ON CONFLICT (company_id, lower(name)) DO NOTHING
     RETURNING id`,
    [companyId, name, ledgerId],
  );
  if (inserted.rows[0]) return inserted.rows[0].id;

  const existing = await client.query<{ id: string }>(
    `SELECT id FROM expense_categories WHERE company_id = $1 AND lower(name) = lower($2)`,
    [companyId, name],
  );
  const row = existing.rows[0];
  if (!row) throw new Error('upsertSystemExpenseCategory: no row after DO NOTHING and no row found by name.');
  return row.id;
}

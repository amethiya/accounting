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
export declare function upsertSystemTaxRate(client: PoolClient, companyId: string, name: string, rate: string): Promise<string>;
export declare function upsertSystemExpenseCategory(client: PoolClient, companyId: string, name: string, ledgerId: string): Promise<string>;

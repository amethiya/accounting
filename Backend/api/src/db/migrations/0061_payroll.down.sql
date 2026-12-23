-- Down migration for 0061_payroll.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0061_payroll.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700061"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS payroll_payments;
DROP TABLE IF EXISTS payroll_slips;
DROP TABLE IF EXISTS payroll_runs;
DROP TABLE IF EXISTS employee_salaries;
DROP TABLE IF EXISTS employees;
DROP TABLE IF EXISTS payroll_settings;
DROP TABLE IF EXISTS payroll_rates;

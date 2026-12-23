-- Down migration for 0059_loans.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0059_loans.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700059"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS loan_rate_changes;
DROP TABLE IF EXISTS loan_repayments;
DROP TABLE IF EXISTS loans;

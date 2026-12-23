-- Down migration for 0044_year_end_firm_read.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0044_year_end_firm_read.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700044"
-- Removes the firm read branches; the practice board then shows nothing.

DROP POLICY IF EXISTS itr_pack_exports_firm_select ON itr_pack_exports;
DROP POLICY IF EXISTS financial_year_closings_firm_select ON financial_year_closings;
DROP POLICY IF EXISTS financial_years_firm_select ON financial_years;

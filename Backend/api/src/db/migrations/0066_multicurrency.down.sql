-- Down migration for 0066_multicurrency.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0066_multicurrency.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700066"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS fx_revaluation_lines;
DROP TABLE IF EXISTS fx_revaluations;
DROP TABLE IF EXISTS fx_settlements;
DROP TABLE IF EXISTS fx_document_lines;
DROP TABLE IF EXISTS fx_documents;
DROP TABLE IF EXISTS fx_luts;
DROP TABLE IF EXISTS fx_rates;

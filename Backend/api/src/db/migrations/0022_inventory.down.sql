-- Down migration for 0022_inventory.sql (T-1201).
--
-- Run (no built-in down command, see 0004's down file). Down migrations run in reverse order: 0022 before 0021.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0022_inventory.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700019"
-- Destroys every godown, stock document and stock movement. Only for a scratch or pre-go-live database.
-- Never edit this file or 0022_inventory.sql after either has been applied anywhere (HANDOFF §10).
-- Dropping a table drops its triggers, so the guards do not get in the way.

DROP TABLE IF EXISTS inventory_valuation_methods;
DROP TABLE IF EXISTS stock_movements;
DROP TABLE IF EXISTS stock_adjustment_lines;
DROP TABLE IF EXISTS stock_adjustments;
DROP TABLE IF EXISTS stock_transfer_lines;
DROP TABLE IF EXISTS stock_transfers;
DROP TABLE IF EXISTS godowns;

DROP FUNCTION IF EXISTS inventory_lines_guard();
DROP FUNCTION IF EXISTS inventory_documents_guard();
DROP FUNCTION IF EXISTS inventory_movements_guard();

ALTER TABLE items DROP CONSTRAINT IF EXISTS items_company_id_id_key;

DROP TYPE IF EXISTS valuation_method;
DROP TYPE IF EXISTS stock_adjustment_reason;
DROP TYPE IF EXISTS inventory_doc_status;
DROP TYPE IF EXISTS stock_direction;
DROP TYPE IF EXISTS stock_movement_kind;

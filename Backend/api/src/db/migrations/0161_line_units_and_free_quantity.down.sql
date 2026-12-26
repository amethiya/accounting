-- Down migration for 0161_line_units_and_free_quantity.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0161_line_units_and_free_quantity.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700161"
-- Destroys what was entered in these columns and tables; back up first.
ALTER TABLE sales_document_lines DROP COLUMN IF EXISTS stock_quantity, DROP COLUMN IF EXISTS free_quantity, DROP COLUMN IF EXISTS unit_factor;
ALTER TABLE purchase_document_lines DROP COLUMN IF EXISTS stock_quantity, DROP COLUMN IF EXISTS free_quantity, DROP COLUMN IF EXISTS unit_factor;
ALTER TABLE goods_receipt_lines DROP COLUMN IF EXISTS free_quantity;

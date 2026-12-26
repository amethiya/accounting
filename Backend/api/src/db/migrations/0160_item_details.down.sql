-- Down migration for 0160_item_details.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0160_item_details.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700160"
-- Destroys what was entered in these columns and tables; back up first.
ALTER TABLE items
  DROP COLUMN IF EXISTS scheme_free_quantity, DROP COLUMN IF EXISTS scheme_buy_quantity,
  DROP COLUMN IF EXISTS alt_barcode, DROP COLUMN IF EXISTS alt_unit_factor, DROP COLUMN IF EXISTS alt_unit,
  DROP COLUMN IF EXISTS max_stock, DROP COLUMN IF EXISTS category_id, DROP COLUMN IF EXISTS group_id,
  DROP COLUMN IF EXISTS description, DROP COLUMN IF EXISTS barcode, DROP COLUMN IF EXISTS alias;
DROP TABLE IF EXISTS item_groups;

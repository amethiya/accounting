-- Down migration for 0098_batches_and_serials.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0098_batches_and_serials.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700098"
-- Destroys the batches and serial numbers; back up first.

ALTER TABLE goods_receipt_lines DROP COLUMN IF EXISTS lots;
ALTER TABLE stock_adjustment_lines DROP COLUMN IF EXISTS lots;
ALTER TABLE stock_transfer_lines DROP COLUMN IF EXISTS lots;
ALTER TABLE purchase_document_lines DROP COLUMN IF EXISTS lots;
ALTER TABLE sales_document_lines DROP COLUMN IF EXISTS lots;
DROP TABLE IF EXISTS stock_lot_entries;
DROP TABLE IF EXISTS stock_lots;
ALTER TABLE items DROP CONSTRAINT IF EXISTS items_tracking_goods;
ALTER TABLE items DROP COLUMN IF EXISTS tracks_expiry;
ALTER TABLE items DROP COLUMN IF EXISTS tracking;

-- Down migration for 0063_procurement.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0063_procurement.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700063"
-- Destroys the data in these tables; back up first.

-- Stock written by goods receipts stays in stock_movements with a source nothing owns any more; void the receipts first.
DROP TABLE IF EXISTS procurement_settings;
DROP TABLE IF EXISTS bill_match_acceptances;
DROP TABLE IF EXISTS goods_receipt_lines;
DROP TABLE IF EXISTS goods_receipts;
DROP TABLE IF EXISTS receipt_orders;
DROP TABLE IF EXISTS purchase_requisition_lines;
DROP TABLE IF EXISTS purchase_requisitions;

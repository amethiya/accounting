-- Down migration for 0050_invoice_sharing.sql.
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0050_invoice_sharing.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700050"
DROP TABLE IF EXISTS sales_document_shares;
ALTER TABLE company_settings DROP COLUMN IF EXISTS upi_id;

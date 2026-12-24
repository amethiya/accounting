-- Down migration for 0135_stock_document_idempotency.sql.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700135"
DROP INDEX IF EXISTS stock_adjustments_idem_key;
DROP INDEX IF EXISTS stock_transfers_idem_key;
ALTER TABLE stock_adjustments DROP COLUMN IF EXISTS idempotency_key, DROP COLUMN IF EXISTS idempotency_hash;
ALTER TABLE stock_transfers DROP COLUMN IF EXISTS idempotency_key, DROP COLUMN IF EXISTS idempotency_hash;

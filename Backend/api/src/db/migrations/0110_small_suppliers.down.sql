-- Down migration for 0110_small_suppliers.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0110_small_suppliers.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700081"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS small_supplier_bill_dates;
DROP TABLE IF EXISTS supplier_msme;

-- Down migration for 0182_market_yard.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0182_market_yard.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700182"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS yard_sales;
DROP TABLE IF EXISTS yard_bill_charges;
DROP TABLE IF EXISTS yard_bills;
DROP TABLE IF EXISTS yard_lots;
DROP TABLE IF EXISTS yard_charges;

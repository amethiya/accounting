-- Down migration for 0006_masters.sql.
--
-- Drops the eight masters tables in strict reverse-FK order, and the six
-- enums the migration added. This project's migration runner has no
-- built-in "down" command — migrations are tracked by content hash in
-- `drizzle.__drizzle_migrations` and only ever applied forward. To roll
-- back locally:
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0006_masters.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE hash = '<the 0006 row's hash>'"
--
-- Never edit this file or 0006_masters.sql after either has been applied
-- anywhere — write a new migration instead (HANDOFF §10).

DROP TABLE IF EXISTS "expense_categories";
DROP TABLE IF EXISTS "hsn_codes";
DROP TABLE IF EXISTS "bank_accounts";
DROP TABLE IF EXISTS "items";
DROP TABLE IF EXISTS "parties";
DROP TABLE IF EXISTS "tax_rates";
DROP TABLE IF EXISTS "ledgers";
DROP TABLE IF EXISTS "ledger_groups";

DROP TYPE IF EXISTS "hsn_kind";
DROP TYPE IF EXISTS "item_type";
DROP TYPE IF EXISTS "party_type";
DROP TYPE IF EXISTS "dr_cr";
DROP TYPE IF EXISTS "ledger_nature";
DROP TYPE IF EXISTS "master_status";

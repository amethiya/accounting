-- Down migration for 0155_cheque_printing.sql.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700155"
DROP TABLE IF EXISTS cheque_prints;
DROP TABLE IF EXISTS cheque_layouts;

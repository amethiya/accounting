-- Down migration for 0091_ca_balance_sheet.sql. Drops the chosen lines and the written notes; the books are untouched. Run by hand:
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700091"
DROP TABLE ca_format_notes;
DROP TABLE ca_format_heads;

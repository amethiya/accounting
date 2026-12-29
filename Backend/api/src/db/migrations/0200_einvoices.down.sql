-- Down migration for 0200_einvoices.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0200_einvoices.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700200"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS einvoices;
DROP TABLE IF EXISTS einvoice_settings;
DROP TABLE IF EXISTS gst_connection_companies;
DROP TABLE IF EXISTS gst_connection;
UPDATE eway_bills SET number = NULL, date = NULL, valid_until = NULL WHERE is_practice;
ALTER TABLE eway_bills
  DROP CONSTRAINT eway_bills_number_check,
  DROP COLUMN source,
  DROP COLUMN is_practice,
  ADD CONSTRAINT eway_bills_number_check CHECK (number ~ '^[0-9]{12}$');
-- GST rules are append-only while the app runs. Only the rows this migration brought in are taken out, by the migration role.
ALTER TABLE gst_rules DISABLE TRIGGER gst_rules_append_only;
DELETE FROM gst_rules WHERE key LIKE 'einvoice\_%';
ALTER TABLE gst_rules ENABLE TRIGGER gst_rules_append_only;

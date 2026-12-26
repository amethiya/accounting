-- Down migration for 0172_eway_bills.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0172_eway_bills.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700172"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS eway_bills;
DROP TABLE IF EXISTS eway_settings;
DROP TABLE IF EXISTS eway_transporters;
DROP TABLE IF EXISTS eway_places;
-- GST rules are append-only while the app runs. Only the rows this migration brought in are taken out, by the migration role.
ALTER TABLE gst_rules DISABLE TRIGGER gst_rules_append_only;
DELETE FROM gst_rules WHERE key = 'eway_bill_threshold';
ALTER TABLE gst_rules ENABLE TRIGGER gst_rules_append_only;

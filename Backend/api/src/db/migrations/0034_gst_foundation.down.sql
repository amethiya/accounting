-- Down migration for 0034_gst_foundation.sql (T-1901).
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0034_gst_foundation.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700031"
-- Drops the GST rules history, UQC list and every company's GST settings, classifications and unit mappings.
-- Never edit this file or 0034_gst_foundation.sql after either has been applied anywhere.

DROP TRIGGER IF EXISTS gst_rules_append_only ON gst_rules;
DROP FUNCTION IF EXISTS gst_rules_is_append_only();
DROP TABLE IF EXISTS gst_unit_mappings;
DROP TABLE IF EXISTS gst_rate_classifications;
DROP TABLE IF EXISTS gst_company_settings;
DROP TABLE IF EXISTS gst_uqc_codes;
DROP TABLE IF EXISTS gst_rules;

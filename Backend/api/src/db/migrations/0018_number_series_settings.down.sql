-- Down migration for 0018_number_series_settings.sql (T-0902).
--
-- Run (no built-in down command, see 0004's down file). Down migrations run in
-- reverse order: 0018 before 0017.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0018_number_series_settings.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700015"
-- Per-company templates and FY start values are lost; issued numbers (next_value) are kept.
-- Never edit this file or 0018_number_series_settings.sql after either has been applied anywhere (HANDOFF §10).
DROP TABLE company_series_templates;
--> statement-breakpoint
DROP INDEX number_series_company_fy_prefix_key;
--> statement-breakpoint
ALTER TABLE number_series
  DROP CONSTRAINT number_series_prefix_format,
  DROP CONSTRAINT number_series_next_ge_start,
  DROP COLUMN updated_by,
  DROP COLUMN start_value;

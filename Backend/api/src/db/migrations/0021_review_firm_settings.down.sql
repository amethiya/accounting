-- Down migration for 0021_review_firm_settings.sql (T-1101).
--
-- Drops the per-firm SLA setting (every firm falls back to the 48-hour default) and the three queue indexes. Run (no built-in down command,
-- see 0004's down file):
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0021_review_firm_settings.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700018"
-- Never edit this file or 0021_review_firm_settings.sql after either has been applied anywhere (HANDOFF §10).
DROP INDEX review_items_firm_open_cover_idx;
DROP INDEX review_items_firm_decided_idx;
DROP INDEX review_items_firm_returned_idx;
DROP TABLE review_firm_settings;

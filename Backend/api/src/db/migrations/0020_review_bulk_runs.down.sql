-- Down migration for 0020_review_bulk_runs.sql (T-1004).
--
-- Drops the bulk-run idempotency table. Stored bulk results are lost; the approvals themselves
-- (vouchers, review items, audit) are untouched. Run (no built-in down command, see 0004's down file):
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0020_review_bulk_runs.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700017"
-- Never edit this file or 0020_review_bulk_runs.sql after either has been applied anywhere (HANDOFF §10).
DROP TABLE review_bulk_runs;

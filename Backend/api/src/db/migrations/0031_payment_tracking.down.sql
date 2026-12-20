-- Down migration for 0031_payment_tracking.sql (T-1712).
--
-- Run (no built-in down command, see 0004's down file). Down migrations run in reverse order: 0031 before 0030.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0031_payment_tracking.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700028"

DROP TABLE IF EXISTS payment_reminder_templates;
DROP TABLE IF EXISTS payment_follow_ups;
DROP TABLE IF EXISTS payment_reminders;

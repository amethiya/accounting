-- Down migration for 0017_company_settings.sql (T-0901).
--
-- Drops the three settings tables, the bank_accounts composite index and the two enum types.
-- All company settings, review-policy overrides and feature toggles are lost.
-- Run (no built-in down command, see 0004's down file). Down migrations run in
-- reverse order: 0018 (T-0902) before 0017.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0017_company_settings.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700014"
-- Never edit this file or 0017_company_settings.sql after either has been applied anywhere (HANDOFF §10).
DROP TABLE company_feature_toggles;
--> statement-breakpoint
DROP TABLE company_review_policy_overrides;
--> statement-breakpoint
DROP TABLE company_settings;
--> statement-breakpoint
DROP INDEX bank_accounts_company_id_key;
--> statement-breakpoint
DROP TYPE print_paper_size;
--> statement-breakpoint
DROP TYPE review_policy;

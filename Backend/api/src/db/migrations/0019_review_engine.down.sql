-- Down migration for 0019_review_engine.sql (T-1001).
--
-- Drops the review tables, both guard functions and the five enum types. Every review item, comment and
-- timeline event is lost (the vouchers themselves are untouched). Run (no built-in down command, see 0004's
-- down file):
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0019_review_engine.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700016"
-- Never edit this file or 0019_review_engine.sql after either has been applied anywhere (HANDOFF §10).
DROP TABLE review_events;
--> statement-breakpoint
DROP TABLE review_comments;
--> statement-breakpoint
DROP TABLE review_items;
--> statement-breakpoint
DROP FUNCTION review_history_is_append_only();
--> statement-breakpoint
DROP FUNCTION review_items_guard();
--> statement-breakpoint
DROP TYPE review_comment_kind;
--> statement-breakpoint
DROP TYPE review_comment_visibility;
--> statement-breakpoint
DROP TYPE review_event_kind;
--> statement-breakpoint
DROP TYPE review_route;
--> statement-breakpoint
DROP TYPE review_state;

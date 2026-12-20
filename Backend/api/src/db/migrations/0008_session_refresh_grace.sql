-- T-0605 WP-A — refresh-token reuse grace + atomic rotation support.
--
-- `previous_refresh_token_hash` keeps the hash that was current immediately
-- before the latest rotation; `refresh_rotated_at` says when that rotation
-- happened. auth.service.ts accepts the previous token for a short grace
-- window (REFRESH_REUSE_GRACE_SECONDS) so a rotated token that never reached
-- the client (reload mid-refresh, two tabs) does not strand the session.
ALTER TABLE user_sessions
  ADD COLUMN previous_refresh_token_hash text NULL,
  ADD COLUMN refresh_rotated_at timestamptz NULL;
--> statement-breakpoint
CREATE INDEX user_sessions_previous_refresh_token_hash_idx
  ON user_sessions (previous_refresh_token_hash)
  WHERE previous_refresh_token_hash IS NOT NULL;
--> statement-breakpoint
-- Replace the 0003 lookup policy so it also admits the previous hash. Still
-- SELECT-only, still unlocks only the one row whose own hash column equals the
-- transaction-local variable the caller already holds.
DROP POLICY user_sessions_refresh_lookup ON user_sessions;
--> statement-breakpoint
CREATE POLICY user_sessions_refresh_lookup ON user_sessions FOR SELECT
  USING (
    refresh_token_hash = NULLIF(current_setting('app.session_lookup_hash', true), '')
    OR previous_refresh_token_hash = NULLIF(current_setting('app.session_lookup_hash', true), '')
  );

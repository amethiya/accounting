-- Reverses 0008_session_refresh_grace.sql: restores the 0003 policy verbatim,
-- then drops the index and both columns.
DROP POLICY user_sessions_refresh_lookup ON user_sessions;

CREATE POLICY user_sessions_refresh_lookup ON user_sessions FOR SELECT
  USING (
    refresh_token_hash = NULLIF(current_setting('app.session_lookup_hash', true), '')
  );

DROP INDEX IF EXISTS user_sessions_previous_refresh_token_hash_idx;

ALTER TABLE user_sessions
  DROP COLUMN previous_refresh_token_hash,
  DROP COLUMN refresh_rotated_at;

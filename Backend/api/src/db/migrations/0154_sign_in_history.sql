-- Sign-in history (T-6507) reads one person's sign-ins newest first. The rows themselves were always kept.
-- Never edit this file once it has been applied anywhere.

CREATE INDEX IF NOT EXISTS user_sessions_user_created_idx ON user_sessions (user_id, created_at DESC);

-- 0130_phone_app (T-5901, T-5902): what the phone app needs from the database.
--
--   * user_sessions.client: a person can be signed in on one phone and one computer at the same time. A new sign-in ends
--     only the older session of the same kind.
--   * phone_devices: where to send a person's alerts. A row belongs to one session and goes with it, so a phone that is
--     signed out (or signed in as somebody else) gets nothing more.
--   * notifications.push_status: the phone copy of an alert, next to its email copy. No row of old gets one.
--   * Reversible: see 0130_phone_app.down.sql.
--> statement-breakpoint
ALTER TABLE user_sessions ADD COLUMN client text NOT NULL DEFAULT 'web' CHECK (client IN ('web', 'phone'));
--> statement-breakpoint
CREATE TABLE phone_devices (
  session_id uuid PRIMARY KEY REFERENCES user_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE CHECK (char_length(token) BETWEEN 10 AND 200),
  platform text NOT NULL CHECK (platform IN ('android', 'ios')),
  locale text NOT NULL CHECK (locale IN ('en', 'hi')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX phone_devices_user_idx ON phone_devices (user_id);
--> statement-breakpoint
ALTER TABLE phone_devices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE phone_devices FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY phone_devices_owner ON phone_devices
  USING (app_is_platform_scope() OR user_id = app_current_user_id())
  WITH CHECK (app_is_platform_scope() OR user_id = app_current_user_id());
--> statement-breakpoint
ALTER TABLE notifications ADD COLUMN push_status text NOT NULL DEFAULT 'none' CHECK (push_status IN ('none', 'queued', 'sent', 'skipped'));
--> statement-breakpoint
CREATE INDEX notifications_push_queued_idx ON notifications (created_at) WHERE push_status = 'queued';

-- 0045_notifications (T-2601): in-app alerts and their email copies (M16, build step 26).
--
--   * notifications: one row per user and thing that happened. Belongs to the USER, not to a company: a person sees their
--     alerts from every company in one bell. `kind` is text without a CHECK so a later module can add one without a migration.
--     `dedupe_key` makes every producer idempotent (a retried job or a second daily scan never repeats an alert).
--   * notification_preferences: the user's on/off choices per topic; no row = the default in packages/shared.
--   * Forced RLS: a user reads, marks read and chooses only their own; only a platform session (the background job) creates.
--   * Reversible: see 0045_notifications.down.sql.
--> statement-breakpoint
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id uuid REFERENCES companies(id) ON DELETE CASCADE,
  ca_firm_id uuid REFERENCES ca_firms(id) ON DELETE CASCADE,
  CHECK (company_id IS NOT NULL OR ca_firm_id IS NOT NULL),
  kind text NOT NULL,
  entity_id uuid,
  params jsonb NOT NULL DEFAULT '{}',
  link jsonb NOT NULL,
  dedupe_key text NOT NULL,
  in_app boolean NOT NULL DEFAULT true,
  email_status text NOT NULL DEFAULT 'none' CHECK (email_status IN ('none','queued','sent','skipped','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (user_id, dedupe_key)
);
--> statement-breakpoint
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC, id) WHERE in_app;
--> statement-breakpoint
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE in_app AND read_at IS NULL;
--> statement-breakpoint
CREATE INDEX notifications_email_queued_idx ON notifications (created_at) WHERE email_status = 'queued';
--> statement-breakpoint
CREATE INDEX notifications_created_idx ON notifications (created_at);
--> statement-breakpoint
CREATE TABLE notification_preferences (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic text NOT NULL,
  in_app boolean NOT NULL,
  email boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, topic)
);
--> statement-breakpoint
CREATE FUNCTION app_current_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$;
--> statement-breakpoint
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY notifications_select ON notifications FOR SELECT USING (app_is_platform_scope() OR user_id = app_current_user_id());
--> statement-breakpoint
CREATE POLICY notifications_insert ON notifications FOR INSERT WITH CHECK (app_is_platform_scope());
--> statement-breakpoint
CREATE POLICY notifications_update ON notifications FOR UPDATE
  USING (app_is_platform_scope() OR user_id = app_current_user_id())
  WITH CHECK (app_is_platform_scope() OR user_id = app_current_user_id());
--> statement-breakpoint
CREATE POLICY notifications_delete ON notifications FOR DELETE USING (app_is_platform_scope());
--> statement-breakpoint
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE notification_preferences FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY notification_preferences_owner ON notification_preferences
  USING (app_is_platform_scope() OR user_id = app_current_user_id())
  WITH CHECK (app_is_platform_scope() OR user_id = app_current_user_id());
